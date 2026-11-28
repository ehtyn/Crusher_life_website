// Turns a paid order into an Acrium order (or a refund). Idempotent and safe under webhook retries.
import "server-only";
import { AcriumError, getAcrium } from "../acrium";
import type { CreateOrderResult } from "../acrium/types";
import { q, q1, withService } from "../db";
import { orderRef } from "../db/mappers";
import { getPayments } from "../payments";
import type { OrderStatus } from "../types";

export interface FulfilResult {
  orderId: string;
  status: OrderStatus | "not_found";
  needsAttention: boolean;
  note?: string;
}

interface OrderRow {
  id: string;
  number: string | number;
  status: OrderStatus;
  buyer_id: string;
  buyer_email: string;
  workspace_id: string | null;
  customer_order_number: string | null;
  customer_note: string | null;
  stripe_checkout_session_id: string | null;
  stripe_payment_intent_id: string | null;
  freight_quote_required: boolean;
  fulfilment_attempts: number;
  acrium_key_attempt: number;
  needs_attention: boolean;
  paid_at: string | null;
  total_cents: number;
}

const TERMINAL: OrderStatus[] = ["confirmed", "refunded", "cancelled"];

export function backoffSeconds(attempts: number, retryAfterSeconds: number | null): number {
  if (retryAfterSeconds && retryAfterSeconds > 0) return retryAfterSeconds;
  return Math.min(2 ** attempts, 60) * 60;
}

async function current(orderId: string): Promise<FulfilResult> {
  const row = await withService((db) =>
    q1<{ status: OrderStatus; needs_attention: boolean }>(db, "select status, needs_attention from public.orders where id = $1", [orderId]),
  );
  return row ? { orderId, status: row.status, needsAttention: row.needs_attention } : { orderId, status: "not_found", needsAttention: false };
}

