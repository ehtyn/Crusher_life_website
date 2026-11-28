import { NextResponse } from "next/server";
import { q1, withService } from "@/lib/db";
import { fulfilOrder } from "@/lib/fulfilment";
import { getPayments } from "@/lib/payments";
import type { PaymentEvent } from "@/lib/payments";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const raw = await request.text();
  const sig = request.headers.get("stripe-signature");
  let event: PaymentEvent;
  try {
    event = await getPayments().parseWebhook(raw, sig);
  } catch {
    return NextResponse.json({ error: "invalid signature" }, { status: 400 });
  }
  try {
    const orderId = event.type === "ignored" ? null : event.orderId;
    const known = await withService(async (db) => {
      const inserted = await q1<{ id: string }>(
        db,
        `insert into public.payment_events (id, type, order_id)
         values ($1, $2, (select id from public.orders where id::text = $3)) on conflict (id) do nothing returning id`,
        [event.id, event.type === "ignored" ? event.rawType : event.type, orderId],
      );
      if (inserted) return false;
      const row = await q1<{ processed_at: string | null }>(db, "select processed_at from public.payment_events where id = $1", [event.id]);
      return !!row?.processed_at;
    });
    if (known) return NextResponse.json({ received: true, duplicate: true });

    let outcome: unknown = null;
    if (event.type === "checkout.completed") {
      outcome = await fulfilOrder(event.orderId, { paymentIntentId: event.paymentIntentId, sessionId: event.sessionId, amountTotalCents: event.amountTotalCents });
    } else if (event.type === "checkout.expired") {
      await withService((db) =>
        db.query(
          "update public.orders set status = 'cancelled', updated_at = now() where id::text = $1 and status = 'pending_payment'",
          [event.orderId],
        ),
      );
    }
    await withService((db) => db.query("update public.payment_events set processed_at = now() where id = $1", [event.id]));
    return NextResponse.json({ received: true, outcome });
  } catch (err) {
    console.error("stripe webhook failed", err);
    return NextResponse.json({ error: "processing failed" }, { status: 500 });
  }
}
