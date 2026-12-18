import crypto from "node:crypto";

function getKey(): Buffer {
  const raw =
    process.env.DASHCHAT_INTEGRATION_SECRET ||
    process.env.SESSION_SECRET ||
    "dashadmin-shift-fill-fallback-key";
  return crypto.createHash("sha256").update(raw).digest();
}

export function encodeGuestPhoneToken(clubId: string | number, phone10: string): string {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv("aes-256-gcm", getKey(), iv);
  const payload = `${clubId}:${phone10}`;
  const encrypted = Buffer.concat([cipher.update(payload, "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();
  return Buffer.concat([iv, tag, encrypted]).toString("base64url");
}

export function decodeGuestPhoneToken(clubId: string | number, token: string): string | null {
  try {
    const buf = Buffer.from(token, "base64url");
    if (buf.length < 29) return null;
    const iv = buf.subarray(0, 12);
    const tag = buf.subarray(12, 28);
    const encrypted = buf.subarray(28);
    const decipher = crypto.createDecipheriv("aes-256-gcm", getKey(), iv);
    decipher.setAuthTag(tag);
    const decrypted = Buffer.concat([decipher.update(encrypted), decipher.final()]).toString("utf8");
    const [cid, phone] = decrypted.split(":");
    if (String(cid) !== String(clubId) || !phone || phone.length !== 10) return null;
    return phone;
  } catch {
    return null;
  }
}

export function maskPhone10(phone10: string): string {
  const clean = phone10.replace(/\D/g, "").slice(-10);
  if (clean.length !== 10) return "+7 *** ***-**-**";
  return `+7 *** ***-${clean.slice(6, 8)}-${clean.slice(8, 10)}`;
}