export async function fulfilOrder(
  orderId: string,
  payment: { paymentIntentId: string | null; sessionId: string; amountTotalCents?: number },
): Promise<FulfilResult> {
  // tx1: lock, validate, mark paid + pending_fulfilment.
  const locked = await withService(async (db) => {
    const order = await q1<OrderRow>(db, "select * from public.orders where id = $1 for update", [orderId]);
    if (!order) return { kind: "missing" as const };
    if (order.stripe_checkout_session_id && order.stripe_checkout_session_id !== payment.sessionId) {
      throw new Error(`Session mismatch for order ${orderId}`);
    }
    // Paid after the order was cancelled (session expiry race, admin cancel): never keep the money silently.
    if (order.status === "cancelled" && !order.paid_at && payment.paymentIntentId) {
      await db.query(
        `update public.orders set paid_at = now(), stripe_payment_intent_id = $2, needs_attention = true,
           attention_kind = 'other', attention_reason = 'Paid after cancellation; refund issued', updated_at = now()
         where id = $1`,
        [orderId, payment.paymentIntentId],
      );
      return { kind: "paid_cancelled" as const, paymentIntentId: payment.paymentIntentId };
    }
    if (TERMINAL.includes(order.status)) return { kind: "done" as const };
    if (payment.amountTotalCents !== undefined && payment.amountTotalCents !== Number(order.total_cents)) {
      await db.query(
        `update public.orders set paid_at = coalesce(paid_at, now()), stripe_payment_intent_id = coalesce($2, stripe_payment_intent_id),
           status = 'pending_fulfilment', needs_attention = true, attention_kind = 'other',
           attention_reason = $3, next_attempt_at = null, updated_at = now() where id = $1`,
        [orderId, payment.paymentIntentId, `Amount paid (${payment.amountTotalCents}) differs from order total; not sent to Acrium`],
      );
      return { kind: "mismatch" as const };
    }
    await db.query(
      `update public.orders set paid_at = coalesce(paid_at, now()), status = 'pending_fulfilment',
         stripe_payment_intent_id = coalesce($2, stripe_payment_intent_id), updated_at = now() where id = $1`,
      [orderId, payment.paymentIntentId],
    );
    const items = await q<{ sku: string; quantity: number; unit_cents: number }>(
      db,
      "select sku, quantity, unit_cents from public.order_items where order_id = $1 order by sku",
      [orderId],
    );
    const who = await q1<{ full_name: string | null; workspace_name: string | null }>(
      db,
      `select p.full_name, w.name as workspace_name from public.profiles p
         left join public.workspaces w on w.id = $2 where p.id = $1`,
      [order.buyer_id, order.workspace_id],
    );
    return {
      kind: "go" as const,
      order: { ...order, stripe_payment_intent_id: payment.paymentIntentId ?? order.stripe_payment_intent_id },
      items,
      who,
    };
  });
  if (locked.kind === "missing") return { orderId, status: "not_found", needsAttention: false };
  if (locked.kind === "done" || locked.kind === "mismatch") return current(orderId);
  if (locked.kind === "paid_cancelled") {
    try {
      const refund = await getPayments().refund({ paymentIntentId: locked.paymentIntentId, idempotencyKey: `refund-${orderId}` });
      await withService((db) =>
        db.query("update public.orders set status = 'refunded', stripe_refund_id = $2, updated_at = now() where id = $1", [orderId, refund.refundId]),
      );
    } catch (err) {
      await withService((db) =>
        db.query(
          "update public.orders set attention_kind = 'refund_failed', attention_reason = $2, updated_at = now() where id = $1",
          [orderId, `Paid after cancellation and refund failed: ${err instanceof Error ? err.message : String(err)}`],
        ),
      );
    }
    return current(orderId);
  }

  const { order, items, who } = locked;
  const number = Number(order.number);

  let result: CreateOrderResult;
  try {
    result = await getAcrium().createOrder({
      idempotencyKey: `${order.id}:${order.acrium_key_attempt}`,
      externalRef: orderRef(number),
      items: items.map((i) => ({ sku: i.sku, quantity: i.quantity, unitPriceCents: i.unit_cents })),
      customer: { name: who?.full_name ?? null, email: order.buyer_email, company: who?.workspace_name ?? null },
      customerOrderNumber: order.customer_order_number,
      note: order.customer_note,
    });
  } catch (err) {
    const e = err instanceof AcriumError ? err : null;
    const message = err instanceof Error ? err.message : String(err);
    const detail = ((err as { detail?: string }).detail ?? message).toString();
    if (e && (detail.includes("unknown_sku") || (e.status === 404 && /sku/i.test(detail)))) {
      // Treat like a stock failure: refund, record the unknown sku(s) as unavailable.
      const known = new Set<string>();
      const m = /unknown_sku[:\s]+([A-Za-z0-9_.-]+)/.exec(detail);
      if (m) known.add(m[1]!);
      const skus = known.size ? [...known] : items.map((i) => i.sku);
      const oos = skus.map((sku) => ({ sku, requested: items.find((i) => i.sku === sku)?.quantity ?? 0, available: 0 }));
      return refundForStock(order, oos);
    }
    if (detail.includes("idempotency_key_reused")) {
      const reason = "Acrium reported idempotency_key_reused; manual review needed";
      await withService((db) =>
        db.query(
          `update public.orders set acrium_key_attempt = acrium_key_attempt + 1, needs_attention = true,
             attention_kind = 'other', attention_reason = $2, acrium_error = $3, next_attempt_at = null, updated_at = now()
           where id = $1 and status = 'pending_fulfilment'`,
          [order.id, reason, message],
        ),
      );
      return { orderId, status: "pending_fulfilment", needsAttention: true, note: reason };
    }
    const attempts = order.fulfilment_attempts + 1;
    const config = e?.code === "write_not_allowed";
    const reason = config ? "Acrium API key lacks Allow writes" : `Acrium order failed (${e?.code ?? "unknown"}): ${message}`;
    const delay = backoffSeconds(attempts, e?.retryAfterSeconds ?? null);
    await withService((db) =>
      db.query(
        `update public.orders set fulfilment_attempts = $2, next_attempt_at = now() + make_interval(secs => $3),
           needs_attention = true, attention_kind = $6, attention_reason = $4, acrium_error = $5, updated_at = now()
         where id = $1 and status = 'pending_fulfilment'`,
        [order.id, attempts, delay, reason, message, config ? "config" : "acrium_retry"],
      ),
    );
    return { orderId, status: "pending_fulfilment", needsAttention: true, note: reason };
  }

  if (result.ok) {
    await withService((db) =>
      db.query(
        `update public.orders set status = 'confirmed', acrium_order_id = $2, acrium_error = null,
           next_attempt_at = null, needs_attention = $3, attention_reason = $4, attention_kind = $5, updated_at = now()
         where id = $1 and status = 'pending_fulfilment'`,
        [order.id, result.orderId, order.freight_quote_required, order.freight_quote_required ? "Freight quote needed" : null,
          order.freight_quote_required ? "freight_quote" : null],
      ),
    );
    return { orderId, status: "confirmed", needsAttention: order.freight_quote_required };
  }

  return refundForStock(order, result.items);
}

