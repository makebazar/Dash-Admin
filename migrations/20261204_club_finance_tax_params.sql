-- Параметры налогового движка (тип лица, ставки, взносы, режим НДС). Идемпотентно.
ALTER TABLE club_finance_settings ADD COLUMN IF NOT EXISTS tax_params JSONB DEFAULT '{}'::jsonb;
