import { NextResponse } from "next/server";
import { ChatAccessError, getChatMemberContext } from "@/lib/chat-server";
import { dashChatFetch } from "@/lib/dashchat";

export const dynamic = "force-dynamic";

/**
 * Lightweight channel health summary for Chat header (accessible to both employees and owners).
 */
export async function GET(
  _request: Request,
  { params }: { params: Promise<{ clubId: string }> }
) {
  try {
    const { clubId } = await params;
    await getChatMemberContext(clubId);

    const accounts = await dashChatFetch<any[]>(clubId, "/api/accounts").catch(() => []);
    const list = Array.isArray(accounts)
      ? accounts.map((a) => ({
          id: String(a.id || ""),
          channel: String(a.channel || ""),
          label: String(a.label || a.channel || ""),
          status: String(a.status || "DISCONNECTED"),
          lastError: a.lastError ? String(a.lastError) : null,
        }))
      : [];

    return NextResponse.json({ accounts: list });
  } catch (error: any) {
    if (error instanceof ChatAccessError) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }
    return NextResponse.json({ accounts: [] });
  }
}
