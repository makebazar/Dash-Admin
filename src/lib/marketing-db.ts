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
  `);
  tablesEnsured = true;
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
