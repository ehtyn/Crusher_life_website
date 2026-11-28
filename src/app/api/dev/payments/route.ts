import { NextResponse } from "next/server";
import { env } from "@/lib/env";
import { mockRefunds } from "@/lib/payments/mock";

export const dynamic = "force-dynamic";

export async function GET() {
  if (!env.devToolsEnabled) return new NextResponse("Not found", { status: 404 });
  return NextResponse.json({ refunds: mockRefunds() });
}
