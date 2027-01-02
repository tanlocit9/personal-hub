use super::{config, extraction, Financial, GMAIL_STATUS_KEY};
use crate::infra::{
    gmail::{Attachment, MailBody, Mailbox, Message, ReconnectRequired},
    mail::{self, IncomingMail},
    sqlite,
};
use anyhow::{ensure, Context, Result};
use serde::Serialize;
use sqlx::{FromRow, SqliteConnection, SqlitePool};
use std::collections::HashSet;

const GMAIL_MAILBOX_KEY: &str = "financial.gmail.mailbox";

#[derive(FromRow, Serialize)]
pub struct MailSummary {
    message_id: String,
    sender: Option<String>,
    subject: Option<String>,
    received_at: Option<i64>,
    synced_at: i64,
    #[sqlx(try_from = "String")]
    labels: MailLabels,
    bank_key: Option<String>,
}

#[derive(Serialize)]
#[serde(transparent)]
struct MailLabels(Vec<config::MailLabel>);

impl TryFrom<String> for MailLabels {
    type Error = serde_json::Error;

    fn try_from(value: String) -> Result<Self, Self::Error> {
        serde_json::from_str(&value).map(Self)
    }
}

#[derive(Serialize)]
pub struct MailDetail {
    body_text: String,
    attachments: Vec<Attachment>,
    extraction: Option<extraction::MailExtraction>,
}

#[derive(Default, Serialize)]
pub struct SyncReport {
    pub saved: usize,
    pub skipped: usize,
    pub label_errors: Vec<SyncIssue>,
    pub message_errors: Vec<SyncIssue>,
}

#[derive(Serialize)]
pub struct SyncIssue {
    pub item: String,
    pub error: String,
}

pub async fn list(
    app: &Financial,
    label: Option<&str>,
    bank: Option<&str>,
    mail_type: Option<&str>,
    limit: i64,
    offset: i64,
) -> Result<Vec<MailSummary>> {
    Ok(sqlx::query_as(
        "SELECT m.message_id, m.sender, m.subject, m.received_at, m.synced_at, f.bank_key,
                (SELECT json_group_array(json_object('key', label_key, 'name', name, 'mail_type', mail_type))
                 FROM (SELECT label_key, name, mail_type FROM financial_mail_labels
                       WHERE mail_id = m.id ORDER BY name)) AS labels
         FROM mail_messages m JOIN financial_mail_links f ON f.mail_id = m.id
         WHERE (?1 IS NULL OR EXISTS (
             SELECT 1 FROM financial_mail_labels l WHERE l.mail_id = m.id AND l.label_key = ?1
         ))
         AND (?2 IS NULL OR f.bank_key = ?2 OR (?2 = '_unclassified' AND f.bank_key IS NULL))
         AND (?3 IS NULL OR EXISTS (
             SELECT 1 FROM financial_mail_labels l WHERE l.mail_id = m.id AND l.mail_type = ?3
         ))
         ORDER BY m.received_at DESC, m.message_id DESC, m.id DESC LIMIT ?4 OFFSET ?5",
    )
    .bind(label)
    .bind(bank)
    .bind(mail_type)
    .bind(limit)
    .bind(offset)
    .fetch_all(&app.db)
    .await
    .context("Could not read synced mail")?)
}

pub async fn detail(app: &Financial, id: &str) -> Result<Option<MailDetail>> {
    let row: Option<(i64, String, String, String)> = sqlx::query_as(
        "SELECT m.id, m.body_text, m.html_text, m.attachments
         FROM mail_messages m JOIN financial_mail_links f ON f.mail_id = m.id
         WHERE m.message_id = ?",
    )
    .bind(id)
    .fetch_optional(&app.db)
    .await
    .context("Could not read the mail")?;
    let Some((mail_id, text, html_text, attachments)) = row else {
        return Ok(None);
    };
    Ok(Some(MailDetail {
        body_text: if text.trim().is_empty() {
            html_text
        } else {
            text
        },
        attachments: serde_json::from_str(&attachments)
            .context("Invalid saved attachment references")?,
        extraction: extraction::detail(&app.db, mail_id).await?,
    }))
}

pub async fn sync(app: &Financial, selected: Option<&str>) -> Result<SyncReport> {
    let result = sync_mailbox(app, selected).await;
    if result
        .as_ref()
        .is_err_and(|error| error.is::<ReconnectRequired>())
    {
        sqlite::set(&app.db, GMAIL_STATUS_KEY, "reconnect").await?;
    }
    result
}

