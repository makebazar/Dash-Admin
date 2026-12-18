import { NextResponse } from "next/server";
import { query } from "@/db";
import { ChatAccessError, getChatMemberContext } from "@/lib/chat-server";
import { ensureMarketingSnapshotsTable } from "@/lib/marketing-db";
import { dashChatFetch } from "@/lib/dashchat";
import { extractFirstName } from "@/lib/guest-name";

export const dynamic = "force-dynamic";

function normalize10(raw: string): string {
  return String(raw || "").replace(/\D/g, "").slice(-10);
}

const STATUS_RU: Record<string, string> = {
  active: "Активный постоянник",
  cooling: "Остывающий",
  churned: "Давно не был",
  newbie: "Новичок",
};

const TIME_RU: Record<string, string> = {
  morning: "Утро",
  day: "День",
  evening: "Вечер",
  night: "Ночь",
};

function formatClubProfileNote(g: any): string {
  const parts: string[] = [];
  if (g?.isWhale || g?.valueCategory === "diamond") parts.push("VIP-гость");
  else if (g?.status && STATUS_RU[g.status]) parts.push(STATUS_RU[g.status]);

  if (g?.favoriteZone && g.favoriteZone !== "Не определена") {
    parts.push(
      `Любимая зона: ${g.favoriteZone}${g.favoriteSeat ? ` (ПК: ${g.favoriteSeat})` : ""}`
    );
  }
  const balMain = Math.round(Number(g?.balance) || 0);
  const balBonus = Math.round(Number(g?.bonusBalance) || 0);
  if (balMain > 0 || balBonus > 0) {
    parts.push(`Баланс: ${balMain} ₽${balBonus > 0 ? ` + ${balBonus} б.` : ""}`);
  }
  if (Number(g?.visits) > 0) {
    parts.push(`Визитов: ${g.visits}`);
  }
  if (g?.favoriteTariff) {
    parts.push(`Тариф: ${g.favoriteTariff}`);
  }
  if (g?.preferredTime && TIME_RU[g.preferredTime]) {
    parts.push(`Обычно ходит: ${TIME_RU[g.preferredTime]}`);
  }
  return parts.length > 0 ? `[Клубная CRM] ${parts.join(" | ")}` : "";
}

/**
 * Looks up a guest's club profile from the latest saved marketing snapshot by phone.
 * Used in Guest Chat sidebar for both Owners and Admins on shift.
 */
export async function GET(
  request: Request,
  { params }: { params: Promise<{ clubId: string }> }
) {
  try {
    const { clubId } = await params;
    await getChatMemberContext(clubId);
    await ensureMarketingSnapshotsTable();

    const { searchParams } = new URL(request.url);
    const phoneNorm = normalize10(searchParams.get("phone") || "");
    if (phoneNorm.length < 10) {
      return NextResponse.json({ found: false, isExcluded: false, profile: null });
    }

    const [res, exclRes] = await Promise.all([
      query(
        `SELECT id, name, period_start, period_end, created_at, guests_data
         FROM marketing_snapshots
         WHERE club_id = $1
         ORDER BY created_at DESC
         LIMIT 1`,
        [clubId]
      ),
      query(
        `SELECT 1 FROM marketing_excluded_phones WHERE club_id = $1 AND phone = $2 LIMIT 1`,
        [clubId, phoneNorm]
      ),
    ]);

    const isExcluded = (exclRes.rows?.length || 0) > 0;
    const snap = res.rows[0];
    if (!snap || !Array.isArray(snap.guests_data)) {
      return NextResponse.json({ found: false, isExcluded, profile: null });
    }

    const match = snap.guests_data.find((g: any) => normalize10(g?.phone) === phoneNorm);
    if (!match) {
      return NextResponse.json({
        found: false,
        isExcluded,
        profile: null,
        snapshotName: snap.name,
      });
    }

    // Best-effort sync of club profile into DashChat contact.notes so AI knows favorite zone/PC/balance
    const note = formatClubProfileNote(match);
    if (note) {
      const cleanName = extractFirstName(match?.name);
      dashChatFetch(clubId, "/api/contacts/import", {
        method: "POST",
        body: {
          contacts: [
            {
              phone: `+7${phoneNorm}`,
              ...(cleanName ? { name: cleanName } : {}),
              notes: note,
            },
          ],
        },
      }).catch(() => {});
    }

    return NextResponse.json({
      found: true,
      isExcluded,
      snapshotName: snap.name,
      snapshotDate: snap.created_at,
      profile: match,
    });
  } catch (error: any) {
    if (error instanceof ChatAccessError) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }
    const code = typeof error?.status === "number" ? error.status : 500;
    return NextResponse.json(
      { error: error?.message || "Failed to load guest card" },
      { status: code }
    );
  }
}
