import { query } from "@/db";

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
