import { NextResponse } from "next/server";
import { query } from "@/db";
import { ChatAccessError, getChatMemberContext } from "@/lib/chat-server";
import {
  getClubEmployeePushSettings,
  getManagerPushPreferences,
  saveClubEmployeePushSettings,
  saveManagerPushPreferences,
} from "@/lib/push-notifications";
import { sendPushToUsers } from "@/lib/push-sender";

export const dynamic = "force-dynamic";

async function requireClubManager(clubId: string) {
  const ctx = await getChatMemberContext(clubId);
  if (!ctx.isManager) {
    throw new ChatAccessError("Настройки уведомлений доступны только владельцу и управляющему", 403);
  }
  return ctx;
}

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ clubId: string }> }
) {
  try {
    const { clubId } = await params;
    const ctx = await requireClubManager(clubId);

    const [managerPreferences, clubEmployeeSettings, tokensRes] = await Promise.all([
      getManagerPushPreferences(ctx.userId),
      getClubEmployeePushSettings(ctx.clubId),
      query(
        `SELECT COUNT(*)::int AS cnt FROM push_tokens WHERE user_id = $1 AND app_type = 'owner'`,
        [ctx.userId]
      ).catch(() => ({ rows: [{ cnt: 0 }] })),
    ]);

    return NextResponse.json({
      clubName: ctx.clubName,
      managerPreferences,
      clubEmployeeSettings,
      devicesCount: Number(tokensRes.rows[0]?.cnt || 0),
    });
  } catch (err) {
    if (err instanceof ChatAccessError) {
      return NextResponse.json({ error: err.message }, { status: err.status });
    }
    console.error("[GET settings/notifications] Error:", err);
    return NextResponse.json({ error: "Failed to load notification settings" }, { status: 500 });
  }
}

export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ clubId: string }> }
) {
  try {
    const { clubId } = await params;
    const ctx = await requireClubManager(clubId);
    const body = await request.json().catch(() => ({}));

    const [managerPreferences, clubEmployeeSettings] = await Promise.all([
      body?.managerPreferences
        ? saveManagerPushPreferences(ctx.userId, body.managerPreferences)
        : getManagerPushPreferences(ctx.userId),
      body?.clubEmployeeSettings
        ? saveClubEmployeePushSettings(ctx.clubId, body.clubEmployeeSettings)
        : getClubEmployeePushSettings(ctx.clubId),
    ]);

    return NextResponse.json({
      managerPreferences,
      clubEmployeeSettings,
    });
  } catch (err) {
    if (err instanceof ChatAccessError) {
      return NextResponse.json({ error: err.message }, { status: err.status });
    }
    console.error("[PATCH settings/notifications] Error:", err);
    return NextResponse.json({ error: "Failed to save notification settings" }, { status: 500 });
  }
}

export async function POST(
  _request: Request,
  { params }: { params: Promise<{ clubId: string }> }
) {
  try {
    const { clubId } = await params;
    const ctx = await requireClubManager(clubId);

    const result = await sendPushToUsers(
      [ctx.userId],
      {
        title: `${ctx.clubName} · Проверка пушей`,
        body: "Push-уведомления DashAdmin работают исправно",
        url: `/clubs/${ctx.clubId}/settings/notifications`,
        tag: `test-${ctx.clubId}`,
        channelId: "dashadmin_alerts",
      },
      "owner"
    );

    return NextResponse.json(result);
  } catch (err) {
    if (err instanceof ChatAccessError) {
      return NextResponse.json({ error: err.message }, { status: err.status });
    }
    console.error("[POST settings/notifications] Error:", err);
    return NextResponse.json({ error: "Failed to send test push" }, { status: 500 });
  }
}
