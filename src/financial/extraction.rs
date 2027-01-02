use super::{banks, config::CREDIT_CARD_STATEMENT};
use anyhow::{Context, Result};
use serde::Serialize;
use sqlx::{FromRow, SqlitePool};

const PARSER_VERSION: i64 = 1;
const BATCH_SIZE: i64 = 50;

#[derive(FromRow)]
struct Candidate {
    id: i64,
    content_revision: i64,
    bank_key: Option<String>,
    body_text: String,
    html_text: String,
}

#[derive(Serialize)]
pub struct MailExtraction {
    status: String,
    fields: Option<banks::Fields>,
    reason: Option<String>,
}

#[derive(Default, Serialize)]
pub struct ExtractionReport {
    pub extracted: usize,
    pub needs_review: usize,
    pub unsupported: usize,
}

pub async fn run(db: &SqlitePool) -> Result<ExtractionReport> {
    let mut report = ExtractionReport::default();
    let mut after = 0;
    loop {
        let candidates: Vec<Candidate> = sqlx::query_as(
            "SELECT m.id, m.content_revision, f.bank_key, m.body_text, m.html_text
             FROM mail_messages m JOIN financial_mail_links f ON f.mail_id = m.id
             WHERE m.id > ?1
             AND EXISTS (SELECT 1 FROM financial_mail_labels l WHERE l.mail_id = m.id AND l.mail_type = ?2)
             AND NOT EXISTS (
                 SELECT 1 FROM financial_mail_extractions e
                 WHERE e.mail_id = m.id AND e.content_revision = m.content_revision
                 AND e.parser_version = ?3 AND e.bank_key IS f.bank_key
             )
             ORDER BY m.id LIMIT ?4",
        )
        .bind(after)
        .bind(CREDIT_CARD_STATEMENT)
        .bind(PARSER_VERSION)
        .bind(BATCH_SIZE)
        .fetch_all(db)
        .await
        .context("Could not read saved mail for extraction")?;
        if candidates.is_empty() {
            return Ok(report);
        }
        for mail in candidates {
            after = mail.id;
            let result = extract(&mail);
            if save(db, &mail, &result).await? {
                match result.status.as_str() {
                    "extracted" => report.extracted += 1,
                    "unsupported" => report.unsupported += 1,
                    _ => report.needs_review += 1,
                }
            }
        }
    }
}

pub async fn detail(db: &SqlitePool, mail_id: i64) -> Result<Option<MailExtraction>> {
    let row: Option<(String, Option<String>, Option<String>)> = sqlx::query_as(
        "SELECT e.status, e.fields, e.reason
         FROM financial_mail_extractions e
         JOIN mail_messages m ON m.id = e.mail_id
         JOIN financial_mail_links f ON f.mail_id = e.mail_id
         WHERE e.mail_id = ? AND e.parser_version = ? AND e.content_revision = m.content_revision
         AND e.bank_key IS f.bank_key
         AND EXISTS (SELECT 1 FROM financial_mail_labels l WHERE l.mail_id = m.id AND l.mail_type = ?)",
    )
    .bind(mail_id)
    .bind(PARSER_VERSION)
    .bind(CREDIT_CARD_STATEMENT)
    .fetch_optional(db)
    .await
    .context("Could not read the extracted statement fields")?;
    row.map(|(status, fields, reason)| {
        Ok(MailExtraction {
            status,
            fields: fields.as_deref().map(serde_json::from_str).transpose()?,
            reason,
        })
    })
    .transpose()
}

fn extract(mail: &Candidate) -> MailExtraction {
    let Some(bank) = mail.bank_key.as_deref() else {
        return issue(
            "needs_review",
            "Could not identify the bank from the sender",
        );
    };
    let Some(parser) = banks::statement_parser(bank) else {
        return issue(
            "unsupported",
            "No statement parser is configured for this bank",
        );
    };

    let fields = if mail.html_text.trim().is_empty() {
        parser(&mail.body_text)
    } else {
        match (parser(&mail.body_text), parser(&mail.html_text)) {
            (Ok(plain), Ok(html)) if plain != html => {
                return issue(
                    "needs_review",
                    "The plain text and HTML statement fields disagree",
                );
            }
            (Ok(fields), _) | (_, Ok(fields)) => Ok(fields),
            (_, Err(error)) => Err(error),
        }
    };
    match fields {
        Ok(fields) => MailExtraction {
            status: "extracted".into(),
            fields: Some(fields),
            reason: None,
        },
        Err(error) => issue("needs_review", &error.to_string()),
    }
}

