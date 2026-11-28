import { NextResponse } from "next/server";
import { q1, withService } from "@/lib/db";
import { env, productionConfigProblems } from "@/lib/env";

export const dynamic = "force-dynamic";
const STALE_MS = 30 * 60 * 1000;

export async function GET() {
  const headers = { "Cache-Control": "no-store" };
  const t0 = Date.now();
  try {
    const data = await withService(async (db) => {
      await db.query("select 1");
      const latencyMs = Date.now() - t0;
      const last = await q1<{ started_at: string }>(db, "select started_at from public.sync_runs order by started_at desc limit 1");
      const ok = await q1<{ started_at: string }>(db, "select started_at from public.sync_runs where ok order by started_at desc limit 1");
      const lastFail = await q1<{ started_at: string }>(
        db,
        "select started_at from public.sync_runs where ok = false and started_at > coalesce((select max(started_at) from public.sync_runs where ok), '-infinity') order by started_at asc limit 1",
      );
      const ev = await q1<{ received_at: string }>(db, "select received_at from public.payment_events order by received_at desc limit 1");
      const cfg = await q1<{ n: string }>(
        db,
        "select count(*) as n from public.orders where attention_kind = 'config' and status = 'pending_fulfilment'",
      );
      return { latencyMs, last, ok, lastFail, ev, awaitingConfig: Number(cfg?.n ?? 0) };
    });
    const lastSuccessAt = data.ok ? new Date(data.ok.started_at).toISOString() : null;
    const stale = !lastSuccessAt || Date.now() - new Date(lastSuccessAt).getTime() > STALE_MS;
    const failingSince = data.lastFail ? new Date(data.lastFail.started_at).toISOString() : null;
    const webhookSecretConfigured = !!process.env.STRIPE_WEBHOOK_SECRET;
    const configProblems = productionConfigProblems();
    const degraded = configProblems.length > 0 || stale || !!failingSince || data.awaitingConfig > 0 || (env.paymentsMode === "stripe" && !webhookSecretConfigured);
    return NextResponse.json(
      {
        status: configProblems.length ? "misconfigured" : degraded ? "degraded" : "ok",
        config: { ok: configProblems.length === 0, problems: configProblems },
        database: { ok: true, latencyMs: data.latencyMs },
        sync: {
          lastRunAt: data.last ? new Date(data.last.started_at).toISOString() : null,
          lastSuccessAt,
          failingSince,
          stale,
        },
        payments: {
          mode: env.paymentsMode,
          webhookSecretConfigured,
          lastEventAt: data.ev ? new Date(data.ev.received_at).toISOString() : null,
        },
        acrium: { mode: env.acriumMode, writeBlocked: data.awaitingConfig > 0, ordersAwaitingConfig: data.awaitingConfig },
      },
      { headers },
    );
  } catch {
    return NextResponse.json(
      {
        status: "down",
        database: { ok: false, latencyMs: null },
        sync: { lastRunAt: null, lastSuccessAt: null, failingSince: null, stale: true },
        payments: { mode: env.paymentsMode, webhookSecretConfigured: !!process.env.STRIPE_WEBHOOK_SECRET, lastEventAt: null },
        acrium: { mode: env.acriumMode },
      },
      { status: 503, headers },
    );
  }
}
