import { notFound } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { REGIONS } from "@/lib/catalog";
import { q, q1, withUser } from "@/lib/db";
import { mapOrder, orderRef } from "@/lib/db/mappers";
import { formatCents } from "@/lib/money";
import { Totals } from "@/app/cart/summary";
import { AutoRefresh } from "./auto-refresh";
import { orderStatusDot, orderStatusLabel } from "./status";

export const metadata = { title: "Order" };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export default async function OrderPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!UUID.test(id)) notFound();
  const user = await requireUser(`/order/${id}`);
  const order = await withUser(user.id, async (db) => {
    const o = await q1(db, "select * from public.orders where id = $1", [id]);
    if (!o) return null;
    const items = await q(db, "select * from public.order_items where order_id = $1 order by sku", [id]);
    return mapOrder(o, items);
  });
  if (!order) notFound();

  const region = REGIONS.find((r) => r.code === order.taxRegion)?.label ?? order.taxRegion;
  const nameOf = (sku: string) => order.items.find((i) => i.sku === sku)?.name ?? sku;
  const placed = new Date(order.createdAt).toLocaleDateString("en-US", { year: "numeric", month: "short", day: "numeric" });

  return (
    <main className="shell py-10 md:py-16">
      {order.status === "pending_payment" && (
        <>
          <AutoRefresh />
          <noscript><meta httpEquiv="refresh" content="3" /></noscript>
        </>
      )}
      <p className="tag">Order</p>
      <h1 className="heading mt-3" data-testid="order-ref">{orderRef(order.number)}</h1>
      <p className="mt-3 flex items-center gap-2 text-sm">
        <span className={`dot ${orderStatusDot(order.status)}`} aria-hidden />
        <span data-testid="order-status">{orderStatusLabel(order.status)}</span>
      </p>
      {order.status === "pending_payment" && <p className="tag mt-2">Waiting for payment confirmation</p>}
      <div className="rule mt-8" />

      {order.status === "refunded" && order.outOfStock && order.outOfStock.length > 0 && (
        <div className="notice notice-error mt-8" role="alert" data-testid="order-out-of-stock">
          <p>We refunded your payment: {order.outOfStock.map((o) => nameOf(o.sku)).join(", ")} ran out.</p>
          <ul className="mono mt-2 text-xs">
            {order.outOfStock.map((o) => (
              <li key={o.sku}>{o.sku} · requested {o.requested} · available {o.available}</li>
            ))}
          </ul>
        </div>
      )}

      <dl className="mt-8 grid grid-cols-2 gap-x-6 gap-y-5 md:grid-cols-4">
        <div><dt className="tag">Placed</dt><dd className="mono mt-1 text-sm">{placed}</dd></div>
        {order.customerOrderNumber && (
          <div><dt className="tag">Your order number</dt><dd className="mono mt-1 text-sm" data-testid="order-customer-number">{order.customerOrderNumber}</dd></div>
        )}
        {region && <div><dt className="tag">Ship-to region</dt><dd className="mt-1 text-sm">{region}</dd></div>}
        {order.acriumOrderId && (
          <div><dt className="tag">Acrium reference</dt><dd className="mono mt-1 text-sm" data-testid="order-acrium-ref">{order.acriumOrderId}</dd></div>
        )}
        {order.customerNote && (
          <div className="col-span-2 md:col-span-4"><dt className="tag">Note</dt><dd className="mt-1 whitespace-pre-wrap text-sm">{order.customerNote}</dd></div>
        )}
      </dl>

      <div className="mt-10 grid gap-10 lg:grid-cols-[1fr_24rem]">
        <section aria-label="Order lines" className="min-w-0">
          <div className="tag hidden grid-cols-[1fr_5rem_8rem_8rem] gap-4 border-b border-line pb-2 md:grid">
            <span>Item</span><span className="text-right">Qty</span><span className="text-right">Unit</span><span className="text-right">Total</span>
          </div>
          <ul>
            {order.items.map((it) => (
              <li key={it.id} data-testid="order-line" data-sku={it.sku} className="grid gap-2 border-b border-line py-5 md:grid-cols-[1fr_5rem_8rem_8rem] md:gap-4">
                <div className="min-w-0">
                  <p className="font-medium">{it.name}</p>
                  <p className="mono mt-1 text-xs text-ice-dim">{it.sku}</p>
                  {it.aliasSku && (
                    <p className="mono mt-1 text-xs text-cobalt-bright">Your no. {it.aliasSku}{it.aliasName ? ` · ${it.aliasName}` : ""}</p>
                  )}
                </div>
                <div className="flex items-baseline justify-between md:block md:text-right">
                  <span className="tag md:hidden">Qty</span><span className="mono tabular-nums">{it.quantity}</span>
                </div>
                <div className="flex items-baseline justify-between md:block md:text-right">
                  <span className="tag md:hidden">Unit</span>
                  <div className="mono tabular-nums">
                    {it.discountUnitCents > 0 && <div className="text-xs text-ice-faint line-through">{formatCents(it.listUnitCents)}</div>}
                    <div>{formatCents(it.unitCents)}</div>
                  </div>
                </div>
                <div className="flex items-baseline justify-between md:block md:text-right">
                  <span className="tag md:hidden">Total</span><span className="mono tabular-nums font-semibold">{formatCents(it.lineCents)}</span>
                </div>
              </li>
            ))}
          </ul>
        </section>
        <aside className="card h-fit p-5">
          <Totals t={order} testIds={false} />
        </aside>
      </div>
    </main>
  );
}
