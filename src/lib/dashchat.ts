import { query } from "@/db";
import { extractFirstName } from "@/lib/guest-name";
import { formatClubProfileNote } from "@/lib/guest-crm-note";

let tableEnsured = false;

export async function ensureClubDashChatTable() {
  if (tableEnsured) return;
  await query(`
    CREATE TABLE IF NOT EXISTS club_dashchat_integrations (
      club_id INTEGER PRIMARY KEY REFERENCES clubs(id) ON DELETE CASCADE,
      workspace_id VARCHAR(128) NOT NULL,
      api_key TEXT NOT NULL,
      api_url TEXT,
      created_at TIMESTAMPTZ DEFAULT NOW(),
      updated_at TIMESTAMPTZ DEFAULT NOW()
    );
  `);
  tableEnsured = true;
}

export function getDashChatBaseUrl(): string {
  const raw =
    process.env.DASHCHAT_API_URL ||
    process.env.NEXT_PUBLIC_DASHCHAT_API_URL ||
    "http://api-dashchat.194.87.161.199.sslip.io";
  return raw.replace(/\/+$/, "");
}

export function getDashChatMasterSecret(): string {
  return (process.env.DASHCHAT_INTEGRATION_SECRET || "").trim();
}

export interface ClubDashChatConfig {
  clubId: number;
  workspaceId: string;
  apiKey: string;
  apiUrl: string;
}

async function provisionClubWorkspace(clubIdNum: number): Promise<ClubDashChatConfig> {
  const masterSecret = getDashChatMasterSecret();
  if (!masterSecret) {
    const err = new Error(
      "DASHCHAT_INTEGRATION_SECRET не настроен на сервере DashAdmin"
    ) as Error & { status?: number };
    err.status = 503;
    throw err;
  }

  const clubRes = await query("SELECT name FROM clubs WHERE id = $1", [clubIdNum]);
  const clubName = clubRes.rows[0]?.name || `Клуб #${clubIdNum}`;
  const baseUrl = getDashChatBaseUrl();

  const res = await fetch(`${baseUrl}/api/integration/provision`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "X-Master-Secret": masterSecret,
    },
    body: JSON.stringify({
      externalRef: `dashadmin:club:${clubIdNum}`,
      name: clubName,
    }),
    cache: "no-store",
    signal: AbortSignal.timeout(15_000),
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok || !data?.apiKey || !data?.workspaceId) {
    const err = new Error(
      data?.error || `Не удалось подключить DashChat (HTTP ${res.status})`
    ) as Error & { status?: number };
    err.status = res.status >= 400 && res.status < 600 ? res.status : 502;
    throw err;
  }

  await query(
    `INSERT INTO club_dashchat_integrations (club_id, workspace_id, api_key, api_url, updated_at)
     VALUES ($1, $2, $3, $4, NOW())
     ON CONFLICT (club_id)
     DO UPDATE SET
       workspace_id = EXCLUDED.workspace_id,
       api_key = EXCLUDED.api_key,
       api_url = EXCLUDED.api_url,
       updated_at = NOW()`,
    [clubIdNum, data.workspaceId, data.apiKey, baseUrl]
  );

  return {
    clubId: clubIdNum,
    workspaceId: data.workspaceId,
    apiKey: data.apiKey,
    apiUrl: baseUrl,
  };
}

export async function getOrProvisionClubDashChat(
  clubId: string | number,
  forceReprovision = false
): Promise<ClubDashChatConfig> {
  await ensureClubDashChatTable();
  const clubIdNum = Number(clubId);
  if (!Number.isFinite(clubIdNum) || clubIdNum <= 0) {
    const err = new Error("Некорректный ID клуба") as Error & { status?: number };
    err.status = 400;
    throw err;
  }

  if (!forceReprovision) {
    const existing = await query(
      `SELECT club_id, workspace_id, api_key, api_url
       FROM club_dashchat_integrations
       WHERE club_id = $1`,
      [clubIdNum]
    );
    if (existing.rows[0]?.api_key) {
      return {
        clubId: clubIdNum,
        workspaceId: existing.rows[0].workspace_id,
        apiKey: existing.rows[0].api_key,
        apiUrl: (existing.rows[0].api_url || getDashChatBaseUrl()).replace(/\/+$/, ""),
      };
    }
  }

  return provisionClubWorkspace(clubIdNum);
}

