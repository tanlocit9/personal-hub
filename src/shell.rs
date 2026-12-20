use anyhow::{ensure, Context, Result};
use axum::{
    extract::{Path, State},
    http::{header, Request, StatusCode},
    middleware::{self, Next},
    response::{IntoResponse, Redirect, Response},
    routing::get,
    Router,
};
use std::{net::SocketAddr, path::PathBuf};

pub struct Shell {
    listener: tokio::net::TcpListener,
    state: Web,
}

#[derive(Clone)]
struct Web {
    authority: String,
    origin: String,
    frontend: PathBuf,
}

impl Shell {
    pub async fn bind(listen: SocketAddr) -> Result<Self> {
        ensure!(
            listen.ip().is_loopback() && listen.port() != 0,
            "Use a loopback address with a fixed port"
        );
        let listener = tokio::net::TcpListener::bind(listen)
            .await
            .context("Could not bind the web interface to the requested address")?;
        let authority = listen.to_string();
        Ok(Self {
            listener,
            state: Web {
                origin: format!("http://{authority}"),
                authority,
                frontend: std::env::var_os("HUB_FRONTEND_DIR")
                    .map(PathBuf::from)
                    .unwrap_or_else(|| PathBuf::from("frontend/dist")),
            },
        })
    }

    pub fn origin(&self) -> &str {
        &self.state.origin
    }

    pub async fn serve(self, entry: &'static str, api: Router) -> Result<()> {
        println!("{}{entry}", self.origin());
        let app = Router::new()
            .route("/", get(move || async move { Redirect::temporary(entry) }))
            .route(entry, get(index))
            .route("/assets/{name}", get(asset))
            .with_state(self.state.clone())
            .merge(api)
            .layer(middleware::from_fn_with_state(self.state, local_only));
        axum::serve(self.listener, app)
            .await
            .context("The web interface stopped because of an error")
    }
}

async fn index(State(web): State<Web>) -> Response {
    match std::fs::read(web.frontend.join("index.html")) {
        Ok(bytes) => ([(header::CONTENT_TYPE, "text/html; charset=utf-8")], bytes).into_response(),
        Err(_) => (
            StatusCode::SERVICE_UNAVAILABLE,
            "Build the React frontend with npm ci and npm run build in frontend/.",
        )
            .into_response(),
    }
}

async fn asset(State(web): State<Web>, Path(name): Path<String>) -> Response {
    let content_type = match name.as_str() {
        "app.js" => "text/javascript; charset=utf-8",
        "app.css" => "text/css; charset=utf-8",
        _ => return StatusCode::NOT_FOUND.into_response(),
    };
    match std::fs::read(web.frontend.join("assets").join(name)) {
        Ok(bytes) => ([(header::CONTENT_TYPE, content_type)], bytes).into_response(),
        Err(_) => StatusCode::NOT_FOUND.into_response(),
    }
}

async fn local_only(
    State(web): State<Web>,
    request: Request<axum::body::Body>,
    next: Next,
) -> Response {
    let headers = request.headers();
    let host = headers
        .get(header::HOST)
        .and_then(|value| value.to_str().ok());
    let origin = headers.get(header::ORIGIN);
    if host != Some(&web.authority)
        || origin.is_some_and(|value| value.to_str().ok() != Some(&web.origin))
    {
        return StatusCode::FORBIDDEN.into_response();
    }
    let mut response = next.run(request).await;
    response
        .headers_mut()
        .insert(header::CACHE_CONTROL, "no-store".parse().unwrap());
    response
        .headers_mut()
        .insert(header::REFERRER_POLICY, "no-referrer".parse().unwrap());
    response.headers_mut().insert(
        header::CONTENT_SECURITY_POLICY,
        "default-src 'none'; script-src 'self'; style-src 'self'; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'"
            .parse().unwrap(),
    );
    response
}
