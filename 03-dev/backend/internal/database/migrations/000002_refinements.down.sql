DROP TABLE IF EXISTS password_reset_tokens;
DROP TABLE IF EXISTS lookbook_posts;
ALTER TABLE users DROP COLUMN IF EXISTS google_sub;
