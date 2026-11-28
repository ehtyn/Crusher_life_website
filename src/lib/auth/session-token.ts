import { createHmac, timingSafeEqual } from "node:crypto";

// Signed session token for local auth: "<userId>.<expiresEpochSec>.<hmac>"
export function signSession(userId: string, secret: string, ttlSeconds = 60 * 60 * 24 * 14, now = Date.now()): string {
  const exp = Math.floor(now / 1000) + ttlSeconds;
  const body = `${userId}.${exp}`;
  return `${body}.${mac(body, secret)}`;
}

export function verifySession(token: string | undefined | null, secret: string, now = Date.now()): string | null {
  if (!token) return null;
  const parts = token.split(".");
  if (parts.length !== 3) return null;
  const [userId, expStr, sig] = parts;
  const expected = mac(`${userId}.${expStr}`, secret);
  const a = Buffer.from(sig);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !timingSafeEqual(a, b)) return null;
  if (!/^\d+$/.test(expStr) || Number(expStr) * 1000 < now) return null;
  if (!/^[0-9a-f-]{36}$/i.test(userId)) return null;
  return userId;
}

function mac(body: string, secret: string): string {
  return createHmac("sha256", secret).update(body).digest("base64url");
}