fn issue(status: &str, reason: &str) -> MailExtraction {
    MailExtraction {
        status: status.into(),
        fields: None,
        reason: Some(reason.into()),
    }
}

async fn save(db: &SqlitePool, mail: &Candidate, result: &MailExtraction) -> Result<bool> {
    let fields = result
        .fields
        .as_ref()
        .map(serde_json::to_string)
        .transpose()?;
    let saved = sqlx::query(
        "INSERT INTO financial_mail_extractions
            (mail_id, content_revision, parser_version, bank_key, status, fields, reason)
         SELECT m.id, m.content_revision, ?1, f.bank_key, ?2, ?3, ?4
         FROM mail_messages m JOIN financial_mail_links f ON f.mail_id = m.id
         WHERE m.id = ?5 AND m.content_revision = ?6 AND f.bank_key IS ?7
         AND EXISTS (SELECT 1 FROM financial_mail_labels l WHERE l.mail_id = m.id AND l.mail_type = ?8)
         ON CONFLICT (mail_id) DO UPDATE SET
            content_revision = excluded.content_revision, parser_version = excluded.parser_version,
            bank_key = excluded.bank_key, status = excluded.status, fields = excluded.fields,
            reason = excluded.reason",
    )
    .bind(PARSER_VERSION)
    .bind(&result.status)
    .bind(fields)
    .bind(&result.reason)
    .bind(mail.id)
    .bind(mail.content_revision)
    .bind(&mail.bank_key)
    .bind(CREDIT_CARD_STATEMENT)
    .execute(db)
    .await
    .context("Could not save the extracted statement fields")?;
    Ok(saved.rows_affected() > 0)
}

// Only expose dated fields from the active parser and current mail revision.
#[derive(FromRow, Serialize)]
pub(super) struct StatementDue {
    bank: Option<String>,
    due: String,
    total: i64,
    minimum: Option<i64>,
}

pub(super) async fn upcoming(
    db: &SqlitePool,
    today: chrono::NaiveDate,
) -> Result<Vec<StatementDue>> {
    Ok(sqlx::query_as(
      "SELECT e.bank_key AS bank, json_extract(e.fields,'$.due') AS due,
              json_extract(e.fields,'$.total') AS total, json_extract(e.fields,'$.minimum') AS minimum
       FROM financial_mail_extractions e
       JOIN mail_messages m ON m.id=e.mail_id AND m.content_revision=e.content_revision
       JOIN financial_mail_links f ON f.mail_id=e.mail_id AND f.bank_key IS e.bank_key
       WHERE e.parser_version=?1 AND e.status='extracted'
       AND EXISTS (SELECT 1 FROM financial_mail_labels l WHERE l.mail_id=e.mail_id AND l.mail_type=?2)
       AND json_extract(e.fields,'$.due') BETWEEN ?3 AND date(?3,'+30 days')
       ORDER BY due, e.mail_id")
       .bind(PARSER_VERSION).bind(CREDIT_CARD_STATEMENT).bind(today.to_string())
       .fetch_all(db).await?)
}

#[cfg(test)]
mod upcoming_tests {
    use super::*;
    #[tokio::test]
    async fn only_current_card_statements_inside_window() -> Result<()> {
        let dir = tempfile::tempdir()?;
        let db = crate::infra::sqlite::open(dir.path()).await?;
        sqlx::query("INSERT INTO mail_messages(id,source,mailbox,message_id,synced_at,body_text,html_text,attachments) VALUES(1,'gmail','demo','one',0,'','','[]')").execute(&db).await?;
        sqlx::query("INSERT INTO financial_mail_links VALUES(1,'vib')")
            .execute(&db)
            .await?;
        sqlx::query("INSERT INTO financial_mail_labels VALUES(1,'card','demo',?)")
            .bind(CREDIT_CARD_STATEMENT)
            .execute(&db)
            .await?;
        sqlx::query(
            "INSERT INTO financial_mail_extractions VALUES(1,1,?,'vib','extracted',?,NULL)",
        )
        .bind(PARSER_VERSION)
        .bind(serde_json::json!({"total":2000,"due":"2026-02-01"}).to_string())
        .execute(&db)
        .await?;
        let day = chrono::NaiveDate::from_ymd_opt(2026, 2, 1).unwrap();
        assert!(upcoming(&db, day - chrono::Duration::days(31))
            .await?
            .is_empty());
        assert_eq!(upcoming(&db, day).await?[0].total, 2000);
        sqlx::query("UPDATE mail_messages SET content_revision=2")
            .execute(&db)
            .await?;
        assert!(upcoming(&db, day).await?.is_empty());
        db.close().await;
        Ok(())
    }
}