pub async fn register_mailbox(db: &mut SqliteConnection, account: &str) -> Result<bool> {
    sqlx::query("INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO NOTHING")
        .bind(GMAIL_MAILBOX_KEY)
        .bind(account.to_ascii_lowercase())
        .execute(&mut *db)
        .await
        .context("Could not register the Gmail mailbox")?;
    let registered: String = sqlx::query_scalar("SELECT value FROM settings WHERE key = ?")
        .bind(GMAIL_MAILBOX_KEY)
        .fetch_one(db)
        .await
        .context("Could not read the registered mailbox")?;
    Ok(registered.eq_ignore_ascii_case(account))
}

async fn sync_mailbox(app: &Financial, selected: Option<&str>) -> Result<SyncReport> {
    let catalog = config::catalog()?;
    let configured = config::gmail_labels()?;
    let credentials = config::gmail_credentials()?;
    let mailbox = app.gmail.mailbox(&credentials).await?;
    let account = mailbox.profile().await?.to_ascii_lowercase();
    let mut connection = app.db.acquire().await?;
    ensure!(
        register_mailbox(&mut connection, &account).await?,
        "This data directory belongs to another Gmail mailbox. Use a separate data directory"
    );
    drop(connection);

    let ids = mailbox.label_ids().await?;
    let mut report = SyncReport::default();
    let mut labels = Vec::new();
    for label in &configured {
        if let Some(id) = ids.get(&label.name) {
            labels.push((id.as_str(), label));
        } else {
            report.label_errors.push(SyncIssue {
                item: label.name.clone(),
                error: "Label not found on Gmail".to_owned(),
            });
        }
    }

    let sync = MailSync {
        db: &app.db,
        mailbox: &mailbox,
        account: &account,
        catalog: &catalog,
        labels,
    };
    if !sync.labels.is_empty() {
        if let Some(id) = selected {
            sync.message(id, &mut report).await?;
        } else {
            let mut seen = HashSet::new();
            for (label_id, label) in &sync.labels {
                sync.scan_label(label_id, label, &mut seen, &mut report)
                    .await?;
            }
        }
    }
    if selected.is_none() {
        clear_unconfigured_labels(&app.db, &account, &configured).await?;
    }
    sqlite::set(&app.db, GMAIL_STATUS_KEY, "connected")
        .await
        .context("Could not update Gmail connection status")?;
    Ok(report)
}

struct MailSync<'a> {
    db: &'a SqlitePool,
    mailbox: &'a Mailbox<'a>,
    account: &'a str,
    catalog: &'a [config::BankConfig],
    labels: Vec<(&'a str, &'a config::MailLabel)>,
}

