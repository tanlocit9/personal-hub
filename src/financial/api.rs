use super::{config, inbox, Financial, ENTRY, GMAIL_STATUS_KEY};
use crate::infra::{gmail::Callback, sqlite};
use anyhow::Context;
use axum::{
    extract::{Path, Query, State},
    http::{HeaderMap, StatusCode},
    response::{IntoResponse, Redirect, Response},
    routing::{get, post},
    Json, Router,
};
use serde::Deserialize;
use serde_json::json;

const PAGE_SIZE: i64 = 25;

#[derive(Clone)]
struct Web {
    app: Financial,
    origin: String,
    csrf: String,
}

pub(super) fn router(app: Financial, origin: String) -> Router {
    Router::new()
        .route("/api/financial/history", get(history).post(save_history))
        .route("/api/financial/mail", get(mail))
        .route("/api/financial/due", get(due))
        .route("/api/financial/mail/{id}", get(mail_detail))
        .route("/api/financial/tcbs/{id}", post(tcbs_report))
        .route("/api/financial/mail/sync", post(sync))
        .route("/api/financial/gmail/connect", post(connect))
        .route("/oauth/callback", get(callback))
        .with_state(Web {
            app,
            origin,
            csrf: uuid::Uuid::new_v4().simple().to_string(),
        })
}

#[derive(Deserialize)]
struct MailQuery {
    #[serde(default)]
    offset: u32,
    label: Option<String>,
    bank: Option<String>,
    mail_type: Option<String>,
}

async fn history(State(web): State<Web>) -> Response {
    let result = super::history::load(&web.app.db)
        .await
        .map(|book| json!({"csrf":web.csrf,"book":book}));
    let mut response = respond(result);
    response.headers_mut().insert(
        "cache-control",
        axum::http::HeaderValue::from_static("no-store"),
    );
    response
}

async fn save_history(
    State(web): State<Web>,
    headers: HeaderMap,
    Json(book): Json<super::history::Book>,
) -> Response {
    if !valid_csrf(&web, &headers) {
        return error(StatusCode::FORBIDDEN, "Reload the page and try again");
    }
    respond(super::history::save(&web.app.db, book).await)
}

async fn due(State(web): State<Web>) -> Response {
    let today = chrono::Utc::now()
        .with_timezone(&chrono::FixedOffset::east_opt(7 * 3600).unwrap())
        .date_naive();
    let mut response = respond(super::extraction::upcoming(&web.app.db, today).await);
    response.headers_mut().insert(
        "cache-control",
        axum::http::HeaderValue::from_static("no-store"),
    );
    response
}

async fn mail(State(web): State<Web>, Query(query): Query<MailQuery>) -> Response {
    let result = async {
        let mut messages = inbox::list(
            &web.app,
            query.label.as_deref(),
            query.bank.as_deref(),
            query.mail_type.as_deref(),
            PAGE_SIZE + 1,
            i64::from(query.offset),
        )
        .await?;
        let more = messages.len() as i64 > PAGE_SIZE;
        messages.truncate(PAGE_SIZE as usize);
        let configured = config::catalog();
        let (catalog, config_error) = match configured {
            Ok(banks) => (
                banks
                    .into_iter()
                    .map(|bank| (bank.key, bank.name))
                    .collect::<std::collections::BTreeMap<_, _>>(),
                None,
            ),
            Err(error) => (Default::default(), Some(error.to_string())),
        };
        let (labels, label_error) = match config::gmail_labels() {
            Ok(labels) => (labels, None),
            Err(error) => (Vec::new(), Some(error.to_string())),
        };
        let has_token = web.app.gmail.has_token();
        let status = sqlite::setting(&web.app.db, GMAIL_STATUS_KEY)
            .await
            .context("Could not read Gmail status")?;
        let connection = match (has_token, status.as_deref()) {
            (true, Some("reconnect")) => "reconnect",
            (true, _) => "connected",
            _ => "disconnected",
        };
        Ok::<_, anyhow::Error>(json!({
            "messages": messages, "more": more, "page_size": PAGE_SIZE,
            "connection": connection, "labels": labels,
            "csrf": web.csrf, "banks": catalog, "config_error": config_error.or(label_error)
        }))
    }
    .await;
    respond(result)
}

async fn mail_detail(State(web): State<Web>, Path(id): Path<String>) -> Response {
    match inbox::detail(&web.app, &id).await {
        Ok(Some(mail)) => Json(mail).into_response(),
        Ok(None) => error(StatusCode::NOT_FOUND, "Mail not found"),
        Err(err) => error(StatusCode::INTERNAL_SERVER_ERROR, &err.to_string()),
    }
}

async fn tcbs_report(
    State(web): State<Web>,
    headers: HeaderMap,
    Path(id): Path<String>,
) -> Response {
    if !valid_csrf(&web, &headers) {
        return error(StatusCode::FORBIDDEN, "Reload the page and try again");
    }
    let mut response = respond(super::tcbs::report(&web.app, &id).await);
    response.headers_mut().insert(
        "cache-control",
        axum::http::HeaderValue::from_static("no-store"),
    );
    response
}

async fn sync(State(web): State<Web>, headers: HeaderMap) -> Response {
    if !valid_csrf(&web, &headers) {
        return error(StatusCode::FORBIDDEN, "Reload the page and try again");
    }
    respond(web.app.refresh_mail(None).await)
}

async fn connect(State(web): State<Web>, headers: HeaderMap) -> Response {
    if !valid_csrf(&web, &headers) {
        return error(StatusCode::FORBIDDEN, "Reload the page and try again");
    }
    let redirect = format!("{}/oauth/callback", web.origin);
    let result = async {
        let credentials = config::gmail_credentials()?;
        let url = web.app.gmail.start(&credentials, redirect).await?;
        Ok(json!({ "url": url.as_str() }))
    }
    .await;
    respond(result)
}

async fn callback(
    State(web): State<Web>,
    query: Result<Query<Callback>, axum::extract::rejection::QueryRejection>,
) -> Redirect {
    let result = async {
        let Query(callback) = query.context("Invalid Gmail OAuth callback")?;
        let _job = web
            .app
            .job
            .try_lock()
            .context("A financial job is already running")?;
        let credentials = config::gmail_credentials()?;
        let connection = web.app.gmail.finish(&credentials, callback).await?;
        let mut tx = web.app.db.begin().await?;
        if !inbox::register_mailbox(&mut tx, &connection.account).await? {
            return Ok::<_, anyhow::Error>("wrong-mailbox");
        }
        web.app.gmail.save_connection(connection)?;
        tx.commit().await?;
        sqlite::set(&web.app.db, GMAIL_STATUS_KEY, "connected").await?;
        Ok("connected")
    }
    .await;
    let status = result.unwrap_or("failed");
    Redirect::to(&format!("{ENTRY}?oauth={status}"))
}

fn valid_csrf(web: &Web, headers: &HeaderMap) -> bool {
    headers
        .get("x-csrf-token")
        .and_then(|value| value.to_str().ok())
        == Some(web.csrf.as_str())
}

fn respond<T: serde::Serialize>(result: anyhow::Result<T>) -> Response {
    match result {
        Ok(data) => Json(data).into_response(),
        Err(err) => error(StatusCode::BAD_REQUEST, &err.to_string()),
    }
}

fn error(status: StatusCode, message: &str) -> Response {
    (status, Json(json!({ "error": message }))).into_response()
}
