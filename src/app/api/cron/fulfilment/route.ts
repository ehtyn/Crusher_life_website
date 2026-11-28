import { NextResponse } from "next/server";
import { isAuthorizedCron } from "@/lib/cron-auth";
import { retryPendingFulfilment } from "@/lib/fulfilment";

export const dynamic = "force-dynamic";

async function run(request: Request) {
  if (!isAuthorizedCron(request)) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const { attempted, results } = await retryPendingFulfilment(new Date());
  return NextResponse.json({
    attempted,
    confirmed: results.filter((r) => r.status === "confirmed").length,
    refunded: results.filter((r) => r.status === "refunded").length,
    stillPending: results.filter((r) => r.status === "pending_fulfilment").length,
  });
}

export const GET = run;
export const POST = run;