async function refundForStock(
  order: OrderRow,
  oos: { sku: string; requested: number; available: number }[],
): Promise<FulfilResult> {
  const orderId = order.id;
  const pi = order.stripe_payment_intent_id;
  try {
    if (!pi) throw new Error("no payment intent recorded");
    const refund = await getPayments().refund({ paymentIntentId: pi, idempotencyKey: `refund-${order.id}` });
    await withService((db) =>
      db.query(
        `update public.orders set status = 'refunded', stripe_refund_id = $2, out_of_stock = $3::jsonb,
           acrium_key_attempt = acrium_key_attempt + 1,
           next_attempt_at = null, needs_attention = false, attention_reason = null, attention_kind = null, updated_at = now()
         where id = $1 and status = 'pending_fulfilment'`,
        [order.id, refund.refundId, JSON.stringify(oos)],
      ),
    );
    return { orderId, status: "refunded", needsAttention: false };
  } catch (err) {
    const reason = `Out of stock and refund failed: ${err instanceof Error ? err.message : String(err)}`;
    await withService((db) =>
      db.query(
        `update public.orders set needs_attention = true, attention_kind = 'refund_failed', attention_reason = $2,
           out_of_stock = $3::jsonb, updated_at = now()
         where id = $1 and status = 'pending_fulfilment'`,
        [order.id, reason, JSON.stringify(oos)],
      ),
    );
    return { orderId, status: "pending_fulfilment", needsAttention: true, note: reason };
  }
}

/** Retry paid orders whose Acrium call failed. Max 20 per run. */
export async function retryPendingFulfilment(now: Date = new Date()): Promise<{ attempted: number; results: FulfilResult[] }> {
  const due = await withService((db) =>
    q<{ id: string; stripe_checkout_session_id: string; stripe_payment_intent_id: string | null }>(
      db,
      `select id, stripe_checkout_session_id, stripe_payment_intent_id from public.orders
       where status = 'pending_fulfilment' and paid_at is not null and stripe_checkout_session_id is not null
         and attention_kind is distinct from 'other' and attention_kind is distinct from 'refund_failed'
         and (next_attempt_at is null or next_attempt_at <= $1)
       order by next_attempt_at nulls first limit 20`,
      [now.toISOString()],
    ),
  );
  const results: FulfilResult[] = [];
  for (const o of due) {
    try {
      results.push(await fulfilOrder(o.id, { paymentIntentId: o.stripe_payment_intent_id, sessionId: o.stripe_checkout_session_id }));
    } catch (err) {
      results.push({ orderId: o.id, status: "pending_fulfilment", needsAttention: true, note: err instanceof Error ? err.message : String(err) });
    }
  }
  return { attempted: due.length, results };
}
