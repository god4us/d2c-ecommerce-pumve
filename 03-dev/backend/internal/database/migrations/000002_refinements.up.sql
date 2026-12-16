-- 1. lookbook_posts (Blog / Jurnal Editorial PUMVE)
CREATE TABLE IF NOT EXISTS lookbook_posts (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    title VARCHAR(200) NOT NULL,
    slug VARCHAR(220) NOT NULL UNIQUE,
    tag VARCHAR(60) NOT NULL DEFAULT 'EDITORIAL',
    cover_image_url TEXT NOT NULL,
    excerpt TEXT NOT NULL,
    content TEXT NOT NULL,
    is_published BOOLEAN NOT NULL DEFAULT TRUE,
    published_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_lookbook_posts_published ON lookbook_posts(is_published, published_at DESC);

-- 2. password_reset_tokens
CREATE TABLE IF NOT EXISTS password_reset_tokens (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    token_hash VARCHAR(128) NOT NULL UNIQUE,
    expires_at TIMESTAMPTZ NOT NULL,
    used_at TIMESTAMPTZ NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_password_reset_tokens_user_expires ON password_reset_tokens(user_id, expires_at);

-- 3. Relaksasi products.cutting_type, ukuran SKU bebas & Google OAuth pada users
ALTER TABLE products DROP CONSTRAINT IF EXISTS products_cutting_type_check;
ALTER TABLE products ALTER COLUMN cutting_type DROP NOT NULL;
ALTER TABLE products ALTER COLUMN cutting_type SET DEFAULT NULL;

ALTER TABLE product_variants DROP CONSTRAINT IF EXISTS product_variants_size_check;
ALTER TABLE product_variants ALTER COLUMN size TYPE VARCHAR(32);

ALTER TABLE users ADD COLUMN IF NOT EXISTS google_sub VARCHAR(255) UNIQUE;
