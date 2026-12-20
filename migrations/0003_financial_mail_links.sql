CREATE TABLE financial_mail_links (
    mail_id INTEGER PRIMARY KEY REFERENCES mail_messages (id) ON DELETE CASCADE,
    bank_key TEXT
);

CREATE TABLE financial_mail_labels (
    mail_id INTEGER NOT NULL REFERENCES financial_mail_links (mail_id) ON DELETE CASCADE,
    label_key TEXT NOT NULL,
    name TEXT NOT NULL,
    mail_type TEXT NOT NULL,
    PRIMARY KEY (mail_id, label_key)
);

CREATE INDEX financial_mail_labels_by_key ON financial_mail_labels (label_key, mail_id);
