import { NextResponse } from "next/server";
import { query } from "@/db";
import { ChatAccessError, getChatMemberContext } from "@/lib/chat-server";
import {
  ensureMarketingSnapshotsTable,
  getClubShiftFillSettings,
} from "@/lib/marketing-db";
import { dashChatFetch } from "@/lib/dashchat";
import { encodeGuestPhoneToken, maskPhone10 } from "@/lib/shift-fill-token";
import { extractFirstName } from "@/lib/guest-name";

export const dynamic = "force-dynamic";

function norm10(raw: unknown): string {
  return String(raw || "").replace(/\D/g, "").slice(-10);
}

const WEEKEND_DAYS = new Set(["Пятница", "Суббота", "Воскресенье"]);
const WEEKDAY_DAYS = new Set(["Понедельник", "Вторник", "Среда", "Четверг"]);

export async function GET(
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
      return NextResponse.json({
        enabled: false,
        error: "Инструмент «Заполнить зал» отключён владельцем в настройках Маркетинга.",
        candidates: [],
      });
    }

    const { searchParams } = new URL(request.url);
    const searchQuery = (searchParams.get("q") || "").trim().toLowerCase();
    const searchDigits = searchQuery.replace(/\D/g, "");
    const zoneFilter = (searchParams.get("zone") || "all").trim();
    const seatFilter = (searchParams.get("seat") || "").trim().toLowerCase();
    const dayFilter = (searchParams.get("day") || "all").trim();
    const timeFilter = (searchParams.get("time") || "all").trim();
    const audience = (searchParams.get("audience") || "all").trim();
    const strictDay = searchParams.get("strictDay") === "true";
    const strictTime = searchParams.get("strictTime") === "true";

    // 1. Load latest snapshot + blacklist + employee today count + cooldown phones
    const [snapRes, exclRes, empTodayRes, recentInvitesRes, recentCampsRes] = await Promise.all([
      query(
        `SELECT id, name, created_at, guests_data
         FROM marketing_snapshots
         WHERE club_id = $1
         ORDER BY created_at DESC
         LIMIT 1`,
        [clubId]
      ),
      query(`SELECT phone FROM marketing_excluded_phones WHERE club_id = $1`, [clubId]),
      query(
        `SELECT COUNT(*)::int as cnt
         FROM marketing_shift_invites
         WHERE club_id = $1
           AND employee_user_id = $2
           AND created_at >= date_trunc('day', NOW())`,
        [clubId, ctx.userId]
      ),
      settings.guestCooldownDays > 0
        ? query(
            `SELECT DISTINCT phone
             FROM marketing_shift_invites
             WHERE club_id = $1
               AND created_at >= NOW() - ($2 || ' days')::interval`,
            [clubId, settings.guestCooldownDays]
          )
        : Promise.resolve({ rows: [] as any[] }),
      settings.guestCooldownDays > 0
        ? query(
            `SELECT target_phones
             FROM marketing_campaigns
             WHERE club_id = $1
               AND created_at >= NOW() - ($2 || ' days')::interval`,
            [clubId, settings.guestCooldownDays]
          )
        : Promise.resolve({ rows: [] as any[] }),
    ]);

    const sentTodayByEmployee = Number(empTodayRes.rows[0]?.cnt || 0);
    const remainingToday = isAdminPrivileged
      ? 999
      : Math.max(0, settings.dailyLimitPerEmployee - sentTodayByEmployee);

    const snap = snapRes.rows[0];
    if (!snap || !Array.isArray(snap.guests_data)) {
      return NextResponse.json({
        enabled: settings.enabled,
        snapshotName: null,
        availableZones: [],
        candidates: [],
        totalMatched: 0,
        cooldownSkipped: 0,
        sentTodayByEmployee,
        dailyLimitPerEmployee: settings.dailyLimitPerEmployee,
        remainingToday,
        settings,
        canEditText: isAdminPrivileged || settings.allowCustomText,
        hidePhones: !isAdminPrivileged && settings.hidePhonesFromEmployees,
      });
    }

    const excludedSet = new Set<string>(exclRes.rows.map((r: any) => norm10(r.phone)));
    const cooldownSet = new Set<string>();
    for (const r of recentInvitesRes.rows || []) {
      const p = norm10(r.phone);
      if (p.length === 10) cooldownSet.add(p);
    }
    for (const r of recentCampsRes.rows || []) {
      if (Array.isArray(r.target_phones)) {
        for (const tp of r.target_phones) {
          const p = norm10(tp);
          if (p.length === 10) cooldownSet.add(p);
        }
      }
    }

    // Best-effort DashChat contacts for messenger availability badges
    const messengerMap = new Map<
      string,
      { tg: boolean | null; wa: boolean | null; max: boolean | null }
    >();
    try {
      const dcList = await dashChatFetch<any[]>(clubId, "/api/contacts");
      if (Array.isArray(dcList)) {
        for (const c of dcList) {
          const p = norm10(c?.phone);
          if (p.length === 10) {
            messengerMap.set(p, {
              tg: c.hasTelegram ?? null,
              wa: c.hasWhatsApp ?? null,
              max: c.hasMax ?? null,
            });
          }
        }
      }
    } catch {
      // DashChat may not be connected yet
    }

    const zonesSet = new Set<string>();
    let cooldownSkipped = 0;

    interface ScoredCandidate {
      guestToken: string;
      name: string;
      firstName: string | null;
      phoneDisplay: string;
      status: string;
      isWhale: boolean;
      valueCategory: string;
      favoriteZone: string;
      favoriteSeat: string;
      favoriteTariff: string;
      preferredTime: string;
      favoriteDay: string;
      topZones: Array<{ zone: string; hours: number; sessions: number }>;
      topSeatsDetailed: Array<{ seat: string; zone?: string; count: number }>;
      topDays: string[];
      daysSince: number | null;
      lastVisitDate: string | null;
      visits: number;
      playedHours: number;
      totalSpent: number;
      avgCheck: number;
      balanceMain: number;
      balanceBonus: number;
      balanceTotal: number;
      hasTelegram: boolean | null;
      hasWhatsApp: boolean | null;
      hasMax: boolean | null;
      matchScore: number;
      matchReasons: string[];
      onCooldown: boolean;
      _spent: number;
    }

    const scored: ScoredCandidate[] = [];
    const hidePhones = !isAdminPrivileged && settings.hidePhonesFromEmployees;

    for (const g of snap.guests_data as any[]) {
      if (g?.favoriteZone && g.favoriteZone !== "Не определена") {
        zonesSet.add(g.favoriteZone);
      }
      if (Array.isArray(g?.topZones)) {
        for (const tz of g.topZones) {
          if (tz?.zone && tz.zone !== "Не определена") zonesSet.add(tz.zone);
        }
      }

      const p10 = norm10(g?.phone);
      if (p10.length !== 10 || excludedSet.has(p10)) continue;

      // Explicit guest search (name, surname, phone digits, or favorite PC/zone)
      if (searchQuery) {
        const nameLow = String(g?.name || "").toLowerCase();
        const seatLow = String(g?.favoriteSeat || "").toLowerCase();
        const zoneLow = String(g?.favoriteZone || "").toLowerCase();
        const matchesName = nameLow.includes(searchQuery);
        const matchesPhone = searchDigits.length >= 2 && p10.includes(searchDigits);
        const matchesSeatOrZone = seatLow.includes(searchQuery) || zoneLow.includes(searchQuery);
        if (!matchesName && !matchesPhone && !matchesSeatOrZone) continue;
      }

      const isOnCooldown = cooldownSet.has(p10);
      if (isOnCooldown && !searchQuery) {
        cooldownSkipped++;
        continue;
      }

      const ms = messengerMap.get(p10) || { tg: null, wa: null, max: null };
      const hasAnyMessenger = Boolean(ms.tg || ms.wa || ms.max);
      if (settings.onlyVerifiedMessengers && !hasAnyMessenger && !searchQuery) continue;

      // Audience filter
      const visits = Number(g.visits || 0);
      const daysSince = g.daysSince !== undefined && g.daysSince !== null ? Number(g.daysSince) : null;
      const totalSpent = Number(g.totalSpent || 0);
      const balanceMain = Math.round(Number(g.balance) || 0);
      const balanceBonus = Math.round(Number(g.bonusBalance) || 0);
      const balanceTotal = balanceMain + balanceBonus;
      const isWhale = Boolean(g.isWhale || g.valueCategory === "diamond");
      const isBonusHeavy = g.valueCategory === "bonus_heavy";

      if (audience === "hot" && (daysSince === null || daysSince > 7)) continue;
      if (audience === "cooling" && (daysSince === null || daysSince < 7 || daysSince > 21)) continue;
      if (audience === "returning") {
        if (daysSince === null || daysSince < 21 || daysSince > 60 || isBonusHeavy) continue;
      }
      if (audience === "vip" && !isWhale && totalSpent < 5000) continue;
      if (audience === "with_balance" && balanceTotal < 100) continue;
      if (audience === "regular" && (visits < 3 || g.status === "churned")) continue;
      if (audience === "newbie" && (visits < 1 || visits > 2)) continue;

      // Zone match (supports both primary favoriteZone and secondary topZones)
      let zoneScore = 0;
      const reasons: string[] = [];
      if (zoneFilter && zoneFilter !== "all") {
        const isPrimaryZone = g.favoriteZone === zoneFilter;
        const secondaryZone = Array.isArray(g.topZones)
          ? g.topZones.find((z: any) => z?.zone === zoneFilter)
          : null;
        if (!isPrimaryZone && !secondaryZone) continue;
        if (isPrimaryZone) {
          zoneScore = 40;
          reasons.push(`Любимая зона: ${zoneFilter}`);
        } else {
          zoneScore = 22;
          reasons.push(`Играет в ${zoneFilter} (${secondaryZone.hours || secondaryZone.sessions}ч)`);
        }
      } else if (g.favoriteZone && g.favoriteZone !== "Не определена") {
        zoneScore = 15;
      }

      // PC / Seat filter
      let seatScore = 0;
      if (seatFilter) {
        const favSeatLow = String(g.favoriteSeat || "").toLowerCase();
        const topSeatsArr: string[] = Array.isArray(g.topSeats) ? g.topSeats : [];
        const matchPrimary = favSeatLow.includes(seatFilter);
        const matchTop = topSeatsArr.some((s) => String(s).toLowerCase().includes(seatFilter));
        if (!matchPrimary && !matchTop) continue;
        seatScore = matchPrimary ? 25 : 15;
        reasons.push(`Любимый ПК: ${g.favoriteSeat || topSeatsArr[0]}`);
      }

      // Day of week match
      let dayScore = 0;
      if (dayFilter && dayFilter !== "all") {
        const topDaysArr: string[] = Array.isArray(g.topDays) ? g.topDays : [];
        const isFavDay = g.favoriteDay === dayFilter;
        const inTopDays = topDaysArr.includes(dayFilter);
        const patternMatches =
          (WEEKEND_DAYS.has(dayFilter) && (g.dayPattern === "weekend" || g.dayPattern === "mixed")) ||
          (WEEKDAY_DAYS.has(dayFilter) && (g.dayPattern === "weekday" || g.dayPattern === "mixed"));

        if (strictDay && !isFavDay && !inTopDays) continue;

        if (isFavDay) {
          dayScore = 25;
          reasons.push(`Обычно играет в ${dayFilter}`);
        } else if (inTopDays) {
          dayScore = 16;
          reasons.push(`Часто бывает в ${dayFilter}`);
        } else if (patternMatches) {
          dayScore = 8;
        }
      }

      // Time of day match
      let timeScore = 0;
      if (timeFilter && timeFilter !== "all") {
        const isExactTime = g.preferredTime === timeFilter;
        const isNightOwlMatch = timeFilter === "night" && g.gamerPersona === "night_owl";
        if (strictTime && !isExactTime && !isNightOwlMatch) continue;

        if (isExactTime) {
          timeScore = 25;
          const tNames: Record<string, string> = {
            morning: "Утро",
            day: "День",
            evening: "Вечер",
            night: "Ночь",
          };
          reasons.push(`Любит: ${tNames[timeFilter] || timeFilter}`);
        } else if (isNightOwlMatch) {
          timeScore = 20;
          reasons.push("Ночник");
        }
      }

      // Quality & channel bonuses
      let bonusScore = 0;
      if (hasAnyMessenger) {
        bonusScore += 15;
        const chs = [ms.tg ? "TG" : null, ms.wa ? "WA" : null, ms.max ? "MAX" : null].filter(Boolean);
        reasons.push(`Есть ${chs.join("/")}`);
      }
      if (isWhale) {
        bonusScore += 10;
        reasons.push("VIP");
      }
      if (daysSince !== null && daysSince >= 5 && daysSince <= 35) {
        bonusScore += 10;
      }
      if (isBonusHeavy) {
        bonusScore -= 15;
      }

      const rawScore = zoneScore + seatScore + dayScore + timeScore + bonusScore;
      const matchScore = Math.max(10, Math.min(100, Math.round(rawScore)));

      const playedHours = Math.round((Number(g.playedHours) || 0) * 10) / 10;
      const avgCheck = visits > 0 ? Math.round(totalSpent / visits) : Math.round(totalSpent);

      const topZonesList = Array.isArray(g.topZones)
        ? g.topZones
            .filter((z: any) => z?.zone && z.zone !== "Не определена")
            .slice(0, 3)
            .map((z: any) => ({
              zone: String(z.zone),
              hours: Math.round((Number(z.hours) || 0) * 10) / 10,
              sessions: Number(z.sessions) || 0,
            }))
        : [];
      const topSeatsList = Array.isArray(g.topSeatsDetailed)
        ? g.topSeatsDetailed.slice(0, 3).map((s: any) => ({
            seat: String(s.seat || ""),
            zone: s.zone ? String(s.zone) : undefined,
            count: Number(s.count) || 0,
          }))
        : Array.isArray(g.topSeats)
          ? g.topSeats.slice(0, 3).map((s: any) => ({ seat: String(s), count: 0 }))
          : [];
      const topDaysList = Array.isArray(g.topDays)
        ? g.topDays.map((d: any) => String(d)).filter(Boolean).slice(0, 3)
        : g.favoriteDay
          ? [String(g.favoriteDay)]
          : [];

      scored.push({
        guestToken: encodeGuestPhoneToken(clubId, p10),
        name: g.name || "Гость",
        firstName: extractFirstName(g.name),
        phoneDisplay: hidePhones ? maskPhone10(p10) : `+7${p10}`,
        status: g.status || "unknown",
        isWhale,
        valueCategory: g.valueCategory || "standard",
        favoriteZone: g.favoriteZone || "",
        favoriteSeat: g.favoriteSeat || "",
        favoriteTariff: g.favoriteTariff || "",
        preferredTime: g.preferredTime || "",
        favoriteDay: g.favoriteDay || "",
        topZones: topZonesList,
        topSeatsDetailed: topSeatsList,
        topDays: topDaysList,
        daysSince,
        lastVisitDate: g.lastAuth ? String(g.lastAuth) : null,
        visits,
        playedHours,
        totalSpent: Math.round(totalSpent),
        avgCheck,
        balanceMain,
        balanceBonus,
        balanceTotal,
        hasTelegram: ms.tg,
        hasWhatsApp: ms.wa,
        hasMax: ms.max,
        matchScore,
        matchReasons: reasons.slice(0, 4),
        onCooldown: isOnCooldown,
        _spent: totalSpent,
      });
    }

    scored.sort((a, b) => b.matchScore - a.matchScore || b._spent - a._spent);

    const topCandidates = scored.slice(0, 30).map(({ _spent, ...rest }) => rest);

    return NextResponse.json({
      enabled: settings.enabled,
      snapshotName: snap.name,
      availableZones: Array.from(zonesSet).sort(),
      candidates: topCandidates,
      totalMatched: scored.length,
      cooldownSkipped,
      sentTodayByEmployee,
      dailyLimitPerEmployee: settings.dailyLimitPerEmployee,
      remainingToday,
      settings,
      canEditText: isAdminPrivileged || settings.allowCustomText,
      hidePhones,
    });
  } catch (error: any) {
    if (error instanceof ChatAccessError) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }
    const code = typeof error?.status === "number" ? error.status : 500;
    return NextResponse.json(
      { error: error?.message || "Не удалось подобрать гостей" },
      { status: code }
    );
  }
}