impl MailSync<'_> {
    async fn scan_label(
        &self,
        label_id: &str,
        label: &config::MailLabel,
        seen: &mut HashSet<String>,
        report: &mut SyncReport,
    ) -> Result<()> {
        let mut listed = Vec::new();
        let mut next = None;
        loop {
            let page = match self
                .mailbox
                .page(
                    label_id,
                    next.as_deref(),
                    (label.mail_type == "tcbs_daily").then_some(super::tcbs::QUERY),
                )
                .await
            {
                Ok(page) => page,
                Err(error) => return record_issue(&mut report.label_errors, &label.name, error),
            };
            for message in page.messages {
                if seen.insert(message.id.clone()) {
                    self.message(&message.id, report).await?;
                }
                listed.push(message.id);
            }
            next = page.next_page_token;
            if next.is_none() {
                break;
            }
        }

        // Only reconcile a label after Gmail has returned every page.
        sqlx::query(
            "DELETE FROM financial_mail_labels
             WHERE label_key = ? AND mail_id IN (
                 SELECT id FROM mail_messages WHERE source = 'gmail' AND mailbox = ?
                 AND message_id NOT IN (SELECT value FROM json_each(?))
             )",
        )
        .bind(&label.key)
        .bind(self.account)
        .bind(serde_json::to_string(&listed)?)
        .execute(self.db)
        .await
        .context("Could not reconcile the Gmail label")?;
        Ok(())
    }

    async fn message(&self, id: &str, report: &mut SyncReport) -> Result<()> {
        let message = match self.mailbox.message(id).await {
            Ok(message) => message,
            Err(error) => return record_issue(&mut report.message_errors, id, error),
        };
        let matched: Vec<_> = self
            .labels
            .iter()
            .filter_map(|(label_id, label)| {
                (message.has_label(label_id)
                    && (label.mail_type != "tcbs_daily"
                        || super::tcbs::is_daily(message.sender(), message.subject())))
                .then_some(*label)
            })
            .collect();
        if matched.is_empty() {
            sqlx::query(
                "DELETE FROM financial_mail_labels WHERE mail_id IN (
                    SELECT id FROM mail_messages WHERE source = 'gmail' AND mailbox = ? AND message_id = ?
                )",
            )
            .bind(self.account)
            .bind(id)
            .execute(self.db)
            .await
            .context("Could not clear the mail's previous labels")?;
            report.skipped += 1;
            return Ok(());
        }
        let body = match self.mailbox.body_text(&message).await {
            Ok(body) => body,
            Err(error) => return record_issue(&mut report.message_errors, id, error),
        };
        self.save(id, &message, &body, &matched).await?;
        report.saved += 1;
        Ok(())
    }

    async fn save(
        &self,
        id: &str,
        message: &Message,
        body: &MailBody,
        labels: &[&config::MailLabel],
    ) -> Result<()> {
        let sender = message.sender();
        let bank = self.bank_for_sender(sender);
        let attachments = serde_json::to_string(&message.attachments())?;
        let mut tx = self
            .db
            .begin()
            .await
            .context("Could not start the mail write")?;
        let mail_id = mail::upsert(
            &mut tx,
            IncomingMail {
                source: "gmail",
                mailbox: self.account,
                message_id: id,
                sender,
                subject: message.subject(),
                received_at: message.received_at(),
                body_text: &body.text,
                html_text: &body.html_text,
                attachments: &attachments,
            },
        )
        .await?;
        sqlx::query(
            "INSERT INTO financial_mail_links (mail_id, bank_key) VALUES (?, ?)
             ON CONFLICT (mail_id) DO UPDATE SET bank_key = excluded.bank_key",
        )
        .bind(mail_id)
        .bind(bank)
        .execute(&mut *tx)
        .await
        .context("Could not link the mail to Financial")?;

        sqlx::query("DELETE FROM financial_mail_labels WHERE mail_id = ?")
            .bind(mail_id)
            .execute(&mut *tx)
            .await
            .context("Could not refresh the saved labels")?;
        for label in labels {
            sqlx::query(
                "INSERT INTO financial_mail_labels (mail_id, label_key, name, mail_type) VALUES (?, ?, ?, ?)",
            )
            .bind(mail_id)
            .bind(&label.key)
            .bind(&label.name)
            .bind(&label.mail_type)
            .execute(&mut *tx)
            .await
            .context("Could not save the Gmail label")?;
        }
        tx.commit().await.context("Could not commit the mail write")
    }

    fn bank_for_sender(&self, sender: Option<&str>) -> Option<&str> {
        let addresses = mailparse::addrparse(sender?).ok()?;
        let [mailparse::MailAddr::Single(address)] = addresses.as_slice() else {
            return None;
        };
        self.catalog
            .iter()
            .find(|bank| {
                bank.senders
                    .iter()
                    .any(|sender| sender.eq_ignore_ascii_case(&address.addr))
            })
            .map(|bank| bank.key.as_str())
    }
}

fn record_issue(issues: &mut Vec<SyncIssue>, item: &str, error: anyhow::Error) -> Result<()> {
    if error.is::<ReconnectRequired>() {
        return Err(error);
    }
    issues.push(SyncIssue {
        item: item.to_owned(),
        error: error.to_string(),
    });
    Ok(())
}

async fn clear_unconfigured_labels(
    db: &SqlitePool,
    account: &str,
    labels: &[config::MailLabel],
) -> Result<()> {
    let keys: Vec<_> = labels.iter().map(|label| &label.key).collect();
    sqlx::query(
        "DELETE FROM financial_mail_labels
         WHERE label_key NOT IN (SELECT value FROM json_each(?))
         AND mail_id IN (SELECT id FROM mail_messages WHERE source = 'gmail' AND mailbox = ?)",
    )
    .bind(serde_json::to_string(&keys)?)
    .bind(account)
    .execute(db)
    .await
    .context("Could not clear labels removed from configuration")?;
    Ok(())
}