export async function dashChatFetch<T = any>(
  clubId: string | number,
  path: string,
  options: { method?: string; body?: unknown; timeoutMs?: number } = {}
): Promise<T> {
  const timeoutMs = options.timeoutMs ?? 30_000;
  const execute = async (cfg: ClubDashChatConfig) => {
    const headers: Record<string, string> = {
      "X-API-Key": cfg.apiKey,
      Accept: "application/json",
    };
    const init: RequestInit = {
      method: options.method || "GET",
      headers,
      cache: "no-store",
      signal: AbortSignal.timeout(timeoutMs),
    };
    if (options.body !== undefined) {
      headers["Content-Type"] = "application/json";
      init.body = JSON.stringify(options.body);
    }
    try {
      return await fetch(`${cfg.apiUrl}${path}`, init);
    } catch (e: any) {
      if (e?.name === "TimeoutError" || e?.name === "AbortError") {
        const err = new Error("DashChat не ответил вовремя (таймаут)") as Error & {
          status?: number;
        };
        err.status = 504;
        throw err;
      }
      throw e;
    }
  };

  let cfg = await getOrProvisionClubDashChat(clubId);
  let res = await execute(cfg);

  // If DashChat rejected the stored API key (e.g. rotated or DB reset), auto-reprovision once
  if (res.status === 401 && getDashChatMasterSecret()) {
    cfg = await getOrProvisionClubDashChat(clubId, true);
    res = await execute(cfg);
  }

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const msg =
      typeof data?.error === "string"
        ? data.error
        : data?.error?.formErrors?.[0] ||
          (data?.error?.fieldErrors
            ? Object.entries(data.error.fieldErrors)
                .map(([k, v]) => `${k}: ${Array.isArray(v) ? v.join(", ") : String(v)}`)
                .join("; ")
            : `Ошибка DashChat API (HTTP ${res.status})`);
    const err = new Error(msg) as Error & { status?: number };
    err.status = res.status;
    throw err;
  }

  return data as T;
}

export function normPhone10(raw: unknown): string {
  return String(raw || "").replace(/\D/g, "").slice(-10);
}

/** Extracts Russian mobile 10-digit numbers (9XXXXXXXXX) from free text or aiMemory. */
export function extractRussianPhones10(text: string): string[] {
  const found: string[] = [];
  const seen = new Set<string>();
  const re = /(?:^|[^\d])(?:\+?7|8)?[\s\-()]*?(9\d{2})[\s\-()]*?(\d{3})[\s\-()]*?(\d{2})[\s\-()]*?(\d{2})(?!\d)/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(String(text || ""))) !== null) {
    const p10 = `${m[1]}${m[2]}${m[3]}${m[4]}`;
    if (!seen.has(p10)) {
      seen.add(p10);
      found.push(p10);
    }
  }
  return found;
}

/** Returns true if the contact name looks missing, generic, or a nickname (not a real Russian name). */
export function isPlaceholderContactName(name: string | null | undefined): boolean {
  const s = String(name || "").trim();
  if (!s || s.length < 2) return true;
  if (/^(гость|guest|unknown|client|клиент)$/i.test(s)) return true;
  if (/\d/.test(s)) return true;
  if (!/[а-яёА-ЯЁ]/.test(s)) return true;
  return false;
}

/**
 * Returns normalized 10-digit phones that already received an outbound message
 * within `cooldownDays` across ALL sources:
 * 1) marketing_shift_invites (shift-fill tool)
 * 2) marketing_campaigns (non-DRAFT campaigns in local DB)
 * 3) Live DashChat conversations (`lastOutgoingAt`), which catches deleted campaigns,
 *    direct chat messages, and AI/manual replies.
 */
