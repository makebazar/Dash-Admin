import { NextResponse } from "next/server";
import { requireClubApiAccess } from "@/lib/club-api-access";
import { dashChatFetch } from "@/lib/dashchat";

export const dynamic = "force-dynamic";

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ clubId: string }> }
) {
  try {
    const { clubId } = await params;
    await requireClubApiAccess(clubId);
    const data = await dashChatFetch(clubId, "/api/ai/notify-bots");
    return NextResponse.json(data);
  } catch (error: any) {
    const code = typeof error?.status === "number" ? error.status : 500;
    return NextResponse.json(
      { error: error?.message || "Не удалось загрузить статус ботов" },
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
    await requireClubApiAccess(clubId);
    const body = (await request.json().catch(() => ({}))) as {
      action?: "link-code" | "test" | "unlink";
      channel?: "TELEGRAM" | "MAX";
    };

    const action = body.action;
    if (action !== "link-code" && action !== "test" && action !== "unlink") {
      return NextResponse.json({ error: "Неизвестное действие" }, { status: 400 });
    }

    const data = await dashChatFetch(clubId, `/api/ai/notify-bots/${action}`, {
      method: "POST",
      body: body.channel ? { channel: body.channel } : {},
    });
    return NextResponse.json(data);
  } catch (error: any) {
    const code = typeof error?.status === "number" ? error.status : 500;
    return NextResponse.json(
      { error: error?.message || "Ошибка работы с ботом уведомлений" },
      { status: code }
    );
  }
}
