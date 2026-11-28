import { NextResponse } from "next/server";
import { fakeAcriumControls } from "@/lib/acrium/fake";
import type { AcriumErrorCode } from "@/lib/acrium/types";
import { env } from "@/lib/env";

export const dynamic = "force-dynamic";
const notFound = () => new NextResponse("Not found", { status: 404 });

export async function GET() {
  if (!env.devToolsEnabled) return notFound();
  return NextResponse.json(fakeAcriumControls().getState());
}

export async function POST(request: Request) {
  if (!env.devToolsEnabled) return notFound();
  const body = (await request.json().catch(() => null)) as
    | { action?: string; sku?: string; quantity?: number; code?: string }
    | null;
  const c = fakeAcriumControls();
  switch (body?.action) {
    case "set_quantity":
      if (typeof body.sku !== "string" || typeof body.quantity !== "number") return NextResponse.json({ error: "sku and quantity required" }, { status: 400 });
      c.setQuantity(body.sku, body.quantity);
      break;
    case "fail_next_create_order":
      c.failNextCreateOrder((body.code ?? "network") as AcriumErrorCode);
      break;
    case "reset":
      c.reset();
      break;
    default:
      return NextResponse.json({ error: "unknown action" }, { status: 400 });
  }
  return NextResponse.json(c.getState());
}
