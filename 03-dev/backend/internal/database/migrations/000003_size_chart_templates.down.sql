DROP INDEX IF EXISTS idx_products_size_chart_template;
ALTER TABLE products DROP COLUMN IF EXISTS size_chart_template_id;
DROP TABLE IF EXISTS size_chart_templates;
