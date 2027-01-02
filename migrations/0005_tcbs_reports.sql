CREATE TABLE financial_tcbs_reports (
    mail_id INTEGER PRIMARY KEY REFERENCES financial_mail_links (mail_id) ON DELETE CASCADE,
    content_revision INTEGER NOT NULL,
    attachment_id TEXT NOT NULL,
    layout_text TEXT NOT NULL
);
