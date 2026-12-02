import crypto from "node:crypto";
import fs from "node:fs";
import { query } from "@/db";

interface ServiceAccount {
  project_id: string;
  client_email: string;
  private_key: string;
}

let cachedAccessToken: { token: string; expiresAt: number } | null = null;

function loadServiceAccount(): ServiceAccount | null {
  let raw = process.env.FIREBASE_SERVICE_ACCOUNT_JSON;
  const filePath = process.env.FIREBASE_SERVICE_ACCOUNT_PATH;

  if (!raw && filePath) {
    try {
      raw = fs.readFileSync(filePath, "utf8");
    } catch (err) {
      console.error("[push-sender] Cannot read FIREBASE_SERVICE_ACCOUNT_PATH:", err);
      return null;
    }
  }

  if (!raw) return null;
  try {
    const trimmed = raw.trim().replace(/^['"]|['"]$/g, "");
    const parsed = JSON.parse(trimmed) as ServiceAccount;
    if (!parsed.project_id || !parsed.client_email || !parsed.private_key) {
      return null;
    }
    return {
      project_id: parsed.project_id,
      client_email: parsed.client_email,
      private_key: parsed.private_key.replace(/\\n/g, "\n"),
    };
  } catch (err) {
    console.error("[push-sender] Invalid FIREBASE_SERVICE_ACCOUNT_JSON:", err);
    return null;
  }
}

function base64UrlEncode(input: string | Buffer): string {
  return Buffer.from(input)
    .toString("base64")
    .replace(/=/g, "")
    .replace(/\+/g, "-")
    .replace(/\//g, "_");
}

async function getFcmAccessToken(sa: ServiceAccount): Promise<string | null> {
  const now = Math.floor(Date.now() / 1000);
  if (cachedAccessToken && cachedAccessToken.expiresAt - 60 > now) {
    return cachedAccessToken.token;
  }

  const header = base64UrlEncode(JSON.stringify({ alg: "RS256", typ: "JWT" }));
  const claimSet = base64UrlEncode(
    JSON.stringify({
      iss: sa.client_email,
      scope: "https://www.googleapis.com/auth/firebase.messaging",
      aud: "https://oauth2.googleapis.com/token",
      iat: now,
      exp: now + 3600,
    })
  );

  const unsignedJwt = `${header}.${claimSet}`;
  const signer = crypto.createSign("RSA-SHA256");
  signer.update(unsignedJwt);
  const signature = base64UrlEncode(signer.sign(sa.private_key));
  const assertion = `${unsignedJwt}.${signature}`;

  const res = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer",
      assertion,
    }),
  });

  if (!res.ok) {
    console.error("[push-sender] OAuth token error:", res.status, await res.text());
    return null;
  }

  const data = (await res.json()) as { access_token?: string; expires_in?: number };
  if (!data.access_token) return null;

  cachedAccessToken = {
    token: data.access_token,
    expiresAt: now + (data.expires_in || 3600),
  };
  return data.access_token;
}

export interface PushNotificationPayload {
  title: string;
  body: string;
  url: string;
  tag?: string;
  channelId?: string;
}

let warnedMissingFcm = false;

export async function sendPushToUsers(
  userIds: string[],
  payload: PushNotificationPayload,
  appTypeFilter?: "owner" | "employee"
): Promise<{ sent: number; tokensFound: number; configured: boolean; errors?: string[] }> {
  if (userIds.length === 0) {
    return { sent: 0, tokensFound: 0, configured: Boolean(loadServiceAccount()) };
  }
  const sa = loadServiceAccount();
  if (!sa) {
    if (!warnedMissingFcm) {
      warnedMissingFcm = true;
      console.warn(
        "[push-sender] Neither FIREBASE_SERVICE_ACCOUNT_JSON nor FIREBASE_SERVICE_ACCOUNT_PATH is configured; skipping FCM push."
      );
    }
    return { sent: 0, tokensFound: 0, configured: false };
  }

  try {
    const tokensRes = appTypeFilter
      ? await query(
          `SELECT token, app_type FROM push_tokens WHERE user_id = ANY($1::uuid[]) AND app_type = $2`,
          [userIds, appTypeFilter]
        )
      : await query(
          `SELECT token, app_type FROM push_tokens WHERE user_id = ANY($1::uuid[])`,
          [userIds]
        );

    const tokensFound = tokensRes.rowCount || 0;
    if (tokensFound === 0) return { sent: 0, tokensFound: 0, configured: true };

    const accessToken = await getFcmAccessToken(sa);
    if (!accessToken) {
      return { sent: 0, tokensFound, configured: true, errors: ["OAuth token failed"] };
    }

    const endpoint = `https://fcm.googleapis.com/v1/projects/${sa.project_id}/messages:send`;
    const staleTokens: string[] = [];
    const errors: string[] = [];
    let sent = 0;

    await Promise.allSettled(
      tokensRes.rows.map(async (row: { token: string; app_type: string }) => {
        const res = await fetch(endpoint, {
          method: "POST",
          headers: {
            Authorization: `Bearer ${accessToken}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            message: {
              token: row.token,
              notification: {
                title: payload.title,
                body: payload.body,
              },
              data: {
                url: payload.url,
              },
              android: {
                priority: "high",
                notification: {
                  channel_id: payload.channelId || "dashadmin_chat",
                  tag: payload.tag || "dashadmin-chat",
                  sound: "default",
                },
              },
            },
          }),
        });

        if (res.ok) {
          sent += 1;
        } else {
          const text = await res.text();
          console.error("[push-sender] FCM send failed:", res.status, text);
          errors.push(`HTTP ${res.status}: ${text.slice(0, 200)}`);
          if (
            (res.status === 404 || res.status === 400) &&
            (text.includes("UNREGISTERED") || text.includes("INVALID_ARGUMENT"))
          ) {
            staleTokens.push(row.token);
          }
        }
      })
    );

    if (staleTokens.length > 0) {
      await query(`DELETE FROM push_tokens WHERE token = ANY($1::text[])`, [staleTokens]);
    }

    return { sent, tokensFound, configured: true, ...(errors.length > 0 ? { errors } : {}) };
  } catch (err: any) {
    console.error("[push-sender] Failed to send push notifications:", err);
    return { sent: 0, tokensFound: 0, configured: true, errors: [String(err?.message || err)] };
  }
}
