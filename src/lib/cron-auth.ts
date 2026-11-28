import "server-only";
import { createHash, timingSafeEqual } from "node:crypto";
import { env } from "./env";

/**
 * Cron routes (/api/cron/*): Vercel Cron sends "Authorization: Bearer $CRON_SECRET".
 * Without CRON_SECRET set, cron routes only run outside production.
 */
export function isAuthorizedCron(request: Request): boolean {
  const secret = env.cronSecret;
  if (!secret) return process.env.NODE_ENV !== "production" || env.devToolsEnabled;
  const given = createHash("sha256").update(request.headers.get("authorization") ?? "").digest();
  const expected = createHash("sha256").update(`Bearer ${secret}`).digest();
  return timingSafeEqual(given, expected);
}
