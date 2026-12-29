import { NextResponse } from "next/server";
import { ChatAccessError, getChatMemberContext } from "@/lib/chat-server";
import { autoLinkTelegramContacts, dashChatFetch } from "@/lib/dashchat";

export const dynamic = "force-dynamic";

export async function GET(
  request: Request,
  { params }: { params: Promise<{ clubId: string }> }
) {
  try {
    const { clubId } = await params;
    await getChatMemberContext(clubId);
    const { searchParams } = new URL(request.url);
    const channel = searchParams.get("channel");
    const qs = channel && channel !== "ALL" ? `?channel=${encodeURIComponent(channel)}` : "";
    const data = await dashChatFetch(clubId, `/api/conversations${qs}`);
    // Non-blocking throttled auto-linking of Telegram contacts with phones from aiMemory/chat
    if (!channel || channel === "ALL" || channel === "TELEGRAM") {
      autoLinkTelegramContacts(clubId, {
        conversations: Array.isArray(data) ? data : undefined,
      }).catch(() => {});
    }
    return NextResponse.json(data);
  } catch (error: any) {
    if (error instanceof ChatAccessError) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }
    const code = typeof error?.status === "number" ? error.status : 500;
    return NextResponse.json(
      { error: error?.message || "Не удалось загрузить диалоги" },
      { status: code }
    );
  }
}

export async function POST(
  request: Request,
  { params }: { params: Promise<{ clubId: string }> }
) {
  try {
    const { clubId } = await params;
    await getChatMemberContext(clubId);
    const body = await request.json().catch(() => ({}));
    const data = await dashChatFetch(clubId, "/api/conversations/start", {
      method: "POST",
      body,
    });
    return NextResponse.json(data, { status: 201 });
  } catch (error: any) {
    if (error instanceof ChatAccessError) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }
    const code = typeof error?.status === "number" ? error.status : 500;
    return NextResponse.json(
      { error: error?.message || "Не удалось начать диалог" },
      { status: code }
    );
  }
}
