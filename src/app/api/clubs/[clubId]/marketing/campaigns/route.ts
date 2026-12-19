import { NextResponse } from "next/server";
import { query } from "@/db";
import { requireClubApiAccess } from "@/lib/club-api-access";
import { ensureMarketingSnapshotsTable } from "@/lib/marketing-db";
import { dashChatFetch } from "@/lib/dashchat";

export const dynamic = "force-dynamic";

function resolveCampaignStatus(dbStatus: string | null, dcStatus: string | null, scheduledAt?: string | null) {
  if (dcStatus) {
    if (dcStatus === "RUNNING" && scheduledAt && new Date(scheduledAt).getTime() > Date.now()) {
      return "SCHEDULED";
    }
    return dcStatus;
  }
  return dbStatus || "DRAFT";
}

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
              target_phones, baseline_map, sent_count, replied_count, status, config, created_at
       FROM marketing_campaigns
       WHERE club_id = $1
       ORDER BY created_at DESC
       LIMIT 100`,
      [clubId]
    );

    // Best-effort live sync with DashChat campaign counters
    const dashChatMap = new Map<string, any>();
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
      const cfg = r.config && typeof r.config === "object" ? r.config : {};
      const status = resolveCampaignStatus(r.status, dc?.status || null, cfg?.scheduledAt);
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
        status,
        config: cfg,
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
    const config = body?.config && typeof body.config === "object" ? body.config : {};
    const status = String(body?.status || "DRAFT").toUpperCase();

    const res = await query(
      `INSERT INTO marketing_campaigns
        (club_id, dashchat_campaign_id, name, channel, segment_label, template,
         target_phones, baseline_map, sent_count, replied_count, status, config)
       VALUES ($1, $2, $3, $4, $5, $6, $7::jsonb, $8::jsonb, $9, $10, $11, $12::jsonb)
       RETURNING id, dashchat_campaign_id, name, channel, segment_label, template,
                 target_phones, baseline_map, sent_count, replied_count, status, config, created_at`,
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
        status,
        JSON.stringify(config),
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
        status: r.status,
        config: r.config || {},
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

export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ clubId: string }> }
) {
  try {
    const { clubId } = await params;
    await requireClubApiAccess(clubId);
    await ensureMarketingSnapshotsTable();

    const body = await request.json().catch(() => ({}));
    const id = String(body?.id || "").trim();
    if (!id) {
      return NextResponse.json({ error: "Missing campaign id" }, { status: 400 });
    }

    const existing = await query(
      `SELECT id FROM marketing_campaigns WHERE id = $1 AND club_id = $2`,
      [id, clubId]
    );
    if (existing.rows.length === 0) {
      return NextResponse.json({ error: "Кампания не найдена" }, { status: 404 });
    }

    const targetPhones = Array.isArray(body?.targetPhones)
      ? Array.from(
          new Set(
            body.targetPhones
              .map((p: unknown) => String(p || "").replace(/\D/g, "").slice(-10))
              .filter((p: string) => p.length === 10)
          )
        )
      : null;

    const res = await query(
      `UPDATE marketing_campaigns
       SET name = COALESCE($3, name),
           segment_label = COALESCE($4, segment_label),
           template = COALESCE($5, template),
           status = COALESCE($6, status),
           config = COALESCE($7::jsonb, config),
           target_phones = COALESCE($8::jsonb, target_phones)
       WHERE id = $1 AND club_id = $2
       RETURNING id, dashchat_campaign_id, name, channel, segment_label, template,
                 target_phones, baseline_map, sent_count, replied_count, status, config, created_at`,
      [
        id,
        clubId,
        body?.name !== undefined ? String(body.name).trim() : null,
        body?.segmentLabel !== undefined ? String(body.segmentLabel) : null,
        body?.template !== undefined ? String(body.template) : null,
        body?.status !== undefined ? String(body.status).toUpperCase() : null,
        body?.config !== undefined ? JSON.stringify(body.config || {}) : null,
        targetPhones !== null ? JSON.stringify(targetPhones) : null,
      ]
    );

    const r = res.rows[0];
    return NextResponse.json({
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
      status: r.status,
      config: r.config || {},
      createdAt: r.created_at,
    });
  } catch (error: any) {
    const status = typeof error?.status === "number" ? error.status : 500;
    return NextResponse.json(
      { error: error?.message || "Failed to update marketing campaign" },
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

    const row = await query(
      `DELETE FROM marketing_campaigns WHERE id = $1 AND club_id = $2 RETURNING dashchat_campaign_id`,
      [id, clubId]
    );
    const dcId = row.rows[0]?.dashchat_campaign_id;
    if (dcId) {
      dashChatFetch(clubId, `/api/campaigns/${dcId}`, { method: "DELETE" }).catch(() => {});
    }
    return NextResponse.json({ ok: true });
  } catch (error: any) {
    const status = typeof error?.status === "number" ? error.status : 500;
    return NextResponse.json(
      { error: error?.message || "Failed to delete marketing campaign" },
      { status }
    );
  }
}
