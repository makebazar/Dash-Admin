import { NextResponse } from "next/server";
import { ChatAccessError, getChatMemberContext } from "@/lib/chat-server";
import { dashChatFetch } from "@/lib/dashchat";

export const dynamic = "force-dynamic";

export async function GET(
  request: Request,
  { params }: { params: Promise<{ clubId: string }> }
) {
  try {
    const { clubId } = await params;
    await getChatMemberContext(clubId);
    const { searchParams } = new URL(request.url);
    const status = searchParams.get("status");
    const qs = status && status !== "ALL" ? `?status=${encodeURIComponent(status)}` : "";
    const data = await dashChatFetch(clubId, `/api/ai/escalations${qs}`);
    return NextResponse.json(data);
  } catch (error: any) {
    if (error instanceof ChatAccessError) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }
    const code = typeof error?.status === "number" ? error.status : 500;
    return NextResponse.json(
      { error: error?.message || "Не удалось загрузить уточнения AI" },
      { status: code }
    );
  }
}
