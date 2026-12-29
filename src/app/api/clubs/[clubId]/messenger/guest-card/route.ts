import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { query } from "@/db";
import { ChatAccessError, getChatMemberContext } from "@/lib/chat-server";
import { ensureMarketingSnapshotsTable } from "@/lib/marketing-db";
import {
  dashChatFetch,
  extractNameFromMemory,
  extractRussianPhones10,
  getDashChatMasterSecret,
  isPlaceholderContactName,
  syncDashChatContact,
} from "@/lib/dashchat";
import { extractFirstName } from "@/lib/guest-name";
import { formatClubProfileNote } from "@/lib/guest-crm-note";
import { fetchLiveBookingsForClub } from "@/lib/langame-mcp";

export const dynamic = "force-dynamic";

function normalize10(raw: string): string {
  return String(raw || "").replace(/\D/g, "").slice(-10);
}

function hasValidMasterSecret(request: Request): boolean {
  const expected = getDashChatMasterSecret();
  const provided = (request.headers.get("x-master-secret") || "").trim();
  if (!expected || !provided) return false;
  const a = Buffer.from(provided);
  const b = Buffer.from(expected);
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

/**
 * Looks up a guest's club profile from the latest saved marketing snapshot by phone,
 * enriched with live on-demand LANGAME bookings (60s cache) unless skipLiveBookings=1.
 * Callable by DashAdmin UI (session) or DashChat AI (X-Master-Secret, DB-only).
 */
export async function GET(
  request: Request,
  { params }: { params: Promise<{ clubId: string }> }
) {
  try {
    const { clubId } = await params;
    const isServerToServer = hasValidMasterSecret(request);
    if (!isServerToServer) {
      await getChatMemberContext(clubId);
    }
    await ensureMarketingSnapshotsTable();

    const { searchParams } = new URL(request.url);
    const skipLiveBookings = searchParams.get("skipLiveBookings") === "1" || isServerToServer;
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
      skipLiveBookings
        ? Promise.resolve(null)
        : fetchLiveBookingsForClub(clubId, resolvedPhone10).catch(() => null),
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

    if (!isServerToServer) {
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
    }

    return NextResponse.json({
      found: true,
      isExcluded,
      linkedFromChat,
      linkedPhone: linkedFromChat ? `+7${resolvedPhone10}` : undefined,
      linkedName: shouldUpdateName ? cleanName : undefined,
      note: note || undefined,
      cleanName: cleanName || undefined,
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

/**
 * Manually links a DashChat contact (e.g., Telegram account without phone) to a guest's
 * Russian mobile phone by saving `Телефон: +7XXXXXXXXXX` in contact.aiMemory and syncing
 * club CRM notes/name from the latest marketing snapshot.
 * Does NOT overwrite contact.phone so multiple accounts of the same guest remain separate
 * transport contacts while grouping together in the UI.
 */
export async function POST(
  request: Request,
  { params }: { params: Promise<{ clubId: string }> }
) {
  try {
    const { clubId } = await params;
    await getChatMemberContext(clubId);
    await ensureMarketingSnapshotsTable();

    const body = await request.json().catch(() => ({}));
    const contactId = String(body?.contactId || "").trim();
    const rawPhone = String(body?.phone || "").trim();
    const contactName = String(body?.contactName || "").trim();
    const existingAiMemory: string[] = Array.isArray(body?.existingAiMemory)
      ? body.existingAiMemory.map(String)
      : [];
    const existingTags: string[] = Array.isArray(body?.existingTags)
      ? body.existingTags.map(String)
      : [];

    if (!contactId) {
      return NextResponse.json({ error: "Не указан contactId" }, { status: 400 });
    }

    const phones = extractRussianPhones10(rawPhone);
    const phone10 = phones[0];
    if (!phone10) {
      return NextResponse.json(
        { error: "Укажите корректный мобильный номер РФ (например +7 999 123-45-67)" },
        { status: 400 }
      );
    }

    const linkedPhone = `+7${phone10}`;
    const nextAiMemory = [
      ...existingAiMemory.filter((line) => !/^(?:телефон|номер|тел)\s*:/i.test(line.trim())),
      `Телефон: ${linkedPhone}`,
    ];
    const nextTags = existingTags.filter((t) => t !== "unverified-phone");

    const [snapRes, exclRes] = await Promise.all([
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
        [clubId, phone10]
      ),
    ]);

    const snap = snapRes.rows[0];
    const guestsData: any[] = Array.isArray(snap?.guests_data) ? snap.guests_data : [];
    const match = guestsData.find((g: any) => normalize10(g?.phone) === phone10) || null;

    const note = match ? formatClubProfileNote(match) : "";
    const cleanName = extractFirstName(match?.name) || extractNameFromMemory(nextAiMemory);
    const shouldUpdateName = Boolean(cleanName && isPlaceholderContactName(contactName));

    const patchBody: Record<string, unknown> = {
      aiMemory: nextAiMemory,
      tags: nextTags,
    };
    if (note) patchBody.notes = note;
    if (shouldUpdateName && cleanName) patchBody.name = cleanName;

    await dashChatFetch(clubId, `/api/contacts/${encodeURIComponent(contactId)}`, {
      method: "PATCH",
      body: patchBody,
      timeoutMs: 12_000,
    });

    return NextResponse.json({
      ok: true,
      found: Boolean(match),
      isExcluded: (exclRes.rows?.length || 0) > 0,
      linkedPhone,
      linkedName: shouldUpdateName ? cleanName : undefined,
      aiMemory: nextAiMemory,
      tags: nextTags,
      snapshotName: snap?.name,
      profile: match,
    });
  } catch (error: any) {
    if (error instanceof ChatAccessError) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }
    const code = typeof error?.status === "number" ? error.status : 500;
    return NextResponse.json(
      { error: error?.message || "Не удалось привязать номер" },
      { status: code }
    );
  }
}

