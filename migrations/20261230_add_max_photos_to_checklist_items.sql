-- Add optional upper bound for required photos on checklist items
ALTER TABLE evaluation_template_items
ADD COLUMN IF NOT EXISTS max_photos INTEGER;
