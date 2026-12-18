import { NextResponse } from "next/server";
import { requireClubApiAccess } from "@/lib/club-api-access";
import { dashChatFetch } from "@/lib/dashchat";

export const dynamic = "force-dynamic";

export async function POST(
  request: Request,
  { params }: { params: Promise<{ clubId: string }> }
) {
  try {
    const { clubId } = await params;
    await requireClubApiAccess(clubId);
    const body = await request.json().catch(() => ({}));
    const contacts = Array.isArray(body?.contacts) ? body.contacts : [];
    const channels = Array.isArray(body?.channels) && body.channels.length > 0
      ? body.channels
      : ["TELEGRAM", "WHATSAPP", "MAX"];
    const recheckFalse = Boolean(body?.recheckFalse);

    if (contacts.length > 0) {
      await dashChatFetch(clubId, "/api/contacts/import", {
        method: "POST",
        body: { contacts },
      });
    }

    const phones = contacts.map((c: any) => String(c?.phone || "")).filter(Boolean);

    const checkRes = await dashChatFetch(clubId, "/api/contacts/check", {
      method: "POST",
      body: {
        channels,
        recheckFalse,
        ...(phones.length > 0 ? { phones } : {}),
      },
    });

    return NextResponse.json(checkRes);
  } catch (error: any) {
    const code = typeof error?.status === "number" ? error.status : 500;
    return NextResponse.json(
      { error: error?.message || "Ошибка проверки номеров в чекере" },
      { status: code }
    );
  }
}
