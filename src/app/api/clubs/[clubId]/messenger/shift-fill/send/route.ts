import { NextResponse } from "next/server";
import { query } from "@/db";
import { ChatAccessError, getChatMemberContext } from "@/lib/chat-server";
import {
  ensureMarketingSnapshotsTable,
  getClubShiftFillSettings,
} from "@/lib/marketing-db";
import { dashChatFetch } from "@/lib/dashchat";
import { decodeGuestPhoneToken } from "@/lib/shift-fill-token";
import { applyGuestNameToTemplate, extractFirstName } from "@/lib/guest-name";

export const dynamic = "force-dynamic";

function norm10(raw: unknown): string {
  return String(raw || "").replace(/\D/g, "").slice(-10);
}

function calcBalanceCategory(totalBal: number): string {
  if (totalBal >= 500) return "более 500 ₽";
  if (totalBal >= 300) return "более 300 ₽";
  if (totalBal >= 100) return "более 100 ₽";
  return `${Math.round(totalBal)} ₽`;
}

function renderInviteText(template: string, g: any): string {
  const totalBal = Math.round((Number(g?.balance) || 0) + (Number(g?.bonusBalance) || 0));
  const withName = applyGuestNameToTemplate(template, g?.name);
  const favZone = String(g?.favoriteZone || "").trim();
  let matchedSeat = String(g?.favoriteSeat || "").trim();
  if (favZone && Array.isArray(g?.topSeatsDetailed) && g.topSeatsDetailed.length > 0) {
    const inZone = g.topSeatsDetailed.find(
      (s: any) => s?.zone && String(s.zone).toLowerCase() === favZone.toLowerCase()
    );
    if (inZone?.seat) {
      matchedSeat = String(inZone.seat);
    } else if (
      /буткемп|стандарт|vip|вип|solo|соло|duo|дуо/i.test(favZone) &&
      /^ps\b/i.test(matchedSeat)
    ) {
      matchedSeat = "любимом ПК";
    }
  }
  return withName
    .replace(/\{Любимая_Зона\}/g, favZone || "зале")
    .replace(/\{Любимый_ПК\}/g, matchedSeat || "любимом ПК")
    .replace(/\{Любимый_Тариф\}/g, g?.favoriteTariff || "игровом тарифе")
    .replace(/\{Категория_Баланса\}/g, calcBalanceCategory(totalBal))
    .replace(/\{Общий_Баланс\}/g, `${totalBal} ₽`);
}

