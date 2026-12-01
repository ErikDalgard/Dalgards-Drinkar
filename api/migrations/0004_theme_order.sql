ALTER TABLE themes ADD COLUMN position INTEGER NOT NULL DEFAULT 0;

UPDATE themes
SET position = (
  SELECT COUNT(*)
  FROM themes AS other
  WHERE COALESCE((
    SELECT MAX(date) FROM drinks WHERE theme_id = other.id
  ), '') > COALESCE((
    SELECT MAX(date) FROM drinks WHERE theme_id = themes.id
  ), '')
  OR (
    COALESCE((
      SELECT MAX(date) FROM drinks WHERE theme_id = other.id
    ), '') = COALESCE((
      SELECT MAX(date) FROM drinks WHERE theme_id = themes.id
    ), '')
    AND other.id < themes.id
  )
);
