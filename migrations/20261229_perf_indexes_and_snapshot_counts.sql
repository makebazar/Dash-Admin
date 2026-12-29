-- Speed up Coolify slow queries:
-- 1) Cache guests_count / pc_count on marketing_snapshots to avoid decompressing multi-MB TOAST JSONB on list queries
ALTER TABLE marketing_snapshots ADD COLUMN IF NOT EXISTS guests_count INTEGER;
ALTER TABLE marketing_snapshots ADD COLUMN IF NOT EXISTS pc_count INTEGER;

UPDATE marketing_snapshots
SET guests_count = jsonb_array_length(COALESCE(guests_data, '[]'::jsonb)),
    pc_count = jsonb_array_length(COALESCE(pc_data, '[]'::jsonb))
WHERE guests_count IS NULL OR pc_count IS NULL;

CREATE INDEX IF NOT EXISTS idx_marketing_snapshots_club_created
  ON marketing_snapshots (club_id, created_at DESC);

-- 2) Speed up promo_history langame_balance_id dedup lookup (was 1.3s seq scan)
CREATE INDEX IF NOT EXISTS idx_promo_history_club_lg_balance
  ON promo_history (club_id, (result_data->>'langame_balance_id'))
  WHERE result_data->>'langame_balance_id' IS NOT NULL;

-- 3) Speed up equipment_maintenance_tasks status/due_date scans (was 2.0-2.6s)
CREATE INDEX IF NOT EXISTS idx_maint_tasks_club_status_due
  ON equipment_maintenance_tasks (club_id, status, due_date);

-- 4) Speed up warehouse sales_velocity calculation (was 1.5s)
CREATE INDEX IF NOT EXISTS idx_stock_movements_club_product_created
  ON warehouse_stock_movements (club_id, product_id, created_at);
