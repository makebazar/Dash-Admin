import { NextResponse } from "next/server";
import { ChatAccessError, getChatMemberContext } from "@/lib/chat-server";
import { dashChatFetch } from "@/lib/dashchat";

export const dynamic = "force-dynamic";

export async function PATCH(
  request: Request,
  {
    params,
  }: { params: Promise<{ clubId: string; conversationId: string; messageId: string }> }
) {
  try {
    const { clubId, conversationId, messageId } = await params;
    await getChatMemberContext(clubId);
    const body = await request.json().catch(() => ({}));
    const data = await dashChatFetch(
      clubId,
      `/api/conversations/${encodeURIComponent(conversationId)}/messages/${encodeURIComponent(messageId)}`,
      { method: "PATCH", body }
    );
    return NextResponse.json(data);
  } catch (error: any) {
    if (error instanceof ChatAccessError) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }
    const code = typeof error?.status === "number" ? error.status : 500;
    return NextResponse.json(
      { error: error?.message || "Не удалось отредактировать сообщение" },
      { status: code }
    );
  }
}

export async function DELETE(
  _request: Request,
  {
    params,
  }: { params: Promise<{ clubId: string; conversationId: string; messageId: string }> }
) {
  try {
    const { clubId, conversationId, messageId } = await params;
    await getChatMemberContext(clubId);
    const data = await dashChatFetch(
      clubId,
      `/api/conversations/${encodeURIComponent(conversationId)}/messages/${encodeURIComponent(messageId)}`,
      { method: "DELETE" }
    );
    return NextResponse.json(data);
  } catch (error: any) {
    if (error instanceof ChatAccessError) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }
    const code = typeof error?.status === "number" ? error.status : 500;
    return NextResponse.json(
      { error: error?.message || "Не удалось удалить сообщение" },
      { status: code }
    );
  }
}
