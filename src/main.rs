mod financial;
mod infra;
mod shell;

use anyhow::{anyhow, Context, Result};
use clap::{Parser, Subcommand};
use financial::Financial;
use infra::sqlite;
use std::{
    net::SocketAddr,
    path::{Path, PathBuf},
    time::Duration,
};

#[derive(Parser)]
#[command(arg_required_else_help = true)]
struct Args {
    #[arg(long, default_value = "data")]
    data_dir: PathBuf,
    /// Erase and recreate the Personal Hub SQLite database in the selected data directory.
    #[arg(long)]
    fresh: bool,
    #[command(subcommand)]
    command: Option<Command>,
}

#[derive(Subcommand)]
enum Command {
    Serve {
        #[arg(long, default_value = "127.0.0.1:3030")]
        listen: SocketAddr,
        /// Interval between automatic Gmail syncs while serving. Zero disables background jobs.
        #[arg(long, default_value_t = 900)]
        mail_sync_seconds: u64,
    },
    ExtractMail,
    SyncGmail {
        #[arg(long)]
        message: Option<String>,
    },
}

fn main() {
    let args = Args::parse();
    let config = match dotenvy::from_path(".env") {
        Ok(()) => Ok(()),
        Err(error) if error.not_found() => Ok(()),
        Err(_) => Err(anyhow!(
            "Could not read .env. Check its syntax and read permissions."
        )),
    };
    if let Err(error) = config.and_then(|()| run(args)) {
        eprintln!("Error: {error}");
        std::process::exit(1);
    }
}

async fn prepare_data(dir: &Path, fresh: bool) -> Result<()> {
    if fresh {
        sqlite::reset(dir)
            .await
            .context("Could not reset Personal Hub SQLite data")?;
        println!("Personal Hub SQLite data reset.");
    }
    Ok(())
}

#[tokio::main]
async fn run(args: Args) -> Result<()> {
    match args.command {
        Some(Command::Serve {
            listen,
            mail_sync_seconds,
        }) => {
            let shell = shell::Shell::bind(listen).await?;
            prepare_data(&args.data_dir, args.fresh).await?;
            let pool = sqlite::open(&args.data_dir).await?;
            let financial = Financial::new(args.data_dir, pool)?;
            let api = financial.clone().router(shell.origin().to_owned());
            let server = shell.serve(financial::ENTRY, api);
            if mail_sync_seconds == 0 {
                server.await
            } else {
                tokio::select! {
                    result = server => result,
                    _ = financial.run_mail_jobs(Duration::from_secs(mail_sync_seconds)) => Ok(()),
                }
            }
        }
        Some(Command::SyncGmail { message }) => {
            prepare_data(&args.data_dir, args.fresh).await?;
            let pool = sqlite::open(&args.data_dir).await?;
            Financial::new(args.data_dir, pool)?
                .sync_gmail(message.as_deref())
                .await
        }
        Some(Command::ExtractMail) => {
            prepare_data(&args.data_dir, args.fresh).await?;
            let pool = sqlite::open(&args.data_dir).await?;
            Financial::new(args.data_dir, pool)?.extract_mail().await
        }
        None => prepare_data(&args.data_dir, args.fresh).await,
    }
}
