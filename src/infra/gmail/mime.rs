use super::api::Mailbox;
use anyhow::{ensure, Context, Result};
use base64::{
    engine::general_purpose::{URL_SAFE, URL_SAFE_NO_PAD},
    Engine,
};
use serde::{Deserialize, Serialize};

const MAX_BODY_BYTES: usize = 5 * 1024 * 1024;

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Message {
    pub(super) id: String,
    pub(super) internal_date: Option<String>,
    #[serde(default)]
    pub(super) label_ids: Vec<String>,
    #[serde(default)]
    payload: Part,
}
impl Message {
    pub fn has_label(&self, id: &str) -> bool {
        self.label_ids.iter().any(|label| label == id)
    }

    pub fn sender(&self) -> Option<&str> {
        header(&self.payload, "From")
    }

    pub fn subject(&self) -> Option<&str> {
        header(&self.payload, "Subject")
    }

    pub fn received_at(&self) -> Option<i64> {
        self.internal_date.as_deref()?.parse().ok()
    }

    pub fn attachments(&self) -> Vec<Attachment> {
        attachments(&self.payload)
    }
}

#[derive(Default, Deserialize)]
#[serde(rename_all = "camelCase")]
struct Part {
    #[serde(default)]
    filename: String,
    #[serde(default)]
    mime_type: String,
    #[serde(default)]
    pub(super) part_id: String,
    #[serde(default)]
    headers: Vec<Header>,
    #[serde(default)]
    pub(super) parts: Vec<Part>,
    #[serde(default)]
    pub(super) body: Body,
}
#[derive(Deserialize)]
struct Header {
    name: String,
    value: String,
}
#[derive(Default, Deserialize)]
#[serde(rename_all = "camelCase")]
struct Body {
    pub(super) attachment_id: Option<String>,
    pub(super) data: Option<String>,
}

#[derive(Serialize, Deserialize)]
pub struct Attachment {
    pub filename: String,
    pub mime_type: String,
    pub part_id: String,
    pub attachment_id: Option<String>,
}

fn attachments(root: &Part) -> Vec<Attachment> {
    let mut parts = vec![root];
    let mut attachments = Vec::new();
    while let Some(part) = parts.pop() {
        if is_attachment(part) {
            attachments.push(Attachment {
                filename: part.filename.clone(),
                mime_type: part.mime_type.clone(),
                part_id: part.part_id.clone(),
                attachment_id: part.body.attachment_id.clone(),
            });
        }
        parts.extend(part.parts.iter().rev());
    }
    attachments
}

fn is_attachment(part: &Part) -> bool {
    !part.filename.is_empty()
        || part.mime_type.eq_ignore_ascii_case("application/pdf")
        || header(part, "Content-Disposition").is_some_and(|value| {
            mailparse::parse_content_disposition(value).disposition
                == mailparse::DispositionType::Attachment
        })
}

pub struct MailBody {
    pub text: String,
    pub html_text: String,
}

pub(super) async fn read_text(mailbox: &Mailbox<'_>, message: &Message) -> Result<MailBody> {
    let mut parts = vec![&message.payload];
    let mut plain = Vec::new();
    let mut html = Vec::new();
    while let Some(part) = parts.pop() {
        if is_attachment(part) {
            continue;
        }
        if part.mime_type.eq_ignore_ascii_case("text/plain") {
            plain.push(part);
        } else if part.mime_type.eq_ignore_ascii_case("text/html") {
            html.push(part);
        }
        parts.extend(part.parts.iter().rev());
    }
    let mut text = String::new();
    for part in plain {
        append_text(&mut text, &body_text(mailbox, &message.id, part).await?)?;
    }
    let mut html_text = String::new();
    for part in html {
        let body = body_text(mailbox, &message.id, part).await?;
        let converted = html2text::config::plain()
            .raw_mode(true)
            .link_footnotes(false)
            .string_from_read(body.as_bytes(), 160)
            .context("Could not convert the email HTML to text")?;
        append_text(&mut html_text, &converted)?;
    }
    Ok(MailBody { text, html_text })
}

fn append_text(output: &mut String, part: &str) -> Result<()> {
    ensure!(
        output.len() + part.len() < MAX_BODY_BYTES,
        "The email exceeds the text size limit"
    );
    output.push_str(part);
    output.push('\n');
    Ok(())
}

fn header<'a>(part: &'a Part, name: &str) -> Option<&'a str> {
    part.headers
        .iter()
        .find(|header| header.name.eq_ignore_ascii_case(name))
        .map(|header| header.value.as_str())
}

async fn body_text(mailbox: &Mailbox<'_>, message_id: &str, part: &Part) -> Result<String> {
    let fetched;
    let data = if let Some(data) = part.body.data.as_deref().filter(|data| !data.is_empty()) {
        data
    } else if let Some(id) = &part.body.attachment_id {
        fetched = mailbox.attachment_data(message_id, id).await?;
        &fetched
    } else {
        return Ok(String::new());
    };
    ensure!(
        data.len() <= (MAX_BODY_BYTES + 2) / 3 * 4,
        "The email body exceeds the size limit"
    );
    let bytes = URL_SAFE_NO_PAD
        .decode(data)
        .or_else(|_| URL_SAFE.decode(data))
        .context("The email body contains invalid base64")?;
    ensure!(
        bytes.len() <= MAX_BODY_BYTES,
        "The email body exceeds the size limit"
    );
    let content_type = header(part, "Content-Type").map(mailparse::parse_content_type);
    let charset = content_type
        .as_ref()
        .and_then(|value| value.params.get("charset"))
        .map_or("utf-8", String::as_str);
    let encoding = encoding_rs::Encoding::for_label(charset.as_bytes())
        .context("The email body uses an unsupported character encoding")?;
    let (text, _, errors) = encoding.decode(&bytes);
    ensure!(!errors, "Could not decode the email body");
    Ok(text.into_owned())
}
