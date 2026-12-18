import { NextResponse } from "next/server";
import { query } from "@/db";
import { requireClubApiAccess } from "@/lib/club-api-access";
import {
  DEFAULT_SHIFT_FILL_SETTINGS,
  DEFAULT_SHIFT_FILL_TEMPLATES,
  ensureMarketingSnapshotsTable,
  getClubShiftFillSettings,
  type ShiftFillTemplate,
} from "@/lib/marketing-db";

export const dynamic = "force-dynamic";

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ clubId: string }> }
) {
  try {
    const { clubId } = await params;
    await requireClubApiAccess(clubId);
    const settings = await getClubShiftFillSettings(clubId);
    return NextResponse.json(settings);
  } catch (error: any) {
    const status = typeof error?.status === "number" ? error.status : 500;
    return NextResponse.json(
      { error: error?.message || "Не удалось загрузить настройки заполнения зала" },
      { status }
    );
  }
}

export async function PUT(
  request: Request,
  { params }: { params: Promise<{ clubId: string }> }
) {
  try {
    const { clubId } = await params;
    await requireClubApiAccess(clubId);
    await ensureMarketingSnapshotsTable();

    const body = await request.json().catch(() => ({}));
    const enabled = body?.enabled !== false;
    const guestCooldownDays = Math.max(0, Math.min(90, Math.round(Number(body?.guestCooldownDays ?? 7))));
    const dailyLimitPerEmployee = Math.max(
      1,
      Math.min(200, Math.round(Number(body?.dailyLimitPerEmployee ?? 20)))
    );
    const maxBatchSize = Math.max(1, Math.min(50, Math.round(Number(body?.maxBatchSize ?? 10))));
    const hidePhonesFromEmployees = body?.hidePhonesFromEmployees !== false;
    const allowCustomText = Boolean(body?.allowCustomText);
    const useAiRewrite = body?.useAiRewrite !== false;
    const aiRewritePrompt = String(
      body?.aiRewritePrompt ?? DEFAULT_SHIFT_FILL_SETTINGS.aiRewritePrompt
    ).slice(0, 2000);
    const onlyVerifiedMessengers = Boolean(body?.onlyVerifiedMessengers);

    const allowedChannels = new Set(["TELEGRAM", "WHATSAPP", "MAX"]);
    const rawPriority: string[] = Array.isArray(body?.channelPriority)
      ? body.channelPriority
          .map((c: any) => String(c || "").toUpperCase())
          .filter((c: string) => allowedChannels.has(c))
      : [];
    const dedupPriority = Array.from(new Set(rawPriority));
    const channelPriority =
      dedupPriority.length > 0 ? dedupPriority : DEFAULT_SHIFT_FILL_SETTINGS.channelPriority;

    const rawTemplates: ShiftFillTemplate[] = Array.isArray(body?.templates)
      ? body.templates
          .map((t: any, idx: number) => ({
            id: String(t?.id || `tpl_${idx + 1}`).slice(0, 64),
            title: String(t?.title || "").trim().slice(0, 120),
            text: String(t?.text || "").trim().slice(0, 1500),
          }))
          .filter((t: ShiftFillTemplate) => t.title && t.text)
      : DEFAULT_SHIFT_FILL_TEMPLATES;

    const templates = rawTemplates.length > 0 ? rawTemplates : DEFAULT_SHIFT_FILL_TEMPLATES;

    await query(
      `INSERT INTO marketing_shift_fill_settings
        (club_id, enabled, guest_cooldown_days, daily_limit_per_employee, max_batch_size,
         hide_phones_from_employees, allow_custom_text, use_ai_rewrite, ai_rewrite_prompt,
         only_verified_messengers, channel_priority, templates, updated_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11::jsonb, $12::jsonb, NOW())
       ON CONFLICT (club_id)
       DO UPDATE SET
         enabled = EXCLUDED.enabled,
         guest_cooldown_days = EXCLUDED.guest_cooldown_days,
         daily_limit_per_employee = EXCLUDED.daily_limit_per_employee,
         max_batch_size = EXCLUDED.max_batch_size,
         hide_phones_from_employees = EXCLUDED.hide_phones_from_employees,
         allow_custom_text = EXCLUDED.allow_custom_text,
         use_ai_rewrite = EXCLUDED.use_ai_rewrite,
         ai_rewrite_prompt = EXCLUDED.ai_rewrite_prompt,
         only_verified_messengers = EXCLUDED.only_verified_messengers,
         channel_priority = EXCLUDED.channel_priority,
         templates = EXCLUDED.templates,
         updated_at = NOW()`,
      [
        clubId,
        enabled,
        guestCooldownDays,
        dailyLimitPerEmployee,
        maxBatchSize,
        hidePhonesFromEmployees,
        allowCustomText,
        useAiRewrite,
        aiRewritePrompt,
        onlyVerifiedMessengers,
        JSON.stringify(channelPriority),
        JSON.stringify(templates),
      ]
    );

    const updated = await getClubShiftFillSettings(clubId);
    return NextResponse.json(updated);
  } catch (error: any) {
    const status = typeof error?.status === "number" ? error.status : 500;
    return NextResponse.json(
      { error: error?.message || "Не удалось сохранить настройки" },
      { status }
    );
  }
}
