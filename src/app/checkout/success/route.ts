import { NextResponse } from "next/server";
import { clearCart } from "@/lib/cart";
import { env } from "@/lib/env";

export const dynamic = "force-dynamic";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function GET(request: Request) {
  const id = new URL(request.url).searchParams.get("order") ?? "";
  await clearCart();
  const target = UUID.test(id) ? `/order/${id}` : "/account";
  return NextResponse.redirect(new URL(target, env.siteUrl), 303);
}
