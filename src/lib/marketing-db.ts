import { query } from "@/db";

let tablesEnsured = false;

export async function ensureMarketingSnapshotsTable() {
  if (tablesEnsured) return;
  await query(`
    CREATE TABLE IF NOT EXISTS marketing_snapshots (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      club_id INTEGER NOT NULL REFERENCES clubs(id) ON DELETE CASCADE,
      name VARCHAR(255) NOT NULL,
      period_start DATE,
      period_end DATE,
      file_names TEXT[],
      summary_metrics JSONB NOT NULL DEFAULT '{}'::jsonb,
      guests_data JSONB NOT NULL DEFAULT '[]'::jsonb,
      pc_data JSONB NOT NULL DEFAULT '[]'::jsonb,
      created_at TIMESTAMPTZ DEFAULT NOW()
    );
    CREATE INDEX IF NOT EXISTS idx_marketing_snapshots_club_id ON marketing_snapshots(club_id);
    CREATE INDEX IF NOT EXISTS idx_marketing_snapshots_created_at ON marketing_snapshots(created_at DESC);

    CREATE TABLE IF NOT EXISTS marketing_excluded_phones (
      club_id INTEGER NOT NULL REFERENCES clubs(id) ON DELETE CASCADE,
      phone VARCHAR(20) NOT NULL,
      comment VARCHAR(255) DEFAULT '',
      created_at TIMESTAMPTZ DEFAULT NOW(),
      PRIMARY KEY (club_id, phone)
    );

    CREATE TABLE IF NOT EXISTS marketing_campaigns (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      club_id INTEGER NOT NULL REFERENCES clubs(id) ON DELETE CASCADE,
      dashchat_campaign_id VARCHAR(128),
      name VARCHAR(255) NOT NULL,
      channel VARCHAR(32) NOT NULL DEFAULT 'messenger',
      segment_label VARCHAR(255) DEFAULT '',
      template TEXT DEFAULT '',
      target_phones JSONB NOT NULL DEFAULT '[]'::jsonb,
      baseline_map JSONB NOT NULL DEFAULT '{}'::jsonb,
      sent_count INTEGER NOT NULL DEFAULT 0,
      replied_count INTEGER NOT NULL DEFAULT 0,
      created_at TIMESTAMPTZ DEFAULT NOW()
    );
    CREATE INDEX IF NOT EXISTS idx_marketing_campaigns_club_id ON marketing_campaigns(club_id, created_at DESC);
  `);
  tablesEnsured = true;
}
