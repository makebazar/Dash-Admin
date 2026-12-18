import { NextResponse } from "next/server";
import { query } from "@/db";
import { requireClubApiAccess } from "@/lib/club-api-access";
import { ensureMarketingSnapshotsTable } from "@/lib/marketing-db";
import { dashChatFetch } from "@/lib/dashchat";

export const dynamic = "force-dynamic";

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ clubId: string }> }
) {
  try {
    const { clubId } = await params;
    await requireClubApiAccess(clubId);
    await ensureMarketingSnapshotsTable();

    const res = await query(
      `SELECT id, dashchat_campaign_id, name, channel, segment_label, template,
              target_phones, baseline_map, sent_count, replied_count, created_at
       FROM marketing_campaigns
       WHERE club_id = $1
       ORDER BY created_at DESC
       LIMIT 100`,
      [clubId]
    );

    // Best-effort live sync with DashChat campaign counters
    let dashChatMap = new Map<string, any>();
    try {
      const dcCampaigns = await dashChatFetch<any[]>(clubId, "/api/campaigns");
      if (Array.isArray(dcCampaigns)) {
        for (const c of dcCampaigns) {
          if (c?.id) dashChatMap.set(c.id, c);
        }
      }
    } catch {
      // DashChat might not be configured yet; still return DB campaigns
    }

    const rows = res.rows.map((r) => {
      const dc = r.dashchat_campaign_id ? dashChatMap.get(r.dashchat_campaign_id) : null;
      return {
        id: r.id,
        dashchatCampaignId: r.dashchat_campaign_id || null,
        name: r.name,
        channel: r.channel,
        segmentLabel: r.segment_label || "",
        template: r.template || "",
        targetPhones: Array.isArray(r.target_phones) ? r.target_phones : [],
        baselineMap: r.baseline_map && typeof r.baseline_map === "object" ? r.baseline_map : {},
        sentCount: dc ? Number(dc.sentCount ?? r.sent_count ?? 0) : Number(r.sent_count ?? 0),
        repliedCount: dc ? Number(dc.repliedCount ?? r.replied_count ?? 0) : Number(r.replied_count ?? 0),
        failedCount: dc ? Number(dc.failedCount ?? 0) : 0,
        liveStatus: dc?.status || null,
        createdAt: r.created_at,
      };
    });

    return NextResponse.json(rows);
  } catch (error: any) {
    const status = typeof error?.status === "number" ? error.status : 500;
    return NextResponse.json(
      { error: error?.message || "Failed to load marketing campaigns" },
      { status }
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
    await ensureMarketingSnapshotsTable();

    const body = await request.json().catch(() => ({}));
    const name = String(body?.name || "").trim();
    if (!name) {
      return NextResponse.json({ error: "Укажите название кампании" }, { status: 400 });
    }

    const targetPhones = Array.isArray(body?.targetPhones)
      ? Array.from(
          new Set(
            body.targetPhones
              .map((p: unknown) => String(p || "").replace(/\D/g, "").slice(-10))
              .filter((p: string) => p.length === 10)
          )
        )
      : [];

    const baselineMap =
      body?.baselineMap && typeof body.baselineMap === "object" ? body.baselineMap : {};

    const res = await query(
      `INSERT INTO marketing_campaigns
        (club_id, dashchat_campaign_id, name, channel, segment_label, template, target_phones, baseline_map, sent_count, replied_count)
       VALUES ($1, $2, $3, $4, $5, $6, $7::jsonb, $8::jsonb, $9, $10)
       RETURNING id, dashchat_campaign_id, name, channel, segment_label, template,
                 target_phones, baseline_map, sent_count, replied_count, created_at`,
      [
        clubId,
        body?.dashchatCampaignId || null,
        name,
        String(body?.channel || "messenger"),
        String(body?.segmentLabel || ""),
        String(body?.template || ""),
        JSON.stringify(targetPhones),
        JSON.stringify(baselineMap),
        Number(body?.sentCount || 0),
        Number(body?.repliedCount || 0),
      ]
    );

    const r = res.rows[0];
    return NextResponse.json(
      {
        id: r.id,
        dashchatCampaignId: r.dashchat_campaign_id,
        name: r.name,
        channel: r.channel,
        segmentLabel: r.segment_label,
        template: r.template,
        targetPhones: r.target_phones,
        baselineMap: r.baseline_map,
        sentCount: r.sent_count,
        repliedCount: r.replied_count,
        createdAt: r.created_at,
      },
      { status: 201 }
    );
  } catch (error: any) {
    const status = typeof error?.status === "number" ? error.status : 500;
    return NextResponse.json(
      { error: error?.message || "Failed to save marketing campaign" },
      { status }
    );
  }
}

export async function DELETE(
  request: Request,
  { params }: { params: Promise<{ clubId: string }> }
) {
  try {
    const { clubId } = await params;
    await requireClubApiAccess(clubId);
    await ensureMarketingSnapshotsTable();

    const { searchParams } = new URL(request.url);
    const id = searchParams.get("id");
    if (!id) {
      return NextResponse.json({ error: "Missing campaign id" }, { status: 400 });
    }

    await query("DELETE FROM marketing_campaigns WHERE id = $1 AND club_id = $2", [id, clubId]);
    return NextResponse.json({ ok: true });
  } catch (error: any) {
    const status = typeof error?.status === "number" ? error.status : 500;
    return NextResponse.json(
      { error: error?.message || "Failed to delete marketing campaign" },
      { status }
    );
  }
}
