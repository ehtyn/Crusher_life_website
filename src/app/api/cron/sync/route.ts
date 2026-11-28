import { NextResponse } from "next/server";
import { getAcrium } from "@/lib/acrium";
import { isAuthorizedCron } from "@/lib/cron-auth";
import { syncProducts } from "@/lib/sync";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

async function run(request: Request) {
  if (!isAuthorizedCron(request)) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const result = await syncProducts(getAcrium());
  return NextResponse.json(result, { status: result.ok ? 200 : 503 });
}

export const GET = run;
export const POST = run;
