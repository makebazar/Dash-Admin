import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { query } from "@/db";
import { verifySessionValue } from "@/lib/session";

const ALLOWED_APP_TYPES = new Set(["owner", "employee"]);
const ALLOWED_PLATFORMS = new Set(["android", "ios"]);

let tableEnsured = false;

async function ensurePushTokensTable() {
  if (tableEnsured) return;
  await query(`
    CREATE TABLE IF NOT EXISTS push_tokens (
      id BIGSERIAL PRIMARY KEY,
      user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      token TEXT NOT NULL UNIQUE,
      app_type VARCHAR(16) NOT NULL CHECK (app_type IN ('owner', 'employee')),
      platform VARCHAR(16) NOT NULL DEFAULT 'android',
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `);
  tableEnsured = true;
}

async function getAuthenticatedUserId(): Promise<string | null> {
  const signedCookie = (await cookies()).get("session_user_id")?.value;
  return signedCookie ? verifySessionValue(signedCookie) : null;
}

export async function POST(request: Request) {
  try {
    const userId = await getAuthenticatedUserId();
    if (!userId) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const body = await request.json().catch(() => null);
    const token = typeof body?.token === "string" ? body.token.trim() : "";
    const appType = typeof body?.appType === "string" ? body.appType.trim() : "";
    const platform = typeof body?.platform === "string" ? body.platform.trim() : "android";

    if (!token || token.length > 4096) {
      return NextResponse.json({ error: "Invalid push token" }, { status: 400 });
    }
    if (!ALLOWED_APP_TYPES.has(appType)) {
      return NextResponse.json({ error: "Invalid appType" }, { status: 400 });
    }
    if (!ALLOWED_PLATFORMS.has(platform)) {
      return NextResponse.json({ error: "Invalid platform" }, { status: 400 });
    }

    await ensurePushTokensTable();

    await query(
      `INSERT INTO push_tokens (user_id, token, app_type, platform, updated_at)
       VALUES ($1, $2, $3, $4, NOW())
       ON CONFLICT (token)
       DO UPDATE SET
         user_id = EXCLUDED.user_id,
         app_type = EXCLUDED.app_type,
         platform = EXCLUDED.platform,
         updated_at = NOW()`,
      [userId, token, appType, platform]
    );

    return NextResponse.json({ success: true });
  } catch (err) {
    console.error("[POST /api/push/register] Error:", err);
    return NextResponse.json({ error: "Failed to register push token" }, { status: 500 });
  }
}

export async function DELETE(request: Request) {
  try {
    const userId = await getAuthenticatedUserId();
    if (!userId) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const body = await request.json().catch(() => null);
    const token = typeof body?.token === "string" ? body.token.trim() : "";
    if (!token) {
      return NextResponse.json({ error: "Token required" }, { status: 400 });
    }

    await ensurePushTokensTable();

    await query(
      `DELETE FROM push_tokens WHERE token = $1 AND user_id = $2`,
      [token, userId]
    );

    return NextResponse.json({ success: true });
  } catch (err) {
    console.error("[DELETE /api/push/register] Error:", err);
    return NextResponse.json({ error: "Failed to remove push token" }, { status: 500 });
  }
}
