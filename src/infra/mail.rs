use anyhow::{Context, Result};
use sqlx::SqliteConnection;

pub struct IncomingMail<'a> {
    pub source: &'a str,
    pub mailbox: &'a str,
    pub message_id: &'a str,
    pub sender: Option<&'a str>,
    pub subject: Option<&'a str>,
    pub received_at: Option<i64>,
    pub body_text: &'a str,
    pub html_text: &'a str,
    pub attachments: &'a str,
}

pub async fn upsert(db: &mut SqliteConnection, mail: IncomingMail<'_>) -> Result<i64> {
    sqlx::query_scalar(
        "INSERT INTO mail_messages (
            source, mailbox, message_id, sender, subject, received_at, synced_at, body_text, html_text, attachments
         ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT (source, mailbox, message_id) DO UPDATE SET
            sender = excluded.sender, subject = excluded.subject, received_at = excluded.received_at,
            synced_at = excluded.synced_at, body_text = excluded.body_text,
            html_text = excluded.html_text, attachments = excluded.attachments,
            content_revision = mail_messages.content_revision + (
                mail_messages.body_text <> excluded.body_text OR mail_messages.html_text <> excluded.html_text
            )
         RETURNING id",
    )
    .bind(mail.source)
    .bind(mail.mailbox)
    .bind(mail.message_id)
    .bind(mail.sender)
    .bind(mail.subject)
    .bind(mail.received_at)
    .bind(chrono::Utc::now().timestamp_millis())
    .bind(mail.body_text)
    .bind(mail.html_text)
    .bind(mail.attachments)
    .fetch_one(db)
    .await
    .context("Could not save the shared mail record")
}
