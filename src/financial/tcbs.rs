use super::{config, Financial};
use crate::infra::gmail::Attachment;
use anyhow::{ensure, Context, Result};
use base64::{
    engine::general_purpose::{URL_SAFE, URL_SAFE_NO_PAD},
    Engine,
};
use std::{
    fs,
    process::{Command, Stdio},
    time::{Duration, Instant},
};

pub(super) const QUERY: &str =
    r#"from:noreply@tcbs.com.vn subject:"Thông báo kết quả giao dịch ngày" has:attachment"#;

pub(super) fn is_daily(sender: Option<&str>, subject: Option<&str>) -> bool {
    let Ok(addresses) = mailparse::addrparse(sender.unwrap_or_default()) else {
        return false;
    };
    matches!(addresses.as_slice(), [mailparse::MailAddr::Single(address)] if address.addr.eq_ignore_ascii_case("noreply@tcbs.com.vn"))
        && subject
            .unwrap_or_default()
            .contains("Thông báo kết quả giao dịch ngày ")
}

// Bind the attachment to a previously synced message and the active mailbox.
// Neither an arbitrary attachment ID nor a filesystem path comes from the browser.
pub(super) async fn report(app: &Financial, id: &str) -> Result<String> {
    let _lock = app.job.try_lock().context("Đang đồng bộ. Thử lại sau.")?;
    let (mail_id,revision,account, sender, subject, raw): (i64,i64,String, Option<String>, Option<String>, String) =
        sqlx::query_as(
            "SELECT m.id,m.content_revision,m.mailbox,m.sender,m.subject,m.attachments FROM mail_messages m
        JOIN financial_mail_labels l ON l.mail_id=m.id WHERE m.source='gmail'
        AND m.message_id=? AND l.mail_type='tcbs_daily'",
        )
        .bind(id)
        .fetch_optional(&app.db)
        .await?
        .context("Không tìm thấy thư TCBS Daily")?;
    ensure!(
        is_daily(sender.as_deref(), subject.as_deref()),
        "Sai nguồn thư TCBS"
    );
    let files: Vec<Attachment> = serde_json::from_str(&raw)?;
    let pdf: Vec<_> = files
        .iter()
        .filter(|a| a.mime_type.eq_ignore_ascii_case("application/pdf"))
        .collect();
    ensure!(pdf.len() == 1, "Cần kiểm tra thư có số tệp PDF khác một");
    let file = pdf[0]
        .attachment_id
        .as_deref()
        .context("Không có mã tệp PDF")?;
    let cached:Option<String>=sqlx::query_scalar(
        "SELECT layout_text FROM financial_tcbs_reports WHERE mail_id=? AND content_revision=? AND attachment_id=?"
    ).bind(mail_id).bind(revision).bind(file).fetch_optional(&app.db).await?;
    if let Some(text) = cached {
        return Ok(text);
    }
    let credentials = config::gmail_credentials()?;
    let mailbox = app.gmail.mailbox(&credentials).await?;
    ensure!(
        mailbox.profile().await?.eq_ignore_ascii_case(&account),
        "Sai tài khoản Gmail"
    );
    let encoded = mailbox.attachment_data(id, file).await?;
    ensure!(encoded.len() <= 8 * 1024 * 1024, "Tệp TCBS quá lớn");
    let pdf = URL_SAFE_NO_PAD
        .decode(&encoded)
        .or_else(|_| URL_SAFE.decode(&encoded))?;
    ensure!(pdf.starts_with(b"%PDF-"), "Sai định dạng PDF");
    let text = tokio::task::spawn_blocking(move || extract(&pdf)).await??;
    ensure!(!text.trim().is_empty(), "PDF không có lớp văn bản");
    sqlx::query("INSERT INTO financial_tcbs_reports (mail_id, content_revision, attachment_id, layout_text)
        VALUES (?,?,?,?) ON CONFLICT(mail_id) DO UPDATE SET content_revision=excluded.content_revision,
        attachment_id=excluded.attachment_id,layout_text=excluded.layout_text")
        .bind(mail_id).bind(revision).bind(file).bind(&text).execute(&app.db).await?;
    Ok(text)
}

fn extract(bytes: &[u8]) -> Result<String> {
    let dir = tempfile::tempdir()?;
    let input = dir.path().join("daily.pdf");
    let output = dir.path().join("daily.txt");
    fs::write(&input, bytes)?;
    let mut child = Command::new("pdftotext")
        .args(["-layout", "-enc", "UTF-8"])
        .arg(&input)
        .arg(&output)
        .stdin(Stdio::null())
        .stdout(Stdio::null())
        .stderr(Stdio::null())
        .spawn()
        .context("Cài Poppler và thêm pdftotext vào PATH để đọc báo cáo")?;
    let started = Instant::now();
    loop {
        if let Some(status) = child.try_wait()? {
            ensure!(
                status.success(),
                "Không đọc được PDF. Kiểm tra mật khẩu hoặc định dạng."
            );
            break;
        }
        if started.elapsed() > Duration::from_secs(12) {
            let _ = child.kill();
            let _ = child.wait();
            anyhow::bail!("Quá thời gian đọc PDF");
        }
        std::thread::sleep(Duration::from_millis(25));
    }
    ensure!(
        fs::metadata(&output)?.len() <= 1024 * 1024,
        "Nội dung báo cáo quá dài"
    );
    Ok(fs::read_to_string(output)?)
}

#[cfg(test)]
mod tests {
    use super::*;
    #[tokio::test]
    async fn cached_reports_are_scoped_to_labeled_messages() -> Result<()> {
        let dir = tempfile::tempdir()?;
        let db = crate::infra::sqlite::open(dir.path()).await?;
        let app = Financial::new(dir.path().into(), db.clone())?;
        sqlx::raw_sql(r#"INSERT INTO mail_messages VALUES(1,'gmail','demo','sample','noreply@tcbs.com.vn','Thông báo kết quả giao dịch ngày 01/01/2026',1,1,'','',1,
        '[{"filename":"demo.pdf","mime_type":"application/pdf","part_id":"1","attachment_id":"test"}]');
        INSERT INTO financial_mail_links VALUES(1,NULL);
        INSERT INTO financial_mail_labels VALUES(1,'tcbs_daily','Daily','tcbs_daily');
        INSERT INTO financial_tcbs_reports VALUES(1,1,'test','demo report');"#).execute(&db).await?;
        assert_eq!(report(&app, "sample").await?, "demo report");
        sqlx::query("DELETE FROM financial_mail_labels")
            .execute(&db)
            .await?;
        assert!(report(&app, "sample").await.is_err());
        db.close().await;
        Ok(())
    }

    #[test]
    fn restrict_sender_and_subject() {
        let title = Some("TCBS - Thông báo kết quả giao dịch ngày 01/01/2026");
        assert!(is_daily(
            Some("Techcom Securities <noreply@tcbs.com.vn>"),
            title
        ));
        assert!(!is_daily(Some("noreply@tcbs.com.vn.example.org"), title));
        assert!(!is_daily(
            Some("noreply@tcbs.com.vn"),
            Some("Tin thị trường")
        ));
    }
}
