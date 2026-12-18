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
    const result = await dashChatFetch(clubId, "/api/accounts/test-proxy", {
      method: "POST",
      body,
    });
    return NextResponse.json(result);
  } catch (error: any) {
    const code = typeof error?.status === "number" ? error.status : 500;
    return NextResponse.json(
      { ok: false, error: error?.message || "Ошибка проверки прокси" },
      { status: code }
    );
  }
}
