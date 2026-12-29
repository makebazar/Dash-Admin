import { NextResponse } from "next/server";
import { query } from "@/db";
import { ChatAccessError, getChatMemberContext } from "@/lib/chat-server";
import { ensureMarketingSnapshotsTable } from "@/lib/marketing-db";
import {
  dashChatFetch,
  extractRussianPhones10,
  isPlaceholderContactName,
} from "@/lib/dashchat";
import { extractFirstName } from "@/lib/guest-name";
import { formatClubProfileNote } from "@/lib/guest-crm-note";
import { fetchLiveBookingsForClub } from "@/lib/langame-mcp";

export const dynamic = "force-dynamic";

function normalize10(raw: string): string {
  return String(raw || "").replace(/\D/g, "").slice(-10);
}

function extractNameFromMemory(aiMemory: string[]): string | null {
  for (const item of aiMemory) {
    const m = String(item || "").match(/^\s*имя\s*[:\-]\s*(.+)$/i);
    if (m?.[1]) {
      const clean = extractFirstName(m[1].trim());
      if (clean && !isPlaceholderContactName(clean)) return clean;
    }
  }
  return null;
}

async function syncDashChatContact(
  clubId: string,
  contactId: string,
  patch: { name?: string; notes?: string; phone?: string }
) {
  if (!contactId || Object.keys(patch).length === 0) return;
  try {
    await dashChatFetch(clubId, `/api/contacts/${encodeURIComponent(contactId)}`, {
      method: "PATCH",
      body: patch,
    });
  } catch {
    // If phone update collided with an existing contact (e.g. WA contact with same phone), retry without phone
    if (patch.phone) {
      const { phone: _drop, ...rest } = patch;
      if (Object.keys(rest).length > 0) {
        await dashChatFetch(clubId, `/api/contacts/${encodeURIComponent(contactId)}`, {
          method: "PATCH",
          body: rest,
        }).catch(() => {});
      }
    }
  }
}

/**
 * Looks up a guest's club profile from the latest saved marketing snapshot by phone,
 * enriched with live on-demand LANGAME bookings (60s cache).
 * For Telegram contacts without a real phone number, also scans aiMemory and recent
 * incoming chat messages for a Russian phone number and links the DashChat contact card.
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
    const rawPhone = searchParams.get("phone") || "";
    const contactId = (searchParams.get("contactId") || "").trim();
    const conversationId = (searchParams.get("conversationId") || "").trim();
    const contactName = (searchParams.get("contactName") || "").trim();
    const rawMemory = searchParams.get("aiMemory") || "";
    let aiMemory: string[] = [];
    if (rawMemory) {
      try {
        const parsed = JSON.parse(rawMemory);
        if (Array.isArray(parsed)) aiMemory = parsed.map(String);
      } catch {
        aiMemory = [rawMemory];
      }
    }

    const initialPhone10 = normalize10(rawPhone);
    const snapRes = await query(
      `SELECT id, name, period_start, period_end, created_at, guests_data
       FROM marketing_snapshots
       WHERE club_id = $1
       ORDER BY created_at DESC
       LIMIT 1`,
      [clubId]
    );

    const snap = snapRes.rows[0];
    const guestsData: any[] = Array.isArray(snap?.guests_data) ? snap.guests_data : [];

    // 1. Direct phone lookup
    let resolvedPhone10 = initialPhone10.length === 10 ? initialPhone10 : "";
    let rawMatch = resolvedPhone10
      ? guestsData.find((g: any) => normalize10(g?.phone) === resolvedPhone10)
      : null;
    let linkedFromChat = false;

    // 2. Fallback for Telegram chats without real phone: scan aiMemory & recent incoming messages
    if (!rawMatch && guestsData.length > 0 && (aiMemory.length > 0 || conversationId)) {
      const candidatePhones: string[] = [];
      for (const mem of aiMemory) {
        for (const p of extractRussianPhones10(mem)) {
          if (!candidatePhones.includes(p)) candidatePhones.push(p);
        }
      }
      if (candidatePhones.length === 0 && conversationId) {
        const msgs = await dashChatFetch<any[]>(
          clubId,
          `/api/conversations/${encodeURIComponent(conversationId)}/messages?limit=30`,
          { timeoutMs: 10_000 }
        ).catch(() => []);
        if (Array.isArray(msgs)) {
          const sortedDesc = [...msgs].sort(
            (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
          );
          for (const m of sortedDesc) {
            if (m?.direction !== "INCOMING") continue;
            for (const p of extractRussianPhones10(String(m?.body || ""))) {
              if (!candidatePhones.includes(p)) candidatePhones.push(p);
            }
          }
        }
      }
      for (const cand of candidatePhones) {
        const hit = guestsData.find((g: any) => normalize10(g?.phone) === cand);
        if (hit) {
          rawMatch = hit;
          resolvedPhone10 = cand;
          linkedFromChat = true;
          break;
        }
      }
    }

    // Even if guest is not in DB snapshot, sync real name from aiMemory if contact name is a nickname
    if (!rawMatch) {
      let syncedName: string | null = null;
      if (contactId && isPlaceholderContactName(contactName)) {
        const memName = extractNameFromMemory(aiMemory);
        if (memName) {
          syncedName = memName;
          syncDashChatContact(clubId, contactId, { name: memName }).catch(() => {});
        }
      }
      const exclRes =
        resolvedPhone10.length === 10
          ? await query(
              `SELECT 1 FROM marketing_excluded_phones WHERE club_id = $1 AND phone = $2 LIMIT 1`,
              [clubId, resolvedPhone10]
            )
          : { rows: [] };
      return NextResponse.json({
        found: false,
        isExcluded: (exclRes.rows?.length || 0) > 0,
        profile: null,
        snapshotName: snap?.name,
        ...(syncedName ? { linkedName: syncedName } : {}),
      });
    }

    const [exclRes, liveBookings] = await Promise.all([
      query(
        `SELECT 1 FROM marketing_excluded_phones WHERE club_id = $1 AND phone = $2 LIMIT 1`,
        [clubId, resolvedPhone10]
      ),
      fetchLiveBookingsForClub(clubId, resolvedPhone10).catch(() => null),
    ]);

    const isExcluded = (exclRes.rows?.length || 0) > 0;
    const match = liveBookings?.configured
      ? {
          ...rawMatch,
          activeBooking: liveBookings.guestBooking,
          noShowCount: liveBookings.guestNoShowCount || rawMatch.noShowCount || 0,
        }
      : rawMatch;

    // Sync club CRM card + clean real name into DashChat contact so AI knows guest's zone/PC/balance/booking
    const note = formatClubProfileNote(match);
    const cleanName = extractFirstName(match?.name) || extractNameFromMemory(aiMemory);
    const shouldUpdateName = Boolean(cleanName && isPlaceholderContactName(contactName));

    if (contactId) {
      const patch: { name?: string; notes?: string; phone?: string } = {};
      if (note) patch.notes = note;
      if (shouldUpdateName && cleanName) patch.name = cleanName;
      if (linkedFromChat && resolvedPhone10.length === 10) patch.phone = `+7${resolvedPhone10}`;
      syncDashChatContact(clubId, contactId, patch).catch(() => {});
    } else if (note) {
      dashChatFetch(clubId, "/api/contacts/import", {
        method: "POST",
        body: {
          contacts: [
            {
              phone: `+7${resolvedPhone10}`,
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
      linkedFromChat,
      linkedPhone: linkedFromChat ? `+7${resolvedPhone10}` : undefined,
      linkedName: shouldUpdateName ? cleanName : undefined,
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
