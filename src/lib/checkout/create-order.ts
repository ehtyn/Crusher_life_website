import "server-only";
import { withService } from "../db";
import { orderRef } from "../db/mappers";
import type { CartQuote, SessionUser } from "../types";

export interface PendingOrder {
  id: string;
  number: number;
  ref: string;
}

export async function createPendingOrder(
  user: SessionUser,
  quote: CartQuote,
  meta: { customerOrderNumber: string | null; customerNote: string | null },
): Promise<PendingOrder> {
  return withService(async (db) => {
    const res = await db.query<{ id: string; number: string }>(
      `insert into public.orders (workspace_id, buyer_id, buyer_email, status, list_subtotal_cents, discount_cents, parts_cents,
         freight_cents, freight_quote_required, tax_region, tax_rate_bps, tax_cents, total_cents, customer_order_number, customer_note)
       values ($1, $2, $3, 'pending_payment', $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14) returning id, number`,
      [
        user.workspaceId, user.id, user.email, quote.listSubtotalCents, quote.discountCents, quote.partsCents,
        quote.freightCents, quote.freightQuoteRequired, quote.taxRegion, quote.taxRateBps, quote.taxCents, quote.totalCents,
        meta.customerOrderNumber, meta.customerNote,
      ],
    );
    const { id, number } = res.rows[0]!;
    for (const l of quote.lines) {
      await db.query(
        `insert into public.order_items (order_id, sku, name, category, alias_sku, alias_name, quantity, list_unit_cents,
           discount_unit_cents, unit_cents, line_cents, discount_rule_id, freight_type)
         values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13)`,
        [id, l.sku, l.name, l.category, l.aliasSku, l.aliasName, l.quantity, l.listUnitCents, l.discountUnitCents,
          l.unitCents, l.lineCents, l.discountRuleId, l.freightType],
      );
    }
    return { id, number: Number(number), ref: orderRef(Number(number)) };
  });
}

export async function attachCheckoutSession(orderId: string, sessionId: string): Promise<void> {
  await withService((db) =>
    db.query("update public.orders set stripe_checkout_session_id = $2, updated_at = now() where id = $1", [orderId, sessionId]),
  );
}

/** Stripe lines that sum exactly to the order total. */
export function stripeLines(quote: CartQuote): { name: string; unitAmountCents: number; quantity: number }[] {
  const lines = quote.lines.map((l) => ({ name: `${l.name} (${l.sku})`, unitAmountCents: l.unitCents, quantity: l.quantity }));
  if (quote.freightCents > 0) lines.push({ name: "Freight", unitAmountCents: quote.freightCents, quantity: 1 });
  if (quote.taxCents > 0) lines.push({ name: "Tax", unitAmountCents: quote.taxCents, quantity: 1 });
  return lines;
}

export async function cancelPendingOrder(orderId: string): Promise<void> {
  await withService((db) =>
    db.query("update public.orders set status = 'cancelled', updated_at = now() where id = $1 and status = 'pending_payment'", [orderId]),
  );
}
