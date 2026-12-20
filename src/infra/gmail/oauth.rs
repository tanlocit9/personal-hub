use super::{Gmail, Mailbox, ReconnectRequired};
use crate::infra::private_dir;
use anyhow::{ensure, Context, Result};
use base64::{engine::general_purpose::URL_SAFE_NO_PAD, Engine};
use reqwest::Url;
use serde::Deserialize;
use sha2::{Digest, Sha256};
use std::{fs, io::Write, time::Instant};
use uuid::Uuid;

const TOKEN_URL: &str = "https://oauth2.googleapis.com/token";

const GMAIL_SCOPE: &str = "https://www.googleapis.com/auth/gmail.readonly";

pub(super) struct Pending {
    state: String,
    verifier: String,
    redirect: String,
    created: Instant,
}

#[derive(Deserialize)]
pub struct Callback {
    state: String,
    code: Option<String>,
}

#[derive(Deserialize)]
struct Token {
    access_token: String,
    refresh_token: Option<String>,
}

pub struct Credentials {
    pub client_id: String,
    pub client_secret: String,
}

pub struct Connection {
    pub account: String,
    refresh_token: String,
}

impl Gmail {
    pub async fn start(&self, credentials: &Credentials, redirect: String) -> Result<Url> {
        let verifier = format!("{}{}", Uuid::new_v4().simple(), Uuid::new_v4().simple());
        let state = Uuid::new_v4().simple().to_string();
        let challenge = URL_SAFE_NO_PAD.encode(Sha256::digest(verifier.as_bytes()));
        let mut url = Url::parse("https://accounts.google.com/o/oauth2/v2/auth")?;
        url.query_pairs_mut().extend_pairs([
            ("client_id", credentials.client_id.as_str()),
            ("redirect_uri", &redirect),
            ("response_type", "code"),
            ("scope", GMAIL_SCOPE),
            ("access_type", "offline"),
            ("prompt", "consent"),
            ("state", &state),
            ("code_challenge", &challenge),
            ("code_challenge_method", "S256"),
        ]);
        *self.pending.lock().await = Some(Pending {
            state,
            verifier,
            redirect,
            created: Instant::now(),
        });
        Ok(url)
    }

    pub async fn finish(
        &self,
        credentials: &Credentials,
        callback: Callback,
    ) -> Result<Connection> {
        let pending = {
            let mut guard = self.pending.lock().await;
            ensure!(
                guard.as_ref().is_some_and(
                    |p| p.state == callback.state && p.created.elapsed().as_secs() < 600
                ),
                "The OAuth session is expired or invalid"
            );
            guard.take().expect("checked pending session")
        };
        let code = callback.code.context("Google access was not granted")?;
        let response = self
            .http
            .post(TOKEN_URL)
            .form(&[
                ("client_id", credentials.client_id.as_str()),
                ("client_secret", credentials.client_secret.as_str()),
                ("code", code.as_str()),
                ("code_verifier", pending.verifier.as_str()),
                ("redirect_uri", pending.redirect.as_str()),
                ("grant_type", "authorization_code"),
            ])
            .send()
            .await
            .context("Could not connect to Google OAuth")?;
        ensure!(
            response.status().is_success(),
            "Google rejected the OAuth code"
        );
        let token: Token = response.json().await.context("Invalid OAuth response")?;
        let refresh_token = token
            .refresh_token
            .context("Google did not return a refresh token")?;
        let account = Mailbox::new(&self.http, token.access_token)
            .profile()
            .await?;
        Ok(Connection {
            account,
            refresh_token,
        })
    }

    pub fn save_connection(&self, connection: Connection) -> Result<()> {
        let directory = self
            .token_file
            .parent()
            .context("Missing Gmail token directory")?;
        private_dir(directory)?;
        let mut file = tempfile::NamedTempFile::new_in(directory)?;
        private_token_file(file.path())?;
        file.write_all(connection.refresh_token.as_bytes())?;
        file.as_file().sync_all()?;
        file.persist(&self.token_file)
            .context("Could not save the token")?;
        #[cfg(unix)]
        fs::File::open(directory)?.sync_all()?;
        Ok(())
    }

    pub(super) async fn access_token(&self, credentials: &Credentials) -> Result<String> {
        private_token_file(&self.token_file)?;
        let refresh = fs::read_to_string(&self.token_file)
            .context("Open the app to connect your Google account")?;
        let response = self
            .http
            .post(TOKEN_URL)
            .form(&[
                ("client_id", credentials.client_id.as_str()),
                ("client_secret", credentials.client_secret.as_str()),
                ("refresh_token", refresh.as_str()),
                ("grant_type", "refresh_token"),
            ])
            .send()
            .await
            .context("Could not connect to Google OAuth")?;
        if !response.status().is_success() {
            let body: serde_json::Value = response.json().await.unwrap_or_default();
            if body["error"] == "invalid_grant" {
                return Err(ReconnectRequired(
                    "The token is no longer valid. Open the app to reconnect",
                )
                .into());
            }
            anyhow::bail!("Google rejected the token refresh");
        }
        let token: Token = response.json().await.context("Invalid OAuth response")?;
        Ok(token.access_token)
    }
}

fn private_token_file(path: &std::path::Path) -> Result<()> {
    let metadata =
        fs::symlink_metadata(path).context("Open the app to connect your Google account")?;
    ensure!(metadata.is_file(), "The token path must be a regular file");
    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        ensure!(
            metadata.permissions().mode() & 0o077 == 0,
            "The data directory must support 0600 permissions for token files. On WSL, use a directory in your Linux home"
        );
    }
    Ok(())
}
