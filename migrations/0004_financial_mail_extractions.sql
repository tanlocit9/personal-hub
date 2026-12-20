CREATE TABLE financial_mail_extractions (
    mail_id INTEGER PRIMARY KEY REFERENCES financial_mail_links (mail_id) ON DELETE CASCADE,
    content_revision INTEGER NOT NULL,
    parser_version INTEGER NOT NULL,
    bank_key TEXT,
    status TEXT NOT NULL CHECK (status IN ('extracted', 'needs_review', 'unsupported')),
    fields TEXT,
    reason TEXT,
    CHECK ((status = 'extracted' AND fields IS NOT NULL AND reason IS NULL)
        OR (status <> 'extracted' AND fields IS NULL AND reason IS NOT NULL))
);