export async function getRecentlyContactedPhones(
  clubId: string | number,
  cooldownDays: number
): Promise<Set<string>> {
  const result = new Set<string>();
  const days = Number(cooldownDays);
  if (!Number.isFinite(days) || days <= 0) return result;

  const cutoffMs = Date.now() - days * 86_400_000;

  // ponytail: fetches up to 1000 conversations in one call; add pagination if a club exceeds 1000 active chats
  const [invRes, campRes, dcConvs] = await Promise.all([
    query(
      `SELECT DISTINCT phone
       FROM marketing_shift_invites
       WHERE club_id = $1
         AND created_at >= NOW() - ($2 || ' days')::interval`,
      [clubId, days]
    ).catch(() => ({ rows: [] as any[] })),
    query(
      `SELECT target_phones
       FROM marketing_campaigns
       WHERE club_id = $1
         AND COALESCE(status, '') <> 'DRAFT'
         AND created_at >= NOW() - ($2 || ' days')::interval`,
      [clubId, days]
    ).catch(() => ({ rows: [] as any[] })),
    dashChatFetch<any[]>(clubId, "/api/conversations?limit=1000", {
      timeoutMs: 15_000,
    }).catch(() => []),
  ]);

  for (const r of invRes.rows || []) {
    const p = normPhone10(r?.phone);
    if (p.length === 10) result.add(p);
  }

  for (const r of campRes.rows || []) {
    if (Array.isArray(r?.target_phones)) {
      for (const tp of r.target_phones) {
        const p = normPhone10(tp);
        if (p.length === 10) result.add(p);
      }
    }
  }

  const convList = Array.isArray(dcConvs)
    ? dcConvs
    : Array.isArray((dcConvs as any)?.conversations)
      ? (dcConvs as any).conversations
      : [];

  for (const conv of convList) {
    if (!conv?.lastOutgoingAt) continue;
    const outMs = new Date(conv.lastOutgoingAt).getTime();
    if (!Number.isFinite(outMs) || outMs < cutoffMs) continue;
    const p = normPhone10(conv?.contact?.phone || conv?.phone);
    if (p.length === 10) result.add(p);
  }

  return result;
}

/** True only if raw phone is a valid Russian mobile number (+79XXXXXXXXX / 89XXXXXXXXX / 9XXXXXXXXX). */
export function isValidRussianMobilePhone(raw: unknown): boolean {
  const digits = String(raw || "").replace(/\D/g, "");
  if (digits.length === 10 && digits.startsWith("9")) return true;
  if (digits.length === 11 && (digits.startsWith("79") || digits.startsWith("89"))) return true;
  return false;
}

export function extractNameFromMemory(aiMemory: string[]): string | null {
  for (const item of aiMemory) {
    const m = String(item || "").match(/^\s*имя\s*[:\-]\s*(.+)$/i);
    if (m?.[1]) {
      const clean = extractFirstName(m[1].trim());
      if (clean && !isPlaceholderContactName(clean)) return clean;
    }
  }
  return null;
}

export async function syncDashChatContact(
  clubId: string | number,
  contactId: string,
  patch: { name?: string; notes?: string; phone?: string }
): Promise<boolean> {
  if (!contactId || Object.keys(patch).length === 0) return false;
  try {
    await dashChatFetch(clubId, `/api/contacts/${encodeURIComponent(contactId)}`, {
      method: "PATCH",
      body: patch,
      timeoutMs: 10_000,
    });
    return true;
  } catch {
    if (patch.phone) {
      const { phone: _drop, ...rest } = patch;
      if (Object.keys(rest).length > 0) {
        try {
          await dashChatFetch(clubId, `/api/contacts/${encodeURIComponent(contactId)}`, {
            method: "PATCH",
            body: rest,
            timeoutMs: 10_000,
          });
          return true;
        } catch {
          return false;
        }
      }
    }
    return false;
  }
}

const lastAutoLinkRun = new Map<number, number>();

/**
 * Automatically links unlinked Telegram / non-RU-phone DashChat contacts to their club CRM card
 * by scanning aiMemory and recent incoming messages for a Russian mobile phone number,
 * and syncs clean guest names when contact.name is a nickname/placeholder.
 */
