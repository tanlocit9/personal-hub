mod api;
mod mime;
mod oauth;

use anyhow::Result;
use std::{fmt, path::PathBuf, sync::Arc, time::Duration};
use tokio::sync::Mutex;

pub use api::Mailbox;
pub use mime::{Attachment, MailBody, Message};
pub use oauth::{Callback, Credentials};

#[derive(Clone)]
pub struct Gmail {
    http: reqwest::Client,
    token_file: PathBuf,
    pending: Arc<Mutex<Option<oauth::Pending>>>,
}

impl Gmail {
    pub fn new(token_file: PathBuf) -> Result<Self> {
        Ok(Self {
            http: reqwest::Client::builder()
                .timeout(Duration::from_secs(45))
                .build()?,
            token_file,
            pending: Default::default(),
        })
    }

    pub fn has_token(&self) -> bool {
        self.token_file.is_file()
    }

    pub async fn mailbox(&self, credentials: &Credentials) -> Result<Mailbox<'_>> {
        Ok(Mailbox::new(
            &self.http,
            self.access_token(credentials).await?,
        ))
    }
}

#[derive(Debug)]
pub struct ReconnectRequired(&'static str);

impl fmt::Display for ReconnectRequired {
    fn fmt(&self, formatter: &mut fmt::Formatter<'_>) -> fmt::Result {
        formatter.write_str(self.0)
    }
}

impl std::error::Error for ReconnectRequired {}
