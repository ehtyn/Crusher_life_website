// Central, lazily-read configuration. Never throws at import time so `next build`
// works from a clean checkout with no environment set.
import "server-only";

function read(name: string, fallback?: string): string | undefined {
  const v = process.env[name];
  return v === undefined || v === "" ? fallback : v;
}

export type AuthProviderName = "local" | "supabase";
export type AcriumMode = "fake" | "http";
export type PaymentsMode = "mock" | "stripe";
export type StorageMode = "local" | "supabase";

export const env = {
  get databaseUrl(): string {
    return read("DATABASE_URL", "postgresql://postgres:postgres@localhost:5432/crusher_life")!;
  },
  get siteUrl(): string {
    return read("SITE_URL", read("VERCEL_PROJECT_PRODUCTION_URL") ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}` : "http://localhost:3000")!.replace(/\/$/, "");
  },
  get authProvider(): AuthProviderName {
    return read("AUTH_PROVIDER", "local") === "supabase" ? "supabase" : "local";
  },
  get sessionSecret(): string {
    const v = read("SESSION_SECRET");
    if (!v && isProductionDeploy()) throw new Error("SESSION_SECRET must be set in production");
    return v ?? "dev-only-session-secret-change-me";
  },
  get supabaseUrl(): string | undefined {
    return read("NEXT_PUBLIC_SUPABASE_URL");
  },
  get supabaseAnonKey(): string | undefined {
    return read("NEXT_PUBLIC_SUPABASE_ANON_KEY");
  },
  get supabaseServiceRoleKey(): string | undefined {
    return read("SUPABASE_SERVICE_ROLE_KEY");
  },
  get acriumMode(): AcriumMode {
    return read("ACRIUM_MODE", "fake") === "http" ? "http" : "fake";
  },
  get acriumApiUrl(): string {
    return read("ACRIUM_API_URL", "https://acriumautomated.com/api/v1/")!;
  },
  get acriumApiId(): string | undefined {
    return read("ACRIUM_API_ID");
  },
  get acriumApiKey(): string | undefined {
    return read("ACRIUM_API_KEY");
  },
  get paymentsMode(): PaymentsMode {
    return read("PAYMENTS_PROVIDER", "mock") === "stripe" ? "stripe" : "mock";
  },
  get stripeSecretKey(): string | undefined {
    return read("STRIPE_SECRET_KEY");
  },
  /** Stripe webhook signing secret. Only mock mode (never production) may use the dev secret. */
  get stripeWebhookSecret(): string {
    const v = read("STRIPE_WEBHOOK_SECRET");
    if (v) return v;
    if (this.paymentsMode === "stripe" || isProductionDeploy()) throw new Error("STRIPE_WEBHOOK_SECRET is not set");
    return "whsec_dev_mock_secret";
  },
  get storageMode(): StorageMode {
    return read("STORAGE_PROVIDER", "local") === "supabase" ? "supabase" : "local";
  },
  get cronSecret(): string | undefined {
    return read("CRON_SECRET");
  },
  /** Test-only helper routes (/api/dev/*, mock checkout). Only ever on with fake Acrium + mock payments. */
  get devToolsEnabled(): boolean {
    return read("ENABLE_DEV_TOOLS") === "1" && this.acriumMode === "fake" && this.paymentsMode === "mock";
  },
  get isProduction(): boolean {
    return isProductionDeploy();
  },
};

/** The live site (Vercel production, or PRODUCTION=1 for another host). */
export function isProductionDeploy(): boolean {
  return read("VERCEL_ENV") === "production" || read("PRODUCTION") === "1";
}

/**
 * Settings that are unsafe on the live site. Non-empty in production = refuse to take
 * payments (checkout and webhook throw) and /api/health reports "down".
 */
export function productionConfigProblems(): string[] {
  if (!isProductionDeploy()) return [];
  const p: string[] = [];
  if (env.paymentsMode !== "stripe") p.push("PAYMENTS_PROVIDER must be stripe");
  if (!read("STRIPE_SECRET_KEY")) p.push("STRIPE_SECRET_KEY missing");
  if (!read("STRIPE_WEBHOOK_SECRET")) p.push("STRIPE_WEBHOOK_SECRET missing");
  if (env.acriumMode !== "http") p.push("ACRIUM_MODE must be http");
  if (env.authProvider !== "supabase") p.push("AUTH_PROVIDER must be supabase");
  if (read("ENABLE_DEV_TOOLS") === "1") p.push("ENABLE_DEV_TOOLS must be off");
  return p;
}
