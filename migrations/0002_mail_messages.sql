CREATE TABLE mail_messages (
    id INTEGER PRIMARY KEY,
    source TEXT NOT NULL,
    mailbox TEXT NOT NULL,
    message_id TEXT NOT NULL,
    sender TEXT,
    subject TEXT,
    received_at INTEGER,
    synced_at INTEGER NOT NULL,
    body_text TEXT NOT NULL,
    html_text TEXT NOT NULL,
    content_revision INTEGER NOT NULL DEFAULT 1,
    attachments TEXT NOT NULL,
    UNIQUE (source, mailbox, message_id)
);

CREATE INDEX mail_messages_received
ON mail_messages (received_at DESC, message_id DESC, id DESC);
