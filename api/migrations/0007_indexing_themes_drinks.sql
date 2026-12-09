CREATE INDEX IF NOT EXISTS idx_drinks_theme_deleted ON drinks(theme_id, deleted_at);
CREATE INDEX IF NOT EXISTS idx_drinks_deleted_date ON drinks(deleted_at, date DESC);