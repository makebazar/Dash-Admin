import { query } from "@/db";

let tablesEnsured = false;

export interface ShiftFillTemplate {
  id: string;
  title: string;
  text: string;
}

export type ShiftFillChannel = "TELEGRAM" | "WHATSAPP" | "MAX";

export interface ShiftFillSettings {
  enabled: boolean;
  guestCooldownDays: number;
  dailyLimitPerEmployee: number;
  maxBatchSize: number;
  hidePhonesFromEmployees: boolean;
  allowCustomText: boolean;
  useAiRewrite: boolean;
  aiRewritePrompt: string;
  onlyVerifiedMessengers: boolean;
  channelPriority: ShiftFillChannel[];
  templates: ShiftFillTemplate[];
}

export const DEFAULT_SHIFT_FILL_TEMPLATES: ShiftFillTemplate[] = [
  {
    id: "fav_seat",
    title: "Приглашение на любимый ПК",
    text: "Привет, {Имя}! Давно тебя не видели — придержать для тебя {Любимый_ПК} в зоне {Любимая_Зона} на сегодня?",
  },
  {
    id: "zone_invite",
    title: "Приглашение в любимую зону",
    text: "Привет, {Имя}! Давно тебя не видели — сейчас в {Любимая_Зона} есть свободные места. Заскочишь сегодня поиграть? Могу сразу забронировать!",
  },
  {
    id: "balance_reminder",
    title: "Напоминание про баланс",
    text: "Привет, {Имя}! У тебя на аккаунте в клубе лежит {Категория_Баланса}. Сегодня в {Любимая_Зона} свободно — придержать тебе {Любимый_ПК}?",
  },
  {
    id: "night_pack",
    title: "Ночной пакет",
    text: "Привет, {Имя}! Собираемся на ночную катку — в {Любимая_Зона} ещё есть свободные места, включая {Любимый_ПК}. Забронировать на ночь?",
  },
];

