CREATE TABLE IF NOT EXISTS size_chart_templates (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name VARCHAR(120) NOT NULL UNIQUE,
    notes TEXT NOT NULL DEFAULT '',
    columns_json JSONB NOT NULL,
    rows_json JSONB NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE products ADD COLUMN IF NOT EXISTS size_chart_template_id UUID NULL REFERENCES size_chart_templates(id) ON DELETE SET NULL;
CREATE INDEX IF NOT EXISTS idx_products_size_chart_template ON products(size_chart_template_id);
