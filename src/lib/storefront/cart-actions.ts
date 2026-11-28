"use server";
// Cart mutations (cookie cart). Prices are never stored in the cart: /cart re-quotes on the server.
import { revalidatePath } from "next/cache";
import { addToCart as addLine, setLineQuantity } from "../cart-codec";
import { readCart, writeCart } from "../cart";
import { q1, withUser } from "../db";
import { getCurrentUser } from "../auth";
import { cleanOptional, parseQuantity, parseRegion, parseSku } from "./cart-input";
import type { AddToCartState } from "./cart-state";

function refresh() {
  // The header cart count lives in the root layout.
  revalidatePath("/", "layout");
}

/** Form: sku, quantity (1-9999). Only active parts can go in the cart. */
export async function addToCart(prev: AddToCartState, form: FormData): Promise<AddToCartState> {
  const sku = parseSku(form.get("sku"));
  const quantity = parseQuantity(form.get("quantity") ?? "1");
  if (!sku) return { ok: false, error: "Unknown item.", seq: prev.seq };
  if (quantity === null) return { ok: false, error: "Quantity must be 1 to 9999.", seq: prev.seq };
  const user = await getCurrentUser();
  const product = await withUser(user?.id ?? null, (db) =>
    q1<{ kind: string; quantity: number }>(db, "select kind, quantity from public.products where sku = $1 and active", [sku]),
  );
  if (!product || product.kind !== "part") return { ok: false, error: "This item can't be ordered online.", seq: prev.seq };
  if (Number(product.quantity) <= 0) return { ok: false, error: "Out of stock.", seq: prev.seq };
  await writeCart(addLine(await readCart(), sku, quantity));
  refresh();
  return { ok: true, error: null, seq: prev.seq + 1 };
}

/** Form: sku, quantity (0 removes the line). */
export async function updateQuantity(form: FormData): Promise<void> {
  const sku = parseSku(form.get("sku"));
  const quantity = parseQuantity(form.get("quantity"), { allowZero: true });
  if (!sku || quantity === null) return;
  await writeCart(setLineQuantity(await readCart(), sku, quantity));
  refresh();
}

/** Form: sku. */
export async function removeLine(form: FormData): Promise<void> {
  const sku = parseSku(form.get("sku"));
  if (!sku) return;
  await writeCart(setLineQuantity(await readCart(), sku, 0));
  refresh();
}

/** Form: region, customerOrderNumber, customerNote. Fields that are absent are left unchanged. */
export async function updateCartDetails(form: FormData): Promise<void> {
  const cart = await readCart();
  const next = { ...cart };
  if (form.has("region")) next.region = parseRegion(form.get("region"));
  if (form.has("customerOrderNumber")) next.customerOrderNumber = cleanOptional(form.get("customerOrderNumber"), 64);
  if (form.has("customerNote")) next.customerNote = cleanOptional(form.get("customerNote"), 500);
  await writeCart(next);
  refresh();
}
