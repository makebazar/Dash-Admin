import { NextResponse } from "next/server";
import { query } from "@/db";
import { requireClubApiAccess } from "@/lib/club-api-access";
import { dashChatFetch } from "@/lib/dashchat";

export const dynamic = "force-dynamic";

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ clubId: string; campaignId: string }> }
) {
  try {
    const { clubId, campaignId } = await params;
    await requireClubApiAccess(clubId);
    const data = await dashChatFetch(
      clubId,
      `/api/campaigns/${encodeURIComponent(campaignId)}`
    );
    return NextResponse.json(data);
  } catch (error: any) {
    const code = typeof error?.status === "number" ? error.status : 500;
    return NextResponse.json(
      { error: error?.message || "Не удалось загрузить детали кампании" },
      { status: code }
    );
  }
}

export async function POST(
  request: Request,
  { params }: { params: Promise<{ clubId: string; campaignId: string }> }
) {
  try {
    const { clubId, campaignId } = await params;
    await requireClubApiAccess(clubId);
    const body = await request.json().catch(() => ({}));
    const action = body?.action === "pause" ? "pause" : "start";
    const data = await dashChatFetch<any>(
      clubId,
      `/api/campaigns/${encodeURIComponent(campaignId)}/${action}`,
      { method: "POST" }
    );
    const nextStatus = data?.status || (action === "pause" ? "PAUSED" : "RUNNING");
    await query(
      `UPDATE marketing_campaigns
       SET status = $3
       WHERE club_id = $1 AND dashchat_campaign_id = $2`,
      [clubId, campaignId, nextStatus]
    ).catch(() => {});
    return NextResponse.json(data);
  } catch (error: any) {
    const code = typeof error?.status === "number" ? error.status : 500;
    return NextResponse.json(
      { error: error?.message || "Ошибка управления кампанией" },
      { status: code }
    );
  }
}

export async function DELETE(
  _request: Request,
  { params }: { params: Promise<{ clubId: string; campaignId: string }> }
) {
  try {
    const { clubId, campaignId } = await params;
    await requireClubApiAccess(clubId);
    const data = await dashChatFetch(
      clubId,
      `/api/campaigns/${encodeURIComponent(campaignId)}`,
      { method: "DELETE" }
    );
    return NextResponse.json(data);
  } catch (error: any) {
    const code = typeof error?.status === "number" ? error.status : 500;
    return NextResponse.json(
      { error: error?.message || "Ошибка удаления кампании" },
      { status: code }
    );
  }
}
