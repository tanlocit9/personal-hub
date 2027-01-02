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
    #[serde(default)]
    evidence: Option<Evidence>,
}

#[derive(Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct Evidence {
    source: String,
    source_unit: Option<String>,
    fetched_at: Option<String>,
    data_versions: Option<BTreeMap<String, String>>,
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
    let raw: Option<String> =
        sqlx::query_scalar("SELECT value FROM settings WHERE key='financial.closeEvidence'")
            .fetch_optional(&mut *tx)
            .await?;
    let mut sources: BTreeMap<String, Evidence> =
        serde_json::from_str(raw.as_deref().unwrap_or("{}"))?;
    tx.commit().await?;
    let mut marks = Vec::new();
    for (session, prices, index) in rows {
        marks.push(Close {
            evidence: sources.remove(&session),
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

#[cfg(test)]
fn validate_events(events: &[Value], today: NaiveDate) -> Result<()> {
    validate_book(events, &[], today)
}

fn validate_book(events: &[Value], marks: &[Close], today: NaiveDate) -> Result<()> {
    let mut fills = std::collections::BTreeSet::new();
    let mut pending = BTreeMap::<NaiveDate, i128>::new();
    let mut closes = marks.iter().peekable();
    let mut previous = None;
    let mut cash = 0i128;
    let mut shares = BTreeMap::<&str, i128>::new();
    for (i, e) in events.iter().enumerate() {
        let day = e["day"].as_str().unwrap_or_default();
        let date = NaiveDate::parse_from_str(day, "%Y-%m-%d")?;
        ensure!(
            date.to_string() == day && date <= today && previous.is_none_or(|p| p <= date),
            "Sai ngày giao dịch."
        );
        previous = Some(date);
        let amount = e["amount"].as_i64().unwrap_or_default();
        let noncash = matches!(e["kind"].as_str(), Some("split" | "stockDividend"));
        if noncash {
            ensure!(
                e["amount"].as_i64() == Some(0) && e["fee"].as_i64() == Some(0),
                "Sự kiện cổ phiếu không ghi tiền."
            );
        } else {
            ensure!((1..=MAX_AMOUNT).contains(&amount), "Sai số tiền.");
        }
        let symbol = e["symbol"].as_str().unwrap_or_default();
        let kind = e["kind"].as_str().unwrap_or_default();
        let tcbs = e["source"] == "tcbs";
        if tcbs {
            let id = e["messageId"].as_str().unwrap_or_default();
            let line = e["line"].as_i64().unwrap_or_default();
            ensure!(
                matches!(kind, "buy" | "sell")
                    && !id.trim().is_empty()
                    && (1..=MAX_AMOUNT).contains(&line)
                    && fills.insert((id, line)),
                "Sai hoặc trùng dòng TCBS."
            );
            let raw = e["settlement"].as_str().unwrap_or_default();
            let due = NaiveDate::parse_from_str(raw, "%Y-%m-%d")?;
            ensure!(
                due.to_string() == raw && due >= date,
                "Sai ngày thanh toán TCBS."
            );
            if kind == "sell" {
                let net = i128::from(amount) * i128::from(e["qty"].as_i64().unwrap_or_default())
                    - i128::from(e["fee"].as_i64().unwrap_or_default());
                ensure!(net >= 0, "Phí vượt giá trị bán.");
                if due > date {
                    *pending.entry(due).or_default() += net;
                }
            }
        }
        match kind {
            "deposit" => cash += i128::from(amount),
            "withdraw" => {
                cash -= i128::from(amount);
                pending.retain(|due, _| *due > date);
                ensure!(
                    cash >= pending.values().sum::<i128>(),
                    "Tiền bán chưa thanh toán."
                );
            }
            "dividend" if symbol_ok(symbol) => cash += i128::from(amount),
            "split" | "stockDividend" if symbol_ok(symbol) => {
                let qty = i128::from(e["qty"].as_i64().unwrap_or_default());
                let position = shares.entry(symbol).or_default();
                ensure!(*position > 0 && qty > 0, "Thiếu vị thế hoặc số cổ phiếu.");
                if kind == "split" {
                    ensure!(
                        e["before"].as_i64().map(i128::from) == Some(*position) && qty != *position,
                        "Sai số cổ phiếu trước chia tách."
                    );
                    *position = qty;
                } else {
                    *position += qty;
                }
                ensure!(*position <= i128::from(MAX_AMOUNT), "Vị thế quá lớn.");
            }
            "buy" | "sell" | "rights" if symbol_ok(symbol) => {
                let qty = e["qty"].as_i64().unwrap_or_default();
                let fee = e["fee"].as_i64().unwrap_or(-1);
                ensure!(
                    (1..=MAX_AMOUNT).contains(&qty)
                        && (kind != "buy" || qty % 100 == 0 || tcbs)
                        && (0..=MAX_AMOUNT).contains(&fee),
                    "Sai khối lượng hoặc phí."
                );
                let gross = i128::from(amount) * i128::from(qty);
                let position = shares.entry(symbol).or_default();
                let sign = if kind == "sell" { -1i128 } else { 1 };
                *position += sign * i128::from(qty);
                ensure!(
                    (0..=i128::from(MAX_AMOUNT)).contains(position)
                        && gross + i128::from(fee) <= i128::from(MAX_AMOUNT),
                    "Sai vị thế hoặc giá trị."
                );
                if kind != "sell" {
                    pending.retain(|due, _| *due > date);
                    let free = (cash - pending.values().sum::<i128>()).max(0);
                    let advance = (gross + i128::from(fee) - free).max(0);
                    ensure!(
                        advance == i128::from(e["advance"].as_i64().unwrap_or_default()),
                        "Cần xác nhận đúng số tiền ứng trước."
                    );
                }
                cash -= sign * gross + i128::from(fee);
            }
            _ => anyhow::bail!("Giao dịch không hợp lệ."),
        }
        ensure!(
            (0..=i128::from(MAX_AMOUNT)).contains(&cash),
            "Số dư không hợp lệ."
        );
        let next = events.get(i + 1).and_then(|row| row["day"].as_str());
        while let Some(mark) = closes.next_if(|m| next.is_none_or(|n| m.session.as_str() < n)) {
            ensure!(
                mark.session.as_str() >= day,
                "Phiên trước giao dịch hoặc sai thứ tự."
            );
            let mut nav = cash;
            for (symbol, qty) in &shares {
                if *qty > 0 {
                    let price = mark
                        .prices
                        .get(*symbol)
                        .ok_or_else(|| anyhow::anyhow!("Thiếu giá {symbol}"))?;
                    ensure!(*qty <= i128::from(MAX_AMOUNT), "Vị thế quá lớn.");
                    nav += *qty * i128::from(*price);
                    ensure!(nav <= i128::from(MAX_AMOUNT), "NAV quá lớn.");
                }
            }
        }
    }
    Ok(())
}

pub(super) async fn save(db: &SqlitePool, book: Book) -> Result<i64> {
    let today = Utc::now()
        .with_timezone(&FixedOffset::east_opt(7 * 3600).unwrap())
        .date_naive();
    validate_book(&book.events, &book.marks, today)?;
    let mut sources = BTreeMap::new();
    for mark in &book.marks {
        if let Some(ev) = &mark.evidence {
            ensure!(
                matches!(ev.source.as_str(), "manual" | "omni-query"),
                "Sai nguồn giá."
            );
            if ev.source_unit.is_some() || ev.fetched_at.is_some() || ev.data_versions.is_some() {
                ensure!(
                    ev.source == "omni-query"
                        && matches!(ev.source_unit.as_deref(), Some("VND" | "thousand-VND"))
                        && ev.fetched_at.as_deref().is_some_and(|stamp| {
                            chrono::DateTime::parse_from_rfc3339(stamp).is_ok()
                        })
                        && ev
                            .data_versions
                            .as_ref()
                            .is_some_and(|v| v.keys().eq(mark.prices.keys())
                                && v.values().all(|s| !s.is_empty())),
                    "Sai phiên bản giá."
                );
            }
            sources.insert(&mark.session, ev);
        }
    }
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
    sqlx::query("INSERT INTO settings VALUES('financial.closeEvidence',?) ON CONFLICT(key) DO UPDATE SET value=excluded.value")
        .bind(serde_json::to_string(&sources)?).execute(&mut *tx).await?;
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

    #[test]
    fn validate_settlement_and_historical_positions() {
        let today = NaiveDate::from_ymd_opt(2026, 1, 9).unwrap();
        let events: Vec<Value> = serde_json::from_value(serde_json::json!([
            {"day":"2026-01-05","kind":"deposit","amount":2000000},
            {"day":"2026-01-05","kind":"buy","amount":10000,"qty":200,"symbol":"TNG","fee":0},
            {"day":"2026-01-06","kind":"sell","amount":10000,"qty":100,"symbol":"TNG","fee":0,"source":"tcbs","settlement":"2026-01-08","messageId":"m","line":1}
        ])).unwrap();
        validate_events(&events, today).unwrap();
        let mut purchase = events.clone();
        purchase.push(serde_json::json!({"day":"2026-01-07","kind":"buy","symbol":"MBS","qty":100,"amount":9900,"fee":1000}));
        assert!(validate_events(&purchase, today).is_err());
        purchase[3]["advance"] = serde_json::json!(990000);
        assert!(validate_events(&purchase, today).is_err());
        purchase[3]["advance"] = serde_json::json!(991000);
        validate_events(&purchase, today).unwrap();
        purchase[3]["day"] = serde_json::json!("2026-01-08");
        purchase[3]["advance"] = Value::Null;
        validate_events(&purchase, today).unwrap();
        let mut dup = events.clone();
        dup.push(events[2].clone());
        assert!(validate_events(&dup, today).is_err());
        dup.pop();
        dup[2]["settlement"] = serde_json::json!("2026-01-05");
        assert!(validate_events(&dup, today).is_err());
        let mut sale = events.clone();
        sale.push(serde_json::json!({"day":"2026-01-07","kind":"withdraw","amount":1}));
        assert!(validate_events(&sale, today).is_err());
        sale[3]["day"] = serde_json::json!("2026-01-08");
        validate_events(&sale, today).unwrap();
        let mut mark = Close {
            session: "2026-01-05".into(),
            prices: BTreeMap::new(),
            index: None,
            evidence: None,
        };
        assert!(validate_book(&events, std::slice::from_ref(&mark), today).is_err());
        mark.prices.insert("TNG".into(), 10000);
        validate_book(&events, std::slice::from_ref(&mark), today).unwrap();
        mark.session = "2026-01-04".into();
        assert!(validate_book(&events, &[mark], today).is_err());
    }

    #[tokio::test]
    async fn corporate_actions_roundtrip_and_reject_invalid_replacement() -> Result<()> {
        let dir = tempfile::tempdir()?;
        let db = crate::infra::sqlite::open(dir.path()).await?;
        let book: Book = serde_json::from_value(serde_json::json!({
        "revision":0,"goals":{"bank":"500000"},"marks":[{"session":"2026-01-05","prices":{"AAA":10000}}],
        "events":[
        {"day":"2026-01-05","kind":"deposit","amount":2000000},
        {"day":"2026-01-05","kind":"buy","symbol":"AAA","amount":10000,"fee":0,"qty":100},
        {"day":"2026-01-05","kind":"split","symbol":"AAA","amount":0,"fee":0,"before":100,"qty":200},
        {"day":"2026-01-05","kind":"stockDividend","symbol":"AAA","amount":0,"fee":0,"qty":7},
        {"day":"2026-01-05","kind":"rights","symbol":"AAA","amount":10000,"fee":200,"qty":3},
        {"day":"2026-01-05","kind":"sell","symbol":"AAA","amount":10000,"fee":0,"qty":210}
        ]}))?;
        let expected = book.events.clone();
        save(&db, book).await?;
        for (i, key, value) in [
            (2, "before", 99),
            (3, "fee", 1),
            (4, "qty", 100),
            (5, "qty", 211),
        ] {
            let mut bad = load(&db).await?;
            bad.events[i][key] = value.into();
            assert!(save(&db, bad).await.is_err());
        }
        let saved = load(&db).await?;
        assert_eq!(saved.events, expected);
        assert_eq!(saved.revision, 1);
        assert_eq!(saved.goals["bank"], "500000");
        db.close().await;
        Ok(())
    }

    #[tokio::test]
    async fn query_evidence_and_empty_undo_are_atomic() -> Result<()> {
        let dir = tempfile::tempdir()?;
        let db = crate::infra::sqlite::open(dir.path()).await?;
        let book: Book = serde_json::from_value(serde_json::json!({
            "revision":0,
            "events":[{"kind":"deposit","amount":2000000,"day":"2026-01-05"}],
            "marks":[{"session":"2026-01-05","prices":{"TNG":20000},
                "evidence":{"source":"omni-query","sourceUnit":"thousand-VND",
                "fetchedAt":"2026-01-05T09:00:00.000Z","dataVersions":{"TNG":"v1"}}}]
        }))?;
        save(&db, book).await?;
        let mut undo = load(&db).await?;
        undo.events.clear();
        undo.marks.clear();
        assert!(save(&db, undo).await.is_err());
        let retained = load(&db).await?;
        assert_eq!(retained.revision, 1);
        assert_eq!(retained.events.len(), 1);
        assert_eq!(
            serde_json::to_value(retained)?["marks"][0]["evidence"]["dataVersions"]["TNG"],
            "v1"
        );
        db.close().await;
        Ok(())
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
            evidence: Some(Evidence {
                source: "manual".into(),
                source_unit: None,
                fetched_at: None,
                data_versions: None,
            }),
        });
        assert_eq!(save(&db, book).await?, 1);
        let mut stale = load(&db).await?;
        assert_eq!(stale.marks[0].index, Some(1020.));
        assert_eq!(stale.marks[0].evidence.as_ref().unwrap().source, "manual");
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
