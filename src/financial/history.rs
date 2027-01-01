use anyhow::{ensure, Result};
use chrono::{FixedOffset, NaiveDate, Utc};
use serde::{Deserialize, Serialize};
use serde_json::Value;
use sqlx::SqlitePool;
use std::collections::BTreeMap;

#[derive(Serialize, Deserialize)]
pub(super) struct Book {
    revision: i64,
    events: Vec<Value>,
    marks: Vec<Close>,
    #[serde(default)]
    goals: BTreeMap<String, String>,
}
#[derive(Serialize, Deserialize)]
struct Close {
    session: String,
    prices: BTreeMap<String, u64>,
    index: Option<f64>,
}

pub(super) async fn load(db: &SqlitePool) -> Result<Book> {
    let mut tx = db.begin().await?;
    let row: Option<(i64, String)> =
        sqlx::query_as("SELECT revision,events FROM financial_investment_book WHERE id=1")
            .fetch_optional(&mut *tx)
            .await?;
    let (revision, json) = row.unwrap_or((0, "[]".into()));
    let rows: Vec<(String, String, Option<f64>)> =
        sqlx::query_as("SELECT session,prices,vn_index FROM financial_closes ORDER BY session")
            .fetch_all(&mut *tx)
            .await?;
    let goals: Option<String> =
        sqlx::query_scalar("SELECT value FROM settings WHERE key='financial.goals'")
            .fetch_optional(&mut *tx)
            .await?;
    tx.commit().await?;
    let mut marks = Vec::new();
    for (session, prices, index) in rows {
        marks.push(Close {
            session,
            prices: serde_json::from_str(&prices)?,
            index,
        });
    }
    Ok(Book {
        revision,
        goals: serde_json::from_str(goals.as_deref().unwrap_or("{}"))?,
        events: serde_json::from_str(&json)?,
        marks,
    })
}

const MAX_AMOUNT: i64 = 9_007_199_254_740_991;

fn symbol_ok(s: &str) -> bool {
    (3..=10).contains(&s.len())
        && s.as_bytes()[0].is_ascii_uppercase()
        && s.bytes()
            .all(|c| c.is_ascii_uppercase() || c.is_ascii_digit())
}

fn validate_events(events: &[Value], today: NaiveDate) -> Result<()> {
    let mut previous = None;
    let mut cash = 0i128;
    let mut shares = BTreeMap::<&str, i128>::new();
    for e in events {
        let day = e["day"].as_str().unwrap_or_default();
        let date = NaiveDate::parse_from_str(day, "%Y-%m-%d")?;
        ensure!(
            date.to_string() == day && date <= today && previous.is_none_or(|p| p <= date),
            "Sai ngày giao dịch."
        );
        previous = Some(date);
        let amount = e["amount"].as_i64().unwrap_or_default();
        ensure!((1..=MAX_AMOUNT).contains(&amount), "Sai số tiền.");
        let symbol = e["symbol"].as_str().unwrap_or_default();
        let kind = e["kind"].as_str().unwrap_or_default();
        match kind {
            "deposit" => cash += i128::from(amount),
            "withdraw" => cash -= i128::from(amount),
            "dividend" if symbol_ok(symbol) => cash += i128::from(amount),
            "buy" | "sell" if symbol_ok(symbol) => {
                let qty = e["qty"].as_i64().unwrap_or_default();
                let fee = e["fee"].as_i64().unwrap_or(-1);
                ensure!(
                    (1..=MAX_AMOUNT).contains(&qty)
                        && (qty % 100 == 0 || e["source"] == "tcbs")
                        && (0..=MAX_AMOUNT).contains(&fee),
                    "Sai khối lượng hoặc phí."
                );
                let gross = i128::from(amount) * i128::from(qty);
                let position = shares.entry(symbol).or_default();
                let sign = if kind == "buy" { 1i128 } else { -1 };
                *position += sign * i128::from(qty);
                ensure!(
                    *position >= 0 && gross + i128::from(fee) <= i128::from(MAX_AMOUNT),
                    "Sai vị thế hoặc giá trị."
                );
                cash -= sign * gross + i128::from(fee);
            }
            _ => anyhow::bail!("Giao dịch không hợp lệ."),
        }
        ensure!(
            (0..=i128::from(MAX_AMOUNT)).contains(&cash),
            "Số dư không hợp lệ."
        );
    }
    Ok(())
}

