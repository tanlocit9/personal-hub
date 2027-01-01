use super::{mime, Message, ReconnectRequired};
use anyhow::{ensure, Context, Result};
use reqwest::{Client, StatusCode, Url};
use serde::{de::DeserializeOwned, Deserialize};
use std::collections::HashMap;

const API: &str = "https://gmail.googleapis.com/gmail/v1/users/me/";

pub struct Mailbox<'a> {
    http: &'a Client,
    token: String,
    base: Url,
}

impl<'a> Mailbox<'a> {
    pub(super) fn new(http: &'a Client, token: String) -> Self {
        Self {
            http,
            token,
            base: Url::parse(API).expect("valid Gmail API URL"),
        }
    }

    pub async fn profile(&self) -> Result<String> {
        #[derive(Deserialize)]
        #[serde(rename_all = "camelCase")]
        struct Profile {
            email_address: Option<String>,
        }
        let profile: Profile = self.get(self.url(&["profile"])?).await?;
        profile
            .email_address
            .filter(|email| !email.trim().is_empty())
            .context("Gmail did not return the account email address")
    }

    pub async fn label_ids(&self) -> Result<HashMap<String, String>> {
        #[derive(Deserialize)]
        struct Label {
            id: String,
            name: String,
        }
        #[derive(Deserialize)]
        struct Labels {
            #[serde(default)]
            labels: Vec<Label>,
        }
        let labels: Labels = self.get(self.url(&["labels"])?).await?;
        Ok(labels
            .labels
            .into_iter()
            .map(|label| (label.name, label.id))
            .collect())
    }

    pub async fn page(
        &self,
        label_id: &str,
        next: Option<&str>,
        query: Option<&str>,
    ) -> Result<MessagePage> {
        let mut url = self.url(&["messages"])?;
        url.query_pairs_mut().append_pair("labelIds", label_id);
        if let Some(q) = query {
            url.query_pairs_mut().append_pair("q", q);
        }
        if matches!(label_id, "SPAM" | "TRASH") {
            url.query_pairs_mut()
                .append_pair("includeSpamTrash", "true");
        }
        if let Some(next) = next {
            url.query_pairs_mut().append_pair("pageToken", next);
        }
        self.get(url).await.context("Could not list Gmail messages")
    }

    pub async fn message(&self, id: &str) -> Result<Message> {
        let mut url = self.url(&["messages", id])?;
        url.query_pairs_mut().append_pair("format", "full");
        let message: Message = self.get(url).await?;
        ensure!(message.id == id, "Gmail returned an unexpected message ID");
        Ok(message)
    }

    pub async fn body_text(&self, message: &Message) -> Result<mime::MailBody> {
        mime::read_text(self, message).await
    }

    pub(crate) async fn attachment_data(&self, message_id: &str, id: &str) -> Result<String> {
        #[derive(Deserialize)]
        struct AttachmentData {
            data: Option<String>,
        }
        let attachment: AttachmentData = self
            .get(self.url(&["messages", message_id, "attachments", id])?)
            .await?;
        attachment
            .data
            .context("Gmail did not return attachment data")
    }

    fn url(&self, segments: &[&str]) -> Result<Url> {
        let mut url = self.base.clone();
        url.path_segments_mut()
            .map_err(|_| anyhow::anyhow!("Invalid Gmail URL"))?
            .pop_if_empty()
            .extend(segments.iter().copied());
        Ok(url)
    }

    async fn get<T: DeserializeOwned>(&self, url: Url) -> Result<T> {
        let response = self
            .http
            .get(url)
            .bearer_auth(&self.token)
            .send()
            .await
            .context("Could not connect to Gmail")?;
        if response.status() == StatusCode::UNAUTHORIZED {
            return Err(ReconnectRequired("Google requires you to reconnect").into());
        }
        ensure!(
            response.status().is_success(),
            "Google API returned HTTP {}",
            response.status().as_u16()
        );
        response.json().await.context("Invalid Gmail response")
    }
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct MessagePage {
    #[serde(default)]
    pub messages: Vec<MessageId>,
    pub next_page_token: Option<String>,
}

#[derive(Deserialize)]
pub struct MessageId {
    pub id: String,
}

#[cfg(test)]
mod tests {
    use super::*;
    use axum::{
        http::{header, HeaderMap},
        routing::get,
        Json, Router,
    };

    #[tokio::test]
    async fn gmail_connection_check_only_reads_the_profile() {
        let router = Router::new().route(
            "/gmail/v1/users/me/profile",
            get(|headers: HeaderMap| async move {
                assert_eq!(headers[header::AUTHORIZATION], "Bearer test-access");
                Json(serde_json::json!({"emailAddress": "finance@example.com"}))
            }),
        );
        let listener = tokio::net::TcpListener::bind("127.0.0.1:0").await.unwrap();
        let addr = listener.local_addr().unwrap();
        let server = tokio::spawn(async move { axum::serve(listener, router).await.unwrap() });
        let client = Client::new();
        let mailbox = Mailbox {
            http: &client,
            token: "test-access".into(),
            base: Url::parse(&format!("http://{addr}/gmail/v1/users/me/")).unwrap(),
        };
        assert_eq!(mailbox.profile().await.unwrap(), "finance@example.com");
        server.abort();
    }
}
