import { query } from "@/db";

let mapTableEnsured = false;

export async function ensureClubFloorMapsTable() {
  if (mapTableEnsured) return;
  await query(`
    CREATE TABLE IF NOT EXISTS club_floor_maps (
      club_id INTEGER PRIMARY KEY REFERENCES clubs(id) ON DELETE CASCADE,
      layout JSONB NOT NULL DEFAULT '{}'::jsonb,
      analytics_cache JSONB NOT NULL DEFAULT '{}'::jsonb,
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
  `);
  mapTableEnsured = true;
}
