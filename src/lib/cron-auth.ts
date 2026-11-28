import "server-only";
import { env } from "./env";

/**
 * Cron routes (/api/cron/*): Vercel Cron sends "Authorization: Bearer $CRON_SECRET".
 * Without CRON_SECRET set, cron routes only run outside production.
 */
export function isAuthorizedCron(request: Request): boolean {
  const secret = env.cronSecret;
  if (!secret) return process.env.NODE_ENV !== "production" || env.devToolsEnabled;
  return request.headers.get("authorization") === `Bearer ${secret}`;
}
