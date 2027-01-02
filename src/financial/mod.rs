mod api;
mod banks;
mod config;
mod extraction;
mod history;
mod inbox;
mod tcbs;

use crate::infra::{gmail::Gmail, sqlite};

use anyhow::{Context, Result};
use axum::Router;
use serde::Serialize;
use sqlx::SqlitePool;
use std::{path::PathBuf, sync::Arc, time::Duration};
use tokio::{sync::Mutex, time};

pub const ENTRY: &str = "/financial";
const GMAIL_STATUS_KEY: &str = "financial.gmail.status";

#[derive(Clone)]
pub struct Financial {
    db: SqlitePool,
    gmail: Gmail,
    job: Arc<Mutex<()>>,
}

#[derive(Serialize)]
struct RefreshReport {
    #[serde(flatten)]
    sync: inbox::SyncReport,
    extraction: Option<extraction::ExtractionReport>,
    extraction_error: Option<String>,
}

impl Financial {
    pub fn new(dir: PathBuf, db: SqlitePool) -> Result<Self> {
        Ok(Self {
            db,
            gmail: Gmail::new(dir.join("tokens/gmail"))?,
            job: Default::default(),
        })
    }

    pub fn router(self, origin: String) -> Router {
        api::router(self, origin)
    }

    async fn refresh_mail(&self, message: Option<&str>) -> Result<RefreshReport> {
        let _job = self
            .job
            .try_lock()
            .context("A financial job is already running")?;
        let sync = inbox::sync(self, message).await;
        let extraction = extraction::run(&self.db).await;
        let (extraction, extraction_error) = match extraction {
            Ok(report) => (Some(report), None),
            Err(error) => (None, Some(error.to_string())),
        };
        Ok(RefreshReport {
            sync: sync?,
            extraction,
            extraction_error,
        })
    }

    pub async fn extract_mail(&self) -> Result<()> {
        let _job = self
            .job
            .try_lock()
            .context("A financial job is already running")?;
        let report = extraction::run(&self.db).await?;
        println!(
            "Statement fields extracted: {}. Needs review: {}. Unsupported banks: {}",
            report.extracted, report.needs_review, report.unsupported,
        );
        Ok(())
    }

    pub async fn run_mail_jobs(&self, period: Duration) {
        let mut interval = time::interval(period);
        interval.set_missed_tick_behavior(time::MissedTickBehavior::Delay);
        loop {
            interval.tick().await;
            if self.job.try_lock().is_err() {
                continue;
            }
            let result = async {
                let status = sqlite::setting(&self.db, GMAIL_STATUS_KEY).await?;
                if self.gmail.has_token() && status.as_deref() != Some("reconnect") {
                    self.sync_gmail(None).await
                } else {
                    let _job = self
                        .job
                        .try_lock()
                        .context("A financial job is already running")?;
                    extraction::run(&self.db).await?;
                    Ok(())
                }
            }
            .await;
            if let Err(error) = result {
                eprintln!("Automatic financial mail job: {error}");
            }
        }
    }

    pub async fn sync_gmail(&self, message: Option<&str>) -> Result<()> {
        let report = self.refresh_mail(message).await?;
        println!(
            "Emails saved: {}. Outside configured labels: {}",
            report.sync.saved, report.sync.skipped
        );
        if let Some(extraction) = report.extraction {
            println!(
                "Statement fields extracted: {}. Needs review: {}. Unsupported banks: {}",
                extraction.extracted, extraction.needs_review, extraction.unsupported,
            );
        }
        for issue in &report.sync.label_errors {
            eprintln!("Gmail label {}: {}", issue.item, issue.error);
        }
        for issue in &report.sync.message_errors {
            eprintln!("Gmail message {}: {}", issue.item, issue.error);
        }
        if let Some(error) = report.extraction_error {
            anyhow::bail!("Could not extract saved mail: {error}");
        }
        anyhow::ensure!(
            report.sync.label_errors.is_empty() && report.sync.message_errors.is_empty(),
            "Gmail sync finished with {} label error(s) and {} message error(s)",
            report.sync.label_errors.len(),
            report.sync.message_errors.len()
        );
        Ok(())
    }
}
