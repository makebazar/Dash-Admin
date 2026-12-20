import { NextResponse } from "next/server";
import { getClient, query } from "@/db";
import { cookies } from "next/headers";

export async function POST(
  request: Request,
  { params }: { params: Promise<{ clubId: string }> },
) {
  const { clubId } = await params;
  const { playerId, ruleId } = await request.json();
  let userId;
  try {
    const { requireClubApiAccess } = await import("@/lib/club-api-access");
    userId = await requireClubApiAccess(clubId);
  } catch (e: any) {
    return NextResponse.json({ error: e.message || "Forbidden" }, { status: e.status || 403 });
  }

  const { isClubAutoPromoAccrualEnabled, isClubOwner } = await import("@/lib/marketing-db");
  const [autoAccrual, owner] = await Promise.all([
    isClubAutoPromoAccrualEnabled(clubId),
    isClubOwner(clubId, String(userId)),
  ]);
  if (autoAccrual.enabled && !owner) {
    return NextResponse.json(
      { error: "Ручное начисление отключено: билеты начисляются автоматически. Сотрудникам доступна только выдача призов." },
      { status: 403 },
    );
  }

  const client = await getClient();
  try {
    await client.query("BEGIN");

    // 1. Get promo settings to find the rule
    const clubRes = await client.query(
      `SELECT promo_settings, timezone FROM clubs WHERE id = $1`,
      [clubId],
    );
    const settings = clubRes.rows[0]?.promo_settings || {};
    const timezone = clubRes.rows[0]?.timezone || "Europe/Moscow";
    const rules = settings.service_rules || [];
    const rule = rules.find((r: any) => r.id === ruleId);

    if (!rule) {
      throw new Error("Правило не найдено");
    }

    // 2. Validate day and time in club's timezone
    let clubTime: { day: number; time: number } | null = null;
    try {
      const formatter = new Intl.DateTimeFormat("en-US", {
        timeZone: timezone,
        hour: "numeric",
        minute: "numeric",
        hour12: false,
        weekday: "short",
      });
      const parts = formatter.formatToParts(new Date());
      const hour = parseInt(parts.find((p) => p.type === "hour")?.value || "0");
      const minute = parseInt(
        parts.find((p) => p.type === "minute")?.value || "0",
      );
      const weekdayStr = parts.find((p) => p.type === "weekday")?.value;
      const weekdays = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
      clubTime = {
        day: weekdays.indexOf(weekdayStr || ""),
        time: hour * 100 + minute,
      };
    } catch (e) {
      console.error("Failed to calculate club time for validation", e);
    }

    if (clubTime) {
      const isDayValid = rule.days.includes(clubTime.day);
      const [startH, startM] = rule.time_start.split(":").map(Number);
      const [endH, endM] = rule.time_end.split(":").map(Number);
      const startTime = startH * 100 + startM;
      const endTime = endH * 100 + endM;

      let isTimeValid = false;
      if (startTime <= endTime) {
        isTimeValid = clubTime.time >= startTime && clubTime.time <= endTime;
      } else {
        isTimeValid = clubTime.time >= startTime || clubTime.time <= endTime;
      }

      if (!isDayValid || !isTimeValid) {
        console.warn(
          `Manual service award outside of schedule: ${rule.name} (Club: ${clubId}, Admin: ${userId})`,
        );
        // We allow manual issuance even if off-schedule, but we could add more logic here if needed.
      }
    }

    // 3. Log in promo_history
    const historyRes = await client.query(
      `INSERT INTO promo_history (player_id, club_id, game_type, result_data)
         VALUES ($1, $2, 'SERVICE_AWARD', $3) RETURNING id`,
      [
        playerId,
        clubId,
        JSON.stringify({
          rule_id: rule.id,
          rule_name: rule.name,
          tickets: rule.tickets,
          processed_by: userId,
        }),
      ],
    );
    const historyId = historyRes.rows[0]?.id;

    // 4. Issue tickets
    await client.query(
      `INSERT INTO promo_tickets (player_id, club_id, status, source, expires_at, history_id)
          SELECT $1, $2, 'available', 'service_award', NULL, $3
          FROM generate_series(1, $4)`,
      [playerId, clubId, historyId, rule.tickets],
    );

    // 5. Process Loyalty Package Progress
    const { processPackagePurchase } = await import("@/lib/promo-packages");
    await processPackagePurchase(client, clubId, playerId, [
      { service_id: String(rule.id), quantity: 1 },
    ]);

    await client.query("COMMIT");

    // Notify updates
    await query(`SELECT pg_notify('promo_queue_updates', $1)`, [clubId]);

    return NextResponse.json({ success: true });
  } catch (error: any) {
    await client.query("ROLLBACK");
    console.error("Issue Service Tickets Error:", error);
    return NextResponse.json({ error: error.message }, { status: 400 });
  } finally {
    client.release();
  }
}