export async function POST(
  request: Request,
  { params }: { params: Promise<{ clubId: string }> }
) {
  try {
    const { clubId } = await params;
    const ctx = await getChatMemberContext(clubId);
    await ensureMarketingSnapshotsTable();

    const settings = await getClubShiftFillSettings(clubId);
    const isAdminPrivileged = ctx.isOwner || ctx.isManager;

    if (!settings.enabled && !isAdminPrivileged) {
      return NextResponse.json(
        { error: "Приглашения отключены владельцем в настройках Маркетинга" },
        { status: 403 }
      );
    }

    const body = await request.json().catch(() => ({}));
    const guestTokens: string[] = Array.isArray(body?.guestTokens) ? body.guestTokens : [];
    const templateId = String(body?.templateId || "");
    const customText = String(body?.customText || "").trim();
    const zoneLabel = String(body?.zoneLabel || "").trim();
    const rawChannelMode = String(body?.channelMode || "AUTO").toUpperCase();
    const channelMode: "AUTO" | "TELEGRAM" | "WHATSAPP" | "MAX" =
      rawChannelMode === "TELEGRAM" || rawChannelMode === "WHATSAPP" || rawChannelMode === "MAX"
        ? rawChannelMode
        : "AUTO";

    if (guestTokens.length === 0) {
      return NextResponse.json({ error: "Выберите хотя бы одного гостя" }, { status: 400 });
    }

    if (!isAdminPrivileged && guestTokens.length > settings.maxBatchSize) {
      return NextResponse.json(
        { error: `Максимум ${settings.maxBatchSize} гостей за одну отправку` },
        { status: 400 }
      );
    }

    // Check employee daily quota
    const empTodayRes = await query(
      `SELECT COUNT(*)::int as cnt
       FROM marketing_shift_invites
       WHERE club_id = $1
         AND employee_user_id = $2
         AND created_at >= date_trunc('day', NOW())`,
      [clubId, ctx.userId]
    );
    const sentToday = Number(empTodayRes.rows[0]?.cnt || 0);
    if (!isAdminPrivileged && sentToday + guestTokens.length > settings.dailyLimitPerEmployee) {
      const left = Math.max(0, settings.dailyLimitPerEmployee - sentToday);
      return NextResponse.json(
        {
          error: `Превышен дневной лимит смены (${settings.dailyLimitPerEmployee}). Осталось сегодня: ${left}`,
        },
        { status: 429 }
      );
    }

    // Resolve template (enforce approved templates for employees unless allowCustomText is on)
    const chosenTpl =
      settings.templates.find((t) => t.id === templateId) || settings.templates[0];
    const finalTemplateText =
      (isAdminPrivileged || settings.allowCustomText) && customText
        ? customText
        : chosenTpl?.text || "";
    const templateTitle = chosenTpl?.title || "Приглашение на смену";

    if (!finalTemplateText) {
      return NextResponse.json({ error: "Не выбран шаблон сообщения" }, { status: 400 });
    }

    // Decode opaque tokens to real 10-digit phones on the server
    const decodedPhones = Array.from(
      new Set(
        guestTokens
          .map((t) => decodeGuestPhoneToken(clubId, t))
          .filter((p): p is string => Boolean(p))
      )
    );
    if (decodedPhones.length === 0) {
      return NextResponse.json({ error: "Некорректные данные гостей" }, { status: 400 });
    }

    // Server-side re-check of cooldown (prevents race conditions between two admins)
    const cooldownSet = new Set<string>();
    if (settings.guestCooldownDays > 0) {
      const [invRes, campRes] = await Promise.all([
        query(
          `SELECT DISTINCT phone
           FROM marketing_shift_invites
           WHERE club_id = $1
             AND created_at >= NOW() - ($2 || ' days')::interval`,
          [clubId, settings.guestCooldownDays]
        ),
        query(
          `SELECT target_phones
           FROM marketing_campaigns
           WHERE club_id = $1
             AND created_at >= NOW() - ($2 || ' days')::interval`,
          [clubId, settings.guestCooldownDays]
        ),
      ]);
      for (const r of invRes.rows) cooldownSet.add(norm10(r.phone));
      for (const r of campRes.rows) {
        if (Array.isArray(r.target_phones)) {
          for (const tp of r.target_phones) cooldownSet.add(norm10(tp));
        }
      }
    }

    const eligiblePhones = decodedPhones.filter((p) => !cooldownSet.has(p));
    if (eligiblePhones.length === 0) {
      return NextResponse.json(
        { error: "Этим гостям уже писали недавно (сработал кулдаун анти-спама)" },
        { status: 409 }
      );
    }

    // Look up guest profiles from latest snapshot for personalization & attribution baseline
    const snapRes = await query(
      `SELECT guests_data
       FROM marketing_snapshots
       WHERE club_id = $1
       ORDER BY created_at DESC
       LIMIT 1`,
      [clubId]
    );
    const profileMap = new Map<string, any>();
    const snapGuests = snapRes.rows[0]?.guests_data;
    if (Array.isArray(snapGuests)) {
      for (const g of snapGuests) {
        const p = norm10(g?.phone);
        if (p.length === 10) profileMap.set(p, g);
      }
    }

    const recipients = eligiblePhones.map((p10) => {
      const g = profileMap.get(p10) || {};
      const cleanName = extractFirstName(g.name);
      return {
        phone: `7${p10}`,
        name: cleanName || g.name || undefined,
        text: renderInviteText(finalTemplateText, g),
      };
    });

    // Best-effort sync of full club CRM notes so AI already knows each guest's zones/PCs/balance/habits without overwriting rich data
    const { formatClubProfileNote } = await import("@/lib/guest-crm-note");
    const crmContacts = eligiblePhones
      .map((p10) => {
        const g = profileMap.get(p10);
        if (!g) return null;
        const note = formatClubProfileNote(g);
        if (!note) return null;
        const cleanName = extractFirstName(g.name);
        return {
          phone: `+7${p10}`,
          ...(cleanName ? { name: cleanName } : {}),
          notes: note,
        };
      })
      .filter(Boolean);

    if (crmContacts.length > 0) {
      await dashChatFetch(clubId, "/api/contacts/import", {
        method: "POST",
        body: { contacts: crmContacts },
      }).catch(() => {});
    }

    const baselineMap: Record<string, { spent: number; visits: number; lastAuth: string | null }> = {};
    for (const p10 of eligiblePhones) {
      const g = profileMap.get(p10) || {};
      baselineMap[p10] = {
        spent: Math.round(Number(g.totalSpent || 0)),
        visits: Number(g.visits || 0),
        lastAuth: g.lastAuth ? String(g.lastAuth) : null,
      };
    }

    const campName = `Заполнение зала (${ctx.fullName}${zoneLabel ? ` · ${zoneLabel}` : ""})`;

    const resolvedChannelPriority =
      channelMode === "AUTO"
        ? settings.channelPriority && settings.channelPriority.length > 0
          ? settings.channelPriority
          : ["TELEGRAM", "WHATSAPP", "MAX"]
        : [channelMode];

    const created = await dashChatFetch<any>(clubId, "/api/campaigns", {
      method: "POST",
      body: {
        name: campName,
        template: finalTemplateText,
        useAiRewrite: settings.useAiRewrite,
        aiRewritePrompt: settings.aiRewritePrompt,
        channelPriority: resolvedChannelPriority,
        quietHoursEnabled: false,
        delayMinSec: 20,
        delayMaxSec: 45,
        recipients,
      },
    });

    if (created?.id) {
      try {
        await dashChatFetch(clubId, `/api/campaigns/${created.id}/start`, {
          method: "POST",
        });
      } catch (startErr) {
        await dashChatFetch(clubId, `/api/campaigns/${created.id}`, {
          method: "DELETE",
        }).catch(() => {});
        throw startErr;
      }
    }

    // Record per-guest shift invites (for cooldown + employee KPI)
    for (let i = 0; i < eligiblePhones.length; i++) {
      const p10 = eligiblePhones[i];
      const g = profileMap.get(p10) || {};
      await query(
        `INSERT INTO marketing_shift_invites
          (club_id, employee_user_id, employee_name, phone, guest_name, zone, seat, template_title, message_text)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
        [
          clubId,
          ctx.userId,
          ctx.fullName,
          p10,
          g.name || "",
          zoneLabel || g.favoriteZone || "",
          g.favoriteSeat || "",
          templateTitle,
          recipients[i]?.text || finalTemplateText,
        ]
      );
    }

    // Also record in marketing_campaigns so Сквозная аналитика tracks return & revenue!
    await query(
      `INSERT INTO marketing_campaigns
        (club_id, dashchat_campaign_id, name, channel, segment_label, template, target_phones, baseline_map, sent_count, replied_count)
       VALUES ($1, $2, $3, 'shift_fill', $4, $5, $6::jsonb, $7::jsonb, 0, 0)`,
      [
        clubId,
        created?.id || null,
        campName,
        `Админ: ${ctx.fullName} · ${templateTitle}`,
        finalTemplateText,
        JSON.stringify(eligiblePhones),
        JSON.stringify(baselineMap),
      ]
    );

    return NextResponse.json({
      ok: true,
      sent: eligiblePhones.length,
      skippedCooldown: decodedPhones.length - eligiblePhones.length,
      campaignId: created?.id || null,
    });
  } catch (error: any) {
    if (error instanceof ChatAccessError) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }
    const code = typeof error?.status === "number" ? error.status : 500;
    return NextResponse.json(
      { error: error?.message || "Не удалось отправить приглашения" },
      { status: code }
    );
  }
}
