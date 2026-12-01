import crypto from "node:crypto";
import { query } from "@/db";

interface ServiceAccount {
  project_id: string;
  client_email: string;
  private_key: string;
}

let cachedAccessToken: { token: string; expiresAt: number } | null = null;

function loadServiceAccount(): ServiceAccount | null {
  const raw = process.env.FIREBASE_SERVICE_ACCOUNT_JSON;
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as ServiceAccount;
    if (!parsed.project_id || !parsed.client_email || !parsed.private_key) {
      return null;
    }
    return parsed;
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
}

let warnedMissingFcm = false;

export async function sendPushToUsers(
  userIds: string[],
  payload: PushNotificationPayload,
  appTypeFilter?: "owner" | "employee"
): Promise<{ sent: number; tokensFound: number; configured: boolean }> {
  if (userIds.length === 0) return { sent: 0, tokensFound: 0, configured: Boolean(loadServiceAccount()) };
  const sa = loadServiceAccount();
  if (!sa) {
    if (!warnedMissingFcm) {
      warnedMissingFcm = true;
      console.warn("[push-sender] FIREBASE_SERVICE_ACCOUNT_JSON is not configured; skipping FCM push.");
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
    if (!accessToken) return { sent: 0, tokensFound, configured: true };

    const endpoint = `https://fcm.googleapis.com/v1/projects/${sa.project_id}/messages:send`;
    const staleTokens: string[] = [];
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
                  channel_id: "dashadmin_chat",
                  tag: payload.tag || "dashadmin-chat",
                  sound: "default",
                },
              },
            },
          }),
        });

        if (res.ok) {
          sent += 1;
        } else if (res.status === 404 || res.status === 400) {
          const text = await res.text();
          if (text.includes("UNREGISTERED") || text.includes("INVALID_ARGUMENT")) {
            staleTokens.push(row.token);
          }
        }
      })
    );

    if (staleTokens.length > 0) {
      await query(`DELETE FROM push_tokens WHERE token = ANY($1::text[])`, [staleTokens]);
    }

    return { sent, tokensFound, configured: true };
  } catch (err) {
    console.error("[push-sender] Failed to send push notifications:", err);
    return { sent: 0, tokensFound: 0, configured: true };
  }
}
