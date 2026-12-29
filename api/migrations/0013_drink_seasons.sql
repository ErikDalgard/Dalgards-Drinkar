CREATE TABLE seasons (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL UNIQUE,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

INSERT INTO seasons (id, name, created_at)
SELECT id, name, created_at FROM categories;

CREATE TABLE drink_seasons (
  drink_id INTEGER NOT NULL REFERENCES drinks(id) ON DELETE CASCADE,
  season_id INTEGER NOT NULL REFERENCES seasons(id) ON DELETE CASCADE,
  PRIMARY KEY (drink_id, season_id)
);
CREATE INDEX idx_drink_seasons_season_id ON drink_seasons(season_id);

INSERT OR IGNORE INTO drink_seasons (drink_id, season_id)
SELECT id, category_id FROM drinks WHERE category_id IS NOT NULL;