export async function autoLinkTelegramContacts(
  clubId: string | number,
  options: { force?: boolean; conversations?: any[] } = {}
): Promise<{ linked: number; renamed: number }> {
  const clubIdNum = Number(clubId);
  if (!Number.isFinite(clubIdNum) || clubIdNum <= 0) return { linked: 0, renamed: 0 };

  const now = Date.now();
  if (!options.force) {
    const prev = lastAutoLinkRun.get(clubIdNum) || 0;
    if (now - prev < 60_000) return { linked: 0, renamed: 0 };
  }
  lastAutoLinkRun.set(clubIdNum, now);

  const [snapRes, rawConvs] = await Promise.all([
    query(
      `SELECT guests_data
       FROM marketing_snapshots
       WHERE club_id = $1
       ORDER BY created_at DESC
       LIMIT 1`,
      [clubIdNum]
    ).catch(() => ({ rows: [] as any[] })),
    options.conversations
      ? Promise.resolve(options.conversations)
      : dashChatFetch<any[]>(clubIdNum, "/api/conversations?limit=500", {
          timeoutMs: 15_000,
        }).catch(() => []),
  ]);

  const guestsData: any[] = Array.isArray(snapRes.rows[0]?.guests_data)
    ? snapRes.rows[0].guests_data
    : [];
  const guestByPhone = new Map<string, any>();
  for (const g of guestsData) {
    const p10 = normPhone10(g?.phone);
    if (p10.length === 10) guestByPhone.set(p10, g);
  }

  const convList = Array.isArray(rawConvs)
    ? rawConvs
    : Array.isArray((rawConvs as any)?.conversations)
      ? (rawConvs as any).conversations
      : [];

  let linked = 0;
  let renamed = 0;
  let messageFetches = 0;

  for (const cv of convList) {
    const contact = cv?.contact;
    if (!contact?.id) continue;

    const hasCrmNote = String(contact.notes || "").includes("[Клубная CRM]");
    const hasValidPhone = isValidRussianMobilePhone(contact.phone);
    const needsName = isPlaceholderContactName(contact.name);

    // Skip contacts that already have a CRM card and a real name
    if (hasCrmNote && !needsName) continue;

    const aiMemory: string[] = Array.isArray(contact.aiMemory) ? contact.aiMemory.map(String) : [];

    // 1. Try direct match if phone is already valid Russian mobile
    let matchedGuest: any = null;
    let resolvedPhone10 = "";
    let linkedFromChat = false;

    if (hasValidPhone) {
      const p10 = normPhone10(contact.phone);
      if (guestByPhone.has(p10)) {
        matchedGuest = guestByPhone.get(p10);
        resolvedPhone10 = p10;
      }
    }

    // 2. For TG / non-RU phone contacts without CRM card, scan aiMemory + recent incoming messages
    if (!matchedGuest && !hasValidPhone && guestByPhone.size > 0) {
      const candidates: string[] = [];
      for (const mem of aiMemory) {
        for (const p of extractRussianPhones10(mem)) {
          if (!candidates.includes(p)) candidates.push(p);
        }
      }
      // ponytail: cap message fetches per background sweep at 10 to avoid DashChat rate-limiting
      if (candidates.length === 0 && cv.id && cv.lastIncomingAt && messageFetches < 10) {
        messageFetches++;
        const msgs = await dashChatFetch<any[]>(
          clubIdNum,
          `/api/conversations/${encodeURIComponent(cv.id)}/messages?limit=25`,
          { timeoutMs: 8_000 }
        ).catch(() => []);
        if (Array.isArray(msgs)) {
          for (const m of msgs) {
            if (m?.direction !== "INCOMING") continue;
            for (const p of extractRussianPhones10(String(m?.body || ""))) {
              if (!candidates.includes(p)) candidates.push(p);
            }
          }
        }
      }
      for (const cand of candidates) {
        if (guestByPhone.has(cand)) {
          matchedGuest = guestByPhone.get(cand);
          resolvedPhone10 = cand;
          linkedFromChat = true;
          break;
        }
      }
    }

    const patch: { name?: string; notes?: string; phone?: string } = {};
    if (matchedGuest && !hasCrmNote) {
      const note = formatClubProfileNote(matchedGuest);
      if (note) patch.notes = note;
    }
    if (needsName) {
      const cleanName =
        (matchedGuest ? extractFirstName(matchedGuest.name) : null) ||
        extractNameFromMemory(aiMemory);
      if (cleanName && !isPlaceholderContactName(cleanName)) {
        patch.name = cleanName;
      }
    }
    if (linkedFromChat && resolvedPhone10.length === 10) {
      patch.phone = `+7${resolvedPhone10}`;
    }

    if (Object.keys(patch).length > 0) {
      const ok = await syncDashChatContact(clubIdNum, contact.id, patch);
      if (ok) {
        if (patch.notes) linked++;
        if (patch.name) renamed++;
      }
    }
  }

  return { linked, renamed };
}

