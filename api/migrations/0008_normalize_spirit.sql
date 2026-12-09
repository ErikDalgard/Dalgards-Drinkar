PRAGMA defer_foreign_keys = ON;

-- 1. Move old table out of the way first
ALTER TABLE spirits RENAME TO spirits_old;

-- 2. Create new normalized tables
CREATE TABLE spirits (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL UNIQUE,
  position INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE spirit_synonyms (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  spirit_id INTEGER NOT NULL,
  name TEXT NOT NULL,
  FOREIGN KEY (spirit_id) REFERENCES spirits(id) ON DELETE CASCADE,
  UNIQUE(spirit_id, name)
);

CREATE INDEX idx_spirit_synonyms_spirit_id ON spirit_synonyms(spirit_id);

-- 3. Copy spirits (preserving rowid as id and existing position)
INSERT INTO spirits (id, name, position)
SELECT rowid, name, position
FROM spirits_old
ORDER BY position ASC;

-- 4. Explode JSON synonyms into spirit_synonyms
INSERT INTO spirit_synonyms (spirit_id, name)
SELECT s.id, TRIM(j.value)
FROM spirits_old AS s_old
JOIN spirits AS s ON s.name = s_old.name
JOIN json_each(s_old.synonyms) AS j
WHERE TRIM(j.value) != '';

-- 5. Clean up old table
DROP TABLE spirits_old;