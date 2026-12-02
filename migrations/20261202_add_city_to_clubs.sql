-- Add city column to clubs for statistics
ALTER TABLE clubs ADD COLUMN IF NOT EXISTS city VARCHAR(255);
