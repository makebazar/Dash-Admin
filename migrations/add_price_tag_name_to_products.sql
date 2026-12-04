-- Add optional short display name for price tags
ALTER TABLE warehouse_products
ADD COLUMN IF NOT EXISTS price_tag_name TEXT;
