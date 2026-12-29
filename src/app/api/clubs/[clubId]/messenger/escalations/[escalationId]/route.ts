import { NextResponse } from "next/server";
import { ChatAccessError, getChatMemberContext } from "@/lib/chat-server";
import { dashChatFetch } from "@/lib/dashchat";

export const dynamic = "force-dynamic";

export async function POST(
  request: Request,
  { params }: { params: Promise<{ clubId: string; escalationId: string }> }
) {
  try {
    const { clubId, escalationId } = await params;
    await getChatMemberContext(clubId);
    const body = await request.json().catch(() => ({}));
    const data = await dashChatFetch(
      clubId,
      `/api/ai/escalations/${encodeURIComponent(escalationId)}/answer`,
      { method: "POST", body }
    );
    return NextResponse.json(data);
  } catch (error: any) {
    if (error instanceof ChatAccessError) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }
    const code = typeof error?.status === "number" ? error.status : 500;
    return NextResponse.json(
      { error: error?.message || "Не удалось отправить ответ" },
      { status: code }
    );
  }
}

export async function PATCH(
  _request: Request,
  { params }: { params: Promise<{ clubId: string; escalationId: string }> }
) {
  try {
    const { clubId, escalationId } = await params;
    await getChatMemberContext(clubId);
    const data = await dashChatFetch(
      clubId,
      `/api/ai/escalations/${encodeURIComponent(escalationId)}/dismiss`,
      { method: "POST" }
    );
    return NextResponse.json(data);
  } catch (error: any) {
    if (error instanceof ChatAccessError) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }
    const code = typeof error?.status === "number" ? error.status : 500;
    return NextResponse.json(
      { error: error?.message || "Не удалось отклонить уточнение" },
      { status: code }
    );
  }
}

export async function DELETE(
  _request: Request,
  { params }: { params: Promise<{ clubId: string; escalationId: string }> }
) {
  try {
    const { clubId, escalationId } = await params;
    await getChatMemberContext(clubId);
    const data = await dashChatFetch(
      clubId,
      `/api/ai/escalations/${encodeURIComponent(escalationId)}`,
      { method: "DELETE" }
    );
    return NextResponse.json(data);
  } catch (error: any) {
    if (error instanceof ChatAccessError) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }
    const code = typeof error?.status === "number" ? error.status : 500;
    return NextResponse.json(
      { error: error?.message || "Не удалось удалить уточнение" },
      { status: code }
    );
  }
}
