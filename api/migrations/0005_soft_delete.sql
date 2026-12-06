ALTER TABLE drinks ADD COLUMN deleted_at TEXT DEFAULT NULL;

CREATE INDEX idx_drinks_deleted_at ON drinks(deleted_at);
