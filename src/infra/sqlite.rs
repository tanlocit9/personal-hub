use crate::infra::private_dir;
use anyhow::{ensure, Context, Result};
use sqlx::{
    migrate::MigrateError,
    sqlite::{SqliteConnectOptions, SqliteJournalMode, SqlitePoolOptions},
    Connection, SqliteConnection, SqlitePool,
};
use std::{path::Path, time::Duration};

fn options(path: &Path) -> SqliteConnectOptions {
    SqliteConnectOptions::new()
        .filename(path.join("personal-hub.sqlite"))
        .create_if_missing(true)
        .foreign_keys(true)
        .journal_mode(SqliteJournalMode::Wal)
        .busy_timeout(Duration::from_secs(10))
}

pub async fn open(path: &Path) -> Result<SqlitePool> {
    private_dir(path).context("Could not create the Personal Hub data directory")?;
    let db = SqlitePoolOptions::new()
        .connect_with(options(path))
        .await
        .context("Could not open the SQLite database")?;
    let mut tx = db.begin_with("BEGIN IMMEDIATE").await?;
    initialize(&mut tx).await?;
    tx.commit().await?;
    Ok(db)
}

pub async fn reset(path: &Path) -> Result<()> {
    private_dir(path)?;
    // Disable foreign keys so the reset can drop tables in any order.
    let mut connection = SqliteConnection::connect_with(&options(path).foreign_keys(false)).await?;
    let mut tx = connection.begin_with("BEGIN IMMEDIATE").await?;
    let objects: Vec<(String, String)> = sqlx::query_as(
        "SELECT type, name FROM sqlite_schema
         WHERE type IN ('table', 'view') AND name NOT GLOB 'sqlite_*'
         ORDER BY type DESC",
    )
    .fetch_all(&mut *tx)
    .await?;
    for (kind, name) in objects {
        let name = name.replace('"', "\"\"");
        sqlx::query(&format!("DROP {kind} IF EXISTS \"{name}\""))
            .execute(&mut *tx)
            .await?;
    }
    initialize(&mut tx).await?;
    ensure!(
        sqlx::query("PRAGMA foreign_key_check")
            .fetch_optional(&mut *tx)
            .await?
            .is_none(),
        "The reset database failed its foreign key check"
    );
    tx.commit().await?;
    Ok(())
}

async fn initialize(connection: &mut SqliteConnection) -> Result<()> {
    match sqlx::migrate!("./migrations").run(connection).await {
        Err(MigrateError::VersionMissing(version) | MigrateError::VersionMismatch(version)) => {
            anyhow::bail!(
                "Personal Hub SQLite migration {version} differs from this build. Use a new --data-dir or run --fresh to erase and recreate the development database"
            )
        }
        result => result.context("Could not initialize the Personal Hub SQLite schema"),
    }
}

pub async fn setting(db: &SqlitePool, key: &str) -> Result<Option<String>> {
    Ok(sqlx::query_scalar("SELECT value FROM settings WHERE key=?")
        .bind(key)
        .fetch_optional(db)
        .await?)
}

pub async fn set(db: &SqlitePool, key: &str, value: &str) -> Result<()> {
    sqlx::query(
        "INSERT INTO settings VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value",
    )
    .bind(key)
    .bind(value)
    .execute(db)
    .await?;
    Ok(())
}
