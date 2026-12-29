import { NextResponse } from "next/server";
import { query } from "@/db";
import { requireClubApiAccess } from "@/lib/club-api-access";
import { dashChatFetch } from "@/lib/dashchat";
import { ensureMarketingSnapshotsTable } from "@/lib/marketing-db";

export const dynamic = "force-dynamic";

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ clubId: string }> }
) {
  try {
    const { clubId } = await params;
    await requireClubApiAccess(clubId);
    const campaigns = await dashChatFetch(clubId, "/api/campaigns");
    return NextResponse.json(campaigns);
  } catch (error: any) {
    const code = typeof error?.status === "number" ? error.status : 500;
    return NextResponse.json(
      { error: error?.message || "Не удалось загрузить рассылки" },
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
    await ensureMarketingSnapshotsTable();

    const body = await request.json().catch(() => ({}));
    const {
      name,
      template,
      useAiRewrite,
      aiRewritePrompt,
      channelPriority,
      delayMinSec,
      delayMaxSec,
      quietHoursEnabled,
      sendWindowStart,
      sendWindowEnd,
      maxPerHour,
      breakEvery,
      scheduledAt,
      recipients,
      autoStart = true,
      segmentLabel = "",
      baselineMap = {},
      draftCampaignId = null,
      config = {},
    } = body || {};

    const parseFiniteNum = (val: unknown, fallback: number): number => {
      if (val === null || val === undefined || val === "") return fallback;
      const n = Number(val);
      return Number.isFinite(n) ? n : fallback;
    };

    const resolvedSendWindowStart = parseFiniteNum(sendWindowStart, 10);
    const resolvedSendWindowEnd = parseFiniteNum(sendWindowEnd, 22);
    const resolvedBreakEvery = parseFiniteNum(breakEvery, 15);
    const resolvedDelayMin = parseFiniteNum(delayMinSec, 45) || 45;
    const resolvedDelayMax = parseFiniteNum(delayMaxSec, 90) || 90;
    const resolvedMaxPerHour = parseFiniteNum(maxPerHour, 25) || 25;
    const resolvedChannelPriority =
      Array.isArray(channelPriority) && channelPriority.length > 0
        ? channelPriority
        : ["TELEGRAM", "WHATSAPP", "MAX"];

    const created = await dashChatFetch<any>(clubId, "/api/campaigns", {
      method: "POST",
      body: {
        name,
        template,
        useAiRewrite: Boolean(useAiRewrite),
        ...(aiRewritePrompt ? { aiRewritePrompt } : {}),
        channelPriority: resolvedChannelPriority,
        delayMinSec: resolvedDelayMin,
        delayMaxSec: resolvedDelayMax,
        quietHoursEnabled: quietHoursEnabled !== false,
        sendWindowStart: resolvedSendWindowStart,
        sendWindowEnd: resolvedSendWindowEnd,
        maxPerHour: resolvedMaxPerHour,
        breakEvery: resolvedBreakEvery,
        scheduledAt: scheduledAt || null,
        recipients,
      },
    });

    let finalCampaign = created;
    let startError: string | null = null;
    if (autoStart && created?.id) {
      try {
        finalCampaign = await dashChatFetch(clubId, `/api/campaigns/${created.id}/start`, {
          method: "POST",
        });
      } catch (err: any) {
        // Leave created in DRAFT if start fails (e.g. no connected account) and surface reason to UI
        startError = err?.message || "Кампания создана как черновик, но не удалось запустить отправку";
      }
    }

    // Record campaign in DashAdmin DB for honest attribution (Сквозная аналитика)
    const targetPhones = Array.isArray(recipients)
      ? Array.from(
          new Set(
            recipients
              .map((r: any) => String(r?.phone || "").replace(/\D/g, "").slice(-10))
              .filter((p: string) => p.length === 10)
          )
        )
      : [];

    const finalStatus =
      startError
        ? "DRAFT"
        : scheduledAt && new Date(scheduledAt).getTime() > Date.now()
          ? "SCHEDULED"
          : finalCampaign?.status || "RUNNING";

    const mergedConfig = {
      ...(config && typeof config === "object" ? config : {}),
      channelPriority: resolvedChannelPriority,
      delayMinSec: resolvedDelayMin,
      delayMaxSec: resolvedDelayMax,
      quietHoursEnabled: quietHoursEnabled !== false,
      sendWindowStart: resolvedSendWindowStart,
      sendWindowEnd: resolvedSendWindowEnd,
      maxPerHour: resolvedMaxPerHour,
      breakEvery: resolvedBreakEvery,
      scheduledAt: scheduledAt || null,
      useAiRewrite: Boolean(useAiRewrite),
    };

    if (draftCampaignId) {
      await query(
        `UPDATE marketing_campaigns
         SET dashchat_campaign_id = $3,
             name = $4,
             segment_label = $5,
             template = $6,
             target_phones = $7::jsonb,
             baseline_map = $8::jsonb,
             status = $9,
             config = $10::jsonb
         WHERE id = $1 AND club_id = $2`,
        [
          draftCampaignId,
          clubId,
          created?.id || null,
          String(name || "Рассылка"),
          String(segmentLabel || ""),
          String(template || ""),
          JSON.stringify(targetPhones),
          JSON.stringify(baselineMap && typeof baselineMap === "object" ? baselineMap : {}),
          finalStatus,
          JSON.stringify(mergedConfig),
        ]
      );
    } else {
      await query(
        `INSERT INTO marketing_campaigns
          (club_id, dashchat_campaign_id, name, channel, segment_label, template, target_phones, baseline_map, sent_count, replied_count, status, config)
         VALUES ($1, $2, $3, 'messenger', $4, $5, $6::jsonb, $7::jsonb, 0, 0, $8, $9::jsonb)`,
        [
          clubId,
          created?.id || null,
          String(name || "Рассылка"),
          String(segmentLabel || ""),
          String(template || ""),
          JSON.stringify(targetPhones),
          JSON.stringify(baselineMap && typeof baselineMap === "object" ? baselineMap : {}),
          finalStatus,
          JSON.stringify(mergedConfig),
        ]
      );
    }

    return NextResponse.json(
      startError ? { ...finalCampaign, startError } : finalCampaign,
      { status: 201 }
    );
  } catch (error: any) {
    const code = typeof error?.status === "number" ? error.status : 500;
    return NextResponse.json(
      { error: error?.message || "Не удалось запустить рассылку" },
      { status: code }
    );
  }
}
