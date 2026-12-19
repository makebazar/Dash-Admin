import { NextResponse } from "next/server";
import { query } from "@/db";
import { requireClubApiAccess } from "@/lib/club-api-access";
import {
  ensureMarketingSnapshotsTable,
  getClubLangameSettings,
} from "@/lib/marketing-db";
import { LangameMcpClient, validateLangameMcpUrl } from "@/lib/langame-mcp";

export const dynamic = "force-dynamic";

function serializePublicSettings(s: Awaited<ReturnType<typeof getClubLangameSettings>>) {
  return {
    enabled: s.enabled,
    mcpUrl: s.mcpUrl,
    hasToken: Boolean(s.bearerToken),
    tokenPreview: s.bearerToken
      ? `${s.bearerToken.slice(0, 10)}…${s.bearerToken.slice(-4)}`
      : "",
    langameClubId: s.langameClubId,
    lookbackDays: s.lookbackDays,
    syncIntervalHours: s.syncIntervalHours,
    syncGuests: s.syncGuests,
    syncAiKnowledge: s.syncAiKnowledge,
    syncBlacklist: s.syncBlacklist,
    syncBookings: s.syncBookings,
    promoEnabled: s.promoEnabled,
    priceCalcEnabled: s.priceCalcEnabled,
    priceMatrixUpdatedAt: s.priceMatrixUpdatedAt,
    lastPromoSyncAt: s.lastPromoSyncAt,
    lastSyncAt: s.lastSyncAt,
    lastSyncStatus: s.lastSyncStatus,
    lastSyncSummary: s.lastSyncSummary,
    lastSyncError: s.lastSyncError,
  };
}

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ clubId: string }> }
) {
  try {
    const { clubId } = await params;
    await requireClubApiAccess(clubId);
    const settings = await getClubLangameSettings(clubId);
    return NextResponse.json(serializePublicSettings(settings));
  } catch (error: any) {
    const status = typeof error?.status === "number" ? error.status : 500;
    return NextResponse.json(
      { error: error?.message || "Failed to load LANGAME settings" },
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
    const existing = await getClubLangameSettings(clubId);

    const enabled = body.enabled !== undefined ? Boolean(body.enabled) : existing.enabled;
    const rawUrl = typeof body.mcpUrl === "string" ? body.mcpUrl.trim() : existing.mcpUrl;
    const mcpUrl = rawUrl ? validateLangameMcpUrl(rawUrl) : "";

    const rawToken = typeof body.bearerToken === "string" ? body.bearerToken.trim() : "";
    const bearerToken = rawToken ? rawToken : existing.bearerToken;

    const langameClubId = Math.max(1, Number(body.langameClubId ?? existing.langameClubId) || 1);
    const lookbackDays = Math.min(365, Math.max(7, Number(body.lookbackDays ?? existing.lookbackDays) || 90));
    const syncIntervalHours = Math.min(168, Math.max(1, Number(body.syncIntervalHours ?? existing.syncIntervalHours) || 12));

    const syncGuests = body.syncGuests !== undefined ? Boolean(body.syncGuests) : existing.syncGuests;
    const syncAiKnowledge = body.syncAiKnowledge !== undefined ? Boolean(body.syncAiKnowledge) : existing.syncAiKnowledge;
    const syncBlacklist = body.syncBlacklist !== undefined ? Boolean(body.syncBlacklist) : existing.syncBlacklist;
    const syncBookings = body.syncBookings !== undefined ? Boolean(body.syncBookings) : existing.syncBookings;
    const promoEnabled = body.promoEnabled !== undefined ? Boolean(body.promoEnabled) : existing.promoEnabled;
    const priceCalcEnabled = body.priceCalcEnabled !== undefined ? Boolean(body.priceCalcEnabled) : existing.priceCalcEnabled;

    await query(
      `INSERT INTO marketing_langame_settings (
         club_id, enabled, mcp_url, bearer_token, langame_club_id,
         lookback_days, sync_interval_hours, sync_guests, sync_ai_knowledge,
         sync_blacklist, sync_bookings, promo_enabled, price_calc_enabled, updated_at
       ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, NOW())
       ON CONFLICT (club_id) DO UPDATE SET
         enabled = EXCLUDED.enabled,
         mcp_url = EXCLUDED.mcp_url,
         bearer_token = EXCLUDED.bearer_token,
         langame_club_id = EXCLUDED.langame_club_id,
         lookback_days = EXCLUDED.lookback_days,
         sync_interval_hours = EXCLUDED.sync_interval_hours,
         sync_guests = EXCLUDED.sync_guests,
         sync_ai_knowledge = EXCLUDED.sync_ai_knowledge,
         sync_blacklist = EXCLUDED.sync_blacklist,
         sync_bookings = EXCLUDED.sync_bookings,
         promo_enabled = EXCLUDED.promo_enabled,
         price_calc_enabled = EXCLUDED.price_calc_enabled,
         updated_at = NOW()`,
      [
        Number(clubId),
        enabled,
        mcpUrl,
        bearerToken,
        langameClubId,
        lookbackDays,
        syncIntervalHours,
        syncGuests,
        syncAiKnowledge,
        syncBlacklist,
        syncBookings,
        promoEnabled,
        priceCalcEnabled,
      ]
    );

    const updated = await getClubLangameSettings(clubId);
    return NextResponse.json({ ok: true, settings: serializePublicSettings(updated) });
  } catch (error: any) {
    const status = typeof error?.status === "number" ? error.status : 400;
    return NextResponse.json(
      { error: error?.message || "Failed to save LANGAME settings" },
      { status }
    );
  }
}

/**
 * POST tests connection to LANGAME MCP (using body credentials or saved credentials)
 * and returns available clubs + tool count.
 */
export async function POST(
  request: Request,
  { params }: { params: Promise<{ clubId: string }> }
) {
  try {
    const { clubId } = await params;
    await requireClubApiAccess(clubId);

    const body = await request.json().catch(() => ({}));
    const existing = await getClubLangameSettings(clubId);

    const mcpUrl = (typeof body.mcpUrl === "string" && body.mcpUrl.trim()) || existing.mcpUrl;
    const bearerToken = (typeof body.bearerToken === "string" && body.bearerToken.trim()) || existing.bearerToken;

    const client = new LangameMcpClient(mcpUrl, bearerToken);
    const result = await client.testConnection();
    return NextResponse.json({ ok: true, ...result });
  } catch (error: any) {
    const status = typeof error?.status === "number" ? error.status : 400;
    return NextResponse.json(
      { ok: false, error: error?.message || "Не удалось подключиться к LANGAME MCP" },
      { status }
    );
  }
}
