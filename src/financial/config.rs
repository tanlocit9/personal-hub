use anyhow::{ensure, Context, Result};
use serde::{Deserialize, Serialize};
use std::{collections::HashSet, path::PathBuf};

pub const CREDIT_CARD_STATEMENT: &str = "credit_card_statement";

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
pub struct BankConfig {
    pub key: String,
    pub name: String,
    #[serde(default)]
    pub senders: Vec<String>,
    #[serde(default)]
    cards: Vec<CardConfig>,
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct CardConfig {
    id: String,
    name: String,
}

fn read_config(filename: &str) -> Result<String> {
    let path = std::env::var_os("HUB_CONFIG_DIR")
        .map(PathBuf::from)
        .unwrap_or_else(|| PathBuf::from("config"))
        .join(filename);
    std::fs::read_to_string(&path).with_context(|| format!("Could not read {}", path.display()))
}

pub fn catalog() -> Result<Vec<BankConfig>> {
    let json = read_config("banks.json")?;
    let mut banks: Vec<BankConfig> =
        serde_json::from_str(&json).context("Invalid banks.json configuration")?;
    let mut keys = HashSet::new();
    let mut senders = HashSet::new();
    let mut cards = HashSet::new();
    for bank in &mut banks {
        ensure!(
            !bank.key.is_empty()
                && bank
                    .key
                    .bytes()
                    .all(|byte| byte.is_ascii_lowercase() || byte.is_ascii_digit() || byte == b'-')
                && !bank.name.trim().is_empty()
                && keys.insert(bank.key.clone()),
            "Bank keys must be unique slugs and bank names must be present"
        );
        for card in &bank.cards {
            ensure!(
                !card.id.trim().is_empty()
                    && !card.name.trim().is_empty()
                    && cards.insert(card.id.as_str()),
                "Configured cards must have unique IDs and nonempty names"
            );
        }
        if bank.key == "vib" && bank.senders.is_empty() {
            if let Ok(sender) = std::env::var("FINANCE_VIB_SENDER") {
                if !sender.trim().is_empty() {
                    bank.senders.push(sender);
                }
            }
        }
        for sender in &mut bank.senders {
            *sender = sender.trim().to_ascii_lowercase();
            let addresses =
                mailparse::addrparse(sender).context("Invalid sender in bank config")?;
            ensure!(
                matches!(addresses.as_slice(), [mailparse::MailAddr::Single(address)]
                    if address.addr == *sender && address.display_name.is_none())
                    && senders.insert(sender.clone()),
                "Bank senders must be unique email addresses"
            );
        }
    }
    Ok(banks)
}

#[derive(Deserialize, Serialize)]
#[serde(deny_unknown_fields)]
pub struct MailLabel {
    pub key: String,
    pub name: String,
    pub mail_type: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub mail_type_name: Option<String>,
}

pub fn gmail_labels() -> Result<Vec<MailLabel>> {
    let json = read_config("mail-labels.json")?;
    let labels: Vec<MailLabel> =
        serde_json::from_str(&json).context("Invalid config/mail-labels.json configuration")?;
    ensure!(
        !labels.is_empty(),
        "Configure at least one Gmail label in config/mail-labels.json"
    );
    let mut names = HashSet::new();
    let mut keys = HashSet::new();
    for label in &labels {
        ensure!(
            valid_mail_key(&label.key) && keys.insert(label.key.as_str()),
            "Mail label keys must be unique slugs"
        );
        ensure!(
            !label.name.trim().is_empty() && names.insert(label.name.as_str()),
            "Gmail label names must be nonempty and unique"
        );
        ensure!(
            valid_mail_key(&label.mail_type),
            "Mail types must use lowercase ASCII letters, digits, underscores or hyphens"
        );
    }
    Ok(labels)
}

fn valid_mail_key(value: &str) -> bool {
    !value.is_empty()
        && value.bytes().all(|byte| {
            byte.is_ascii_lowercase() || byte.is_ascii_digit() || matches!(byte, b'_' | b'-')
        })
}

pub fn gmail_credentials() -> Result<crate::infra::gmail::Credentials> {
    fn required(name: &str) -> Result<String> {
        std::env::var(name)
            .ok()
            .filter(|value| !value.trim().is_empty())
            .with_context(|| format!("Missing configuration setting {name}"))
    }
    Ok(crate::infra::gmail::Credentials {
        client_id: required("FINANCE_GOOGLE_CLIENT_ID")?,
        client_secret: required("FINANCE_GOOGLE_CLIENT_SECRET")?,
    })
}
