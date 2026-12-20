mod vib;

use anyhow::{Context, Result};
use chrono::NaiveDate;
use serde::{Deserialize, Serialize};

#[derive(Deserialize, Serialize, PartialEq, Eq)]
pub struct Fields {
    total: i64,
    minimum: Option<i64>,
    due: String,
    cycle: String,
}

pub type Parser = fn(&str) -> Result<Fields>;

pub fn statement_parser(bank: &str) -> Option<Parser> {
    match bank {
        "vib" => Some(vib::fields),
        _ => None,
    }
}

fn date(value: &str) -> Result<String> {
    ["%Y-%m-%d", "%d/%m/%Y", "%d-%m-%Y"]
        .iter()
        .find_map(|format| NaiveDate::parse_from_str(value.trim(), format).ok())
        .map(|date| date.to_string())
        .context("Invalid statement date")
}