export const DEFAULT_SHIFT_FILL_SETTINGS: ShiftFillSettings = {
  enabled: true,
  guestCooldownDays: 7,
  dailyLimitPerEmployee: 20,
  maxBatchSize: 10,
  hidePhonesFromEmployees: true,
  allowCustomText: false,
  useAiRewrite: true,
  aiRewritePrompt:
    "Перефразируй приглашение в компьютерный клуб естественно и дружелюбно от лица администратора на смене. Обязательно сохрани имя гостя, название зоны, номер ПК, цифры баланса и предложение забронировать. Без лишней воды, 1–2 предложения.",
  onlyVerifiedMessengers: false,
  channelPriority: ["TELEGRAM", "WHATSAPP", "MAX"],
  templates: DEFAULT_SHIFT_FILL_TEMPLATES,
};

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
    CREATE INDEX IF NOT EXISTS idx_marketing_snapshots_club_created ON marketing_snapshots(club_id, created_at DESC);
    ALTER TABLE marketing_snapshots ADD COLUMN IF NOT EXISTS guests_count INTEGER;
    ALTER TABLE marketing_snapshots ADD COLUMN IF NOT EXISTS pc_count INTEGER;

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
    ALTER TABLE marketing_campaigns
      ADD COLUMN IF NOT EXISTS status VARCHAR(32) NOT NULL DEFAULT 'RUNNING';
    ALTER TABLE marketing_campaigns
      ADD COLUMN IF NOT EXISTS config JSONB NOT NULL DEFAULT '{}'::jsonb;

    CREATE TABLE IF NOT EXISTS marketing_shift_fill_settings (
      club_id INTEGER PRIMARY KEY REFERENCES clubs(id) ON DELETE CASCADE,
      enabled BOOLEAN NOT NULL DEFAULT TRUE,
      guest_cooldown_days INTEGER NOT NULL DEFAULT 7,
      daily_limit_per_employee INTEGER NOT NULL DEFAULT 20,
      max_batch_size INTEGER NOT NULL DEFAULT 10,
      hide_phones_from_employees BOOLEAN NOT NULL DEFAULT TRUE,
      allow_custom_text BOOLEAN NOT NULL DEFAULT FALSE,
      use_ai_rewrite BOOLEAN NOT NULL DEFAULT TRUE,
      ai_rewrite_prompt TEXT NOT NULL DEFAULT '',
      only_verified_messengers BOOLEAN NOT NULL DEFAULT FALSE,
      channel_priority JSONB NOT NULL DEFAULT '["TELEGRAM","WHATSAPP","MAX"]'::jsonb,
      templates JSONB NOT NULL DEFAULT '[]'::jsonb,
      updated_at TIMESTAMPTZ DEFAULT NOW()
    );
    ALTER TABLE marketing_shift_fill_settings
      ADD COLUMN IF NOT EXISTS channel_priority JSONB NOT NULL DEFAULT '["TELEGRAM","WHATSAPP","MAX"]'::jsonb;

    CREATE TABLE IF NOT EXISTS marketing_shift_invites (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      club_id INTEGER NOT NULL REFERENCES clubs(id) ON DELETE CASCADE,
      employee_user_id VARCHAR(128) NOT NULL,
      employee_name VARCHAR(255) DEFAULT '',
      phone VARCHAR(20) NOT NULL,
      guest_name VARCHAR(255) DEFAULT '',
      zone VARCHAR(128) DEFAULT '',
      seat VARCHAR(64) DEFAULT '',
      template_title VARCHAR(255) DEFAULT '',
      message_text TEXT DEFAULT '',
      channel VARCHAR(32) DEFAULT 'messenger',
      created_at TIMESTAMPTZ DEFAULT NOW()
    );
    CREATE INDEX IF NOT EXISTS idx_marketing_shift_invites_cooldown ON marketing_shift_invites(club_id, phone, created_at DESC);
    CREATE INDEX IF NOT EXISTS idx_marketing_shift_invites_emp_day ON marketing_shift_invites(club_id, employee_user_id, created_at DESC);

    CREATE TABLE IF NOT EXISTS marketing_langame_settings (
      club_id INTEGER PRIMARY KEY REFERENCES clubs(id) ON DELETE CASCADE,
      enabled BOOLEAN NOT NULL DEFAULT FALSE,
      mcp_url TEXT NOT NULL DEFAULT '',
      bearer_token TEXT NOT NULL DEFAULT '',
      langame_club_id INTEGER NOT NULL DEFAULT 1,
      lookback_days INTEGER NOT NULL DEFAULT 90,
      sync_interval_hours INTEGER NOT NULL DEFAULT 12,
      sync_guests BOOLEAN NOT NULL DEFAULT TRUE,
      sync_ai_knowledge BOOLEAN NOT NULL DEFAULT TRUE,
      sync_blacklist BOOLEAN NOT NULL DEFAULT TRUE,
      sync_bookings BOOLEAN NOT NULL DEFAULT TRUE,
      last_sync_at TIMESTAMPTZ,
      last_sync_status VARCHAR(32),
      last_sync_summary JSONB NOT NULL DEFAULT '{}'::jsonb,
      last_sync_error TEXT,
      updated_at TIMESTAMPTZ DEFAULT NOW()
    );
    ALTER TABLE marketing_langame_settings
      ADD COLUMN IF NOT EXISTS promo_enabled BOOLEAN NOT NULL DEFAULT FALSE;
    ALTER TABLE marketing_langame_settings
      ADD COLUMN IF NOT EXISTS price_calc_enabled BOOLEAN NOT NULL DEFAULT TRUE;
    ALTER TABLE marketing_langame_settings
      ADD COLUMN IF NOT EXISTS price_matrix_cache JSONB NOT NULL DEFAULT '{}'::jsonb;
    ALTER TABLE marketing_langame_settings
      ADD COLUMN IF NOT EXISTS price_matrix_updated_at TIMESTAMPTZ;
    ALTER TABLE marketing_langame_settings
      ADD COLUMN IF NOT EXISTS last_promo_sync_at TIMESTAMPTZ;

    CREATE TABLE IF NOT EXISTS marketing_templates (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      club_id INTEGER NOT NULL REFERENCES clubs(id) ON DELETE CASCADE,
      title VARCHAR(160) NOT NULL,
      goal VARCHAR(120) DEFAULT '',
      body TEXT NOT NULL,
      promo_code VARCHAR(64) DEFAULT '',
      created_at TIMESTAMPTZ DEFAULT NOW()
    );
    CREATE INDEX IF NOT EXISTS idx_marketing_templates_club_id ON marketing_templates(club_id, created_at DESC);

    CREATE TABLE IF NOT EXISTS marketing_segment_presets (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      club_id INTEGER NOT NULL REFERENCES clubs(id) ON DELETE CASCADE,
      name VARCHAR(120) NOT NULL,
      description VARCHAR(240) DEFAULT '',
      rules JSONB NOT NULL DEFAULT '{}'::jsonb,
      default_template TEXT DEFAULT '',
      default_promo_code VARCHAR(64) DEFAULT '',
      created_at TIMESTAMPTZ DEFAULT NOW(),
      updated_at TIMESTAMPTZ DEFAULT NOW()
    );
    CREATE INDEX IF NOT EXISTS idx_marketing_segment_presets_club_id ON marketing_segment_presets(club_id, created_at ASC);
  `);
  tablesEnsured = true;
}

export interface LangameMarketingSettings {
  clubId: number;
  enabled: boolean;
  mcpUrl: string;
  bearerToken: string;
  langameClubId: number;
  lookbackDays: number;
  syncIntervalHours: number;
  syncGuests: boolean;
  syncAiKnowledge: boolean;
  syncBlacklist: boolean;
  syncBookings: boolean;
  promoEnabled: boolean;
  priceCalcEnabled: boolean;
  priceMatrixUpdatedAt: string | null;
  lastPromoSyncAt: string | null;
  lastSyncAt: string | null;
  lastSyncStatus: string | null;
  lastSyncSummary: Record<string, any>;
  lastSyncError: string | null;
}

export const DEFAULT_LANGAME_SETTINGS: Omit<LangameMarketingSettings, "clubId"> = {
  enabled: false,
  mcpUrl: "",
  bearerToken: "",
  langameClubId: 1,
  lookbackDays: 90,
  syncIntervalHours: 12,
  syncGuests: true,
  syncAiKnowledge: true,
  syncBlacklist: true,
  syncBookings: true,
  promoEnabled: false,
  priceCalcEnabled: true,
  priceMatrixUpdatedAt: null,
  lastPromoSyncAt: null,
  lastSyncAt: null,
  lastSyncStatus: null,
  lastSyncSummary: {},
  lastSyncError: null,
};

export async function getClubLangameSettings(
  clubId: string | number
): Promise<LangameMarketingSettings> {
  await ensureMarketingSnapshotsTable();
  const clubIdNum = Number(clubId);
  const res = await query(
    `SELECT club_id, enabled, mcp_url, bearer_token, langame_club_id,
            lookback_days, sync_interval_hours, sync_guests, sync_ai_knowledge,
            sync_blacklist, sync_bookings, promo_enabled, price_calc_enabled,
            price_matrix_updated_at, last_promo_sync_at,
            last_sync_at, last_sync_status, last_sync_summary, last_sync_error
     FROM marketing_langame_settings
     WHERE club_id = $1`,
    [clubIdNum]
  );
  const row = res.rows[0];
  if (!row) {
    return { clubId: clubIdNum, ...DEFAULT_LANGAME_SETTINGS };
  }
  return {
    clubId: clubIdNum,
    enabled: Boolean(row.enabled),
    mcpUrl: String(row.mcp_url || ""),
    bearerToken: String(row.bearer_token || ""),
    langameClubId: Number(row.langame_club_id || 1),
    lookbackDays: Math.min(365, Math.max(7, Number(row.lookback_days || 90))),
    syncIntervalHours: Math.min(168, Math.max(1, Number(row.sync_interval_hours || 12))),
    syncGuests: row.sync_guests !== false,
    syncAiKnowledge: row.sync_ai_knowledge !== false,
    syncBlacklist: row.sync_blacklist !== false,
    syncBookings: row.sync_bookings !== false,
    promoEnabled: Boolean(row.promo_enabled),
    priceCalcEnabled: row.price_calc_enabled !== false,
    priceMatrixUpdatedAt: row.price_matrix_updated_at ? new Date(row.price_matrix_updated_at).toISOString() : null,
    lastPromoSyncAt: row.last_promo_sync_at ? new Date(row.last_promo_sync_at).toISOString() : null,
    lastSyncAt: row.last_sync_at ? new Date(row.last_sync_at).toISOString() : null,
    lastSyncStatus: row.last_sync_status || null,
    lastSyncSummary: row.last_sync_summary && typeof row.last_sync_summary === "object" ? row.last_sync_summary : {},
    lastSyncError: row.last_sync_error || null,
  };
}

/**
 * Checks whether automatic billing-based Promo accrual (LANGAME or SmartShell) is enabled for a club.
 * When enabled, employees are restricted to prize payouts only (no manual ticket accrual).
 */
export async function isClubAutoPromoAccrualEnabled(
  clubId: string | number
): Promise<{ enabled: boolean; source: "langame" | "smartshell" | null }> {
  await ensureMarketingSnapshotsTable();
  const clubIdNum = Number(clubId);
  if (!Number.isFinite(clubIdNum)) return { enabled: false, source: null };

  const [lgRes, clubRes] = await Promise.all([
    query(
      `SELECT enabled, promo_enabled, mcp_url, bearer_token
       FROM marketing_langame_settings
       WHERE club_id = $1`,
      [clubIdNum]
    ),
    query(`SELECT inventory_settings FROM clubs WHERE id = $1`, [clubIdNum]),
  ]);

  const lg = lgRes.rows[0];
  if (lg?.enabled && lg?.promo_enabled && lg?.mcp_url && lg?.bearer_token) {
    return { enabled: true, source: "langame" };
  }

  const inv = clubRes.rows[0]?.inventory_settings || {};
  if (inv?.smartshell_integration_enabled === true) {
    return { enabled: true, source: "smartshell" };
  }

  return { enabled: false, source: null };
}

export async function isClubOwner(clubId: string | number, userId: string): Promise<boolean> {
  const clubIdNum = Number(clubId);
  if (!Number.isFinite(clubIdNum) || !userId) return false;
  const res = await query(
    `SELECT 1 FROM clubs WHERE id = $1 AND owner_id::text = $2::text LIMIT 1`,
    [clubIdNum, String(userId)]
  );
  return (res.rowCount || 0) > 0;
}

export async function getClubShiftFillSettings(clubId: string | number): Promise<ShiftFillSettings> {
  await ensureMarketingSnapshotsTable();
  const res = await query(
    `SELECT enabled, guest_cooldown_days, daily_limit_per_employee, max_batch_size,
            hide_phones_from_employees, allow_custom_text, use_ai_rewrite,
            ai_rewrite_prompt, only_verified_messengers, channel_priority, templates
     FROM marketing_shift_fill_settings
     WHERE club_id = $1`,
    [clubId]
  );
  const row = res.rows[0];
  if (!row) return { ...DEFAULT_SHIFT_FILL_SETTINGS };
  const allowed = new Set(["TELEGRAM", "WHATSAPP", "MAX"]);
  const rawPr = Array.isArray(row.channel_priority)
    ? (row.channel_priority as string[]).filter((c) => allowed.has(c))
    : [];
  return {
    enabled: row.enabled !== false,
    guestCooldownDays: Number(row.guest_cooldown_days ?? 7),
    dailyLimitPerEmployee: Number(row.daily_limit_per_employee ?? 20),
    maxBatchSize: Number(row.max_batch_size ?? 10),
    hidePhonesFromEmployees: row.hide_phones_from_employees !== false,
    allowCustomText: Boolean(row.allow_custom_text),
    useAiRewrite: row.use_ai_rewrite !== false,
    aiRewritePrompt: row.ai_rewrite_prompt || DEFAULT_SHIFT_FILL_SETTINGS.aiRewritePrompt,
    onlyVerifiedMessengers: Boolean(row.only_verified_messengers),
    channelPriority:
      rawPr.length > 0
        ? (rawPr as ShiftFillChannel[])
        : DEFAULT_SHIFT_FILL_SETTINGS.channelPriority,
    templates:
      Array.isArray(row.templates) && row.templates.length > 0
        ? row.templates
        : DEFAULT_SHIFT_FILL_TEMPLATES,
  };
}
