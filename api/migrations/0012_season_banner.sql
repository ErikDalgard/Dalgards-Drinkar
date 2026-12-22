CREATE TABLE season_banner (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  text TEXT NOT NULL DEFAULT '',
  expires_at TEXT,
  updated_at TEXT DEFAULT CURRENT_TIMESTAMP
);
