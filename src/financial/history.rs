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
        events: serde_json::from_str(&json)?,
        marks,
    })
}

pub(super) async fn save(db: &SqlitePool, book: Book) -> Result<i64> {
    let today = Utc::now()
        .with_timezone(&FixedOffset::east_opt(7 * 3600).unwrap())
        .date_naive();
    ensure!(
        !book.events.is_empty() && book.events.iter().all(Value::is_object),
        "Sổ giao dịch trống hoặc không hợp lệ."
    );
    let mut tx = db.begin_with("BEGIN IMMEDIATE").await?;
    let current: Option<i64> =
        sqlx::query_scalar("SELECT revision FROM financial_investment_book WHERE id=1")
            .fetch_optional(&mut *tx)
            .await?;
    ensure!(
        current.unwrap_or(0) == book.revision,
        "Sổ đã thay đổi ở tab khác. Tải lại trước khi lưu."
    );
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