pub(super) async fn save(db: &SqlitePool, book: Book) -> Result<i64> {
    let today = Utc::now()
        .with_timezone(&FixedOffset::east_opt(7 * 3600).unwrap())
        .date_naive();
    validate_events(&book.events, today)?;
    let mut tx = db.begin_with("BEGIN IMMEDIATE").await?;
    let current: Option<i64> =
        sqlx::query_scalar("SELECT revision FROM financial_investment_book WHERE id=1")
            .fetch_optional(&mut *tx)
            .await?;
    ensure!(
        current.unwrap_or(0) == book.revision,
        "Sổ đã thay đổi ở tab khác. Tải lại trước khi lưu."
    );
    if book.events.is_empty() {
        let count: i64 = sqlx::query_scalar(
            "SELECT COALESCE(MAX(json_array_length(events)),0) FROM financial_investment_book",
        )
        .fetch_one(&mut *tx)
        .await?;
        ensure!(
            count == 0 && book.marks.is_empty(),
            "Không thể ghi đè sổ đã có bằng sổ trống."
        );
    }
    if !book.goals.is_empty() {
        sqlx::query("INSERT INTO settings VALUES('financial.goals',?) ON CONFLICT(key) DO UPDATE SET value=excluded.value")
        .bind(serde_json::to_string(&book.goals)?).execute(&mut *tx).await?;
    }
    let next = book.revision + 1;
    sqlx::query("INSERT INTO financial_investment_book VALUES(1,?,?) ON CONFLICT(id) DO UPDATE SET revision=excluded.revision,events=excluded.events")
 .bind(next).bind(serde_json::to_string(&book.events)?).execute(&mut *tx).await?;
    sqlx::query("DELETE FROM financial_closes")
        .execute(&mut *tx)
        .await?;
    for mark in book.marks {
        let day = NaiveDate::parse_from_str(&mark.session, "%Y-%m-%d")?;
        ensure!(
            day.to_string() == mark.session
                && day <= today
                && mark.prices.keys().all(|k| symbol_ok(k))
                && mark
                    .prices
                    .values()
                    .all(|v| *v > 0 && *v <= 9007199254740991)
                && mark.index.is_none_or(|v| v > 0.0 && v.is_finite()),
            "Phiên giá không hợp lệ."
        );
        sqlx::query("INSERT INTO financial_closes VALUES(?,?,?)")
            .bind(mark.session)
            .bind(serde_json::to_string(&mark.prices)?)
            .bind(mark.index)
            .execute(&mut *tx)
            .await?;
    }
    tx.commit().await?;
    Ok(next)
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn reject_bad_ledger_before_save() {
        let day = NaiveDate::from_ymd_opt(2026, 1, 5).unwrap();
        let deposit = serde_json::json!({"day":"2026-01-05","kind":"deposit","amount":1000});
        for bad in [
            serde_json::json!({}),
            serde_json::json!({"day":"2026-01-04","kind":"deposit","amount":5}),
            serde_json::json!({"day":"2026-01-05","kind":"sell","symbol":"TNG","amount":5,"qty":100,"fee":0}),
            serde_json::json!({"day":"2026-01-05","kind":"withdraw","amount":1001}),
        ] {
            assert!(validate_events(&[deposit.clone(), bad], day).is_err());
        }
    }

    #[tokio::test]
    async fn goals_can_precede_investing() -> Result<()> {
        let dir = tempfile::tempdir()?;
        let db = crate::infra::sqlite::open(dir.path()).await?;
        let mut book = load(&db).await?;
        book.goals.insert("spend".into(), "5000000".into());
        save(&db, book).await?;
        assert_eq!(load(&db).await?.goals["spend"], "5000000");
        db.close().await;
        Ok(())
    }

    #[tokio::test]
    async fn history_is_atomic_and_revision_checked() -> Result<()> {
        let dir = tempfile::tempdir()?;
        let db = crate::infra::sqlite::open(dir.path()).await?;
        let mut book = load(&db).await?;
        assert_eq!(book.revision, 0);
        book.events
            .push(serde_json::json!({"kind":"deposit","day":"2024-01-01","amount":500}));
        book.marks.push(Close {
            session: "2024-01-01".into(),
            prices: BTreeMap::new(),
            index: Some(1020.),
        });
        assert_eq!(save(&db, book).await?, 1);
        let mut stale = load(&db).await?;
        assert_eq!(stale.marks[0].index, Some(1020.));
        stale.revision = 0;
        assert!(save(&db, stale).await.is_err());
        let mut bad = load(&db).await?;
        bad.marks[0].session = "bad".into();
        assert!(save(&db, bad).await.is_err());
        assert_eq!(load(&db).await?.revision, 1);
        assert_eq!(load(&db).await?.marks.len(), 1);
        db.close().await;
        Ok(())
    }
}
