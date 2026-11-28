import Link from "next/link";
import { notFound } from "next/navigation";
import { requireAdmin } from "@/lib/auth";
import { q, q1, withUser } from "@/lib/db";
import { mapOrder, orderRef } from "@/lib/db/mappers";
import { formatBps, formatCents } from "@/lib/money";
import { Flash, H1, H2, Scroll, when } from "@/lib/admin/ui";
import { first } from "@/lib/admin/util";
import { cancelOrder, resolveOrder } from "../actions";

const isUuid = (s: string) => /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(s);

export default async function OrderDetail({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { id } = await params;
  const admin = await requireAdmin(`/admin/orders/${id}`);
  if (!isUuid(id)) notFound();
  const sp = await searchParams;
  const data = await withUser(admin.id, async (db) => {
    const row = await q1(db, "select o.*, w.name as workspace_name, o.stripe_checkout_session_id as stripe_session from public.orders o left join public.workspaces w on w.id = o.workspace_id where o.id = $1", [id]);
    if (!row) return null;
    const items = await q(db, "select * from public.order_items where order_id = $1 order by name", [id]);
    return { row, order: mapOrder(row, items) };
  });
  if (!data) notFound();
  const { row, order: o } = data;
  const kv = (k: string, v: React.ReactNode) => (
    <div className="flex justify-between gap-4 py-1"><dt className="text-ice-dim">{k}</dt><dd className="text-right">{v}</dd></div>
  );
  return (
    <>
      <H1 right={<Link href="/admin/orders" className="text-sm text-ice-dim">All orders</Link>}>{orderRef(o.number)}</H1>
      <Flash error={first(sp.error)} ok={first(sp.ok)} />
      {o.needsAttention ? (
        <div className="notice notice-error mb-4 flex flex-wrap items-center justify-between gap-3">
          <span>{o.attentionReason ?? "Needs attention"}</span>
          <form action={resolveOrder}>
            <input type="hidden" name="id" value={o.id} />
            <button className="btn btn-sm">Mark resolved</button>
          </form>
        </div>
      ) : null}
      <div className="grid gap-4 md:grid-cols-2">
        <dl className="card p-4 text-sm">
          {kv("Status", o.status)}
          {kv("Created", when(o.createdAt))}
          {kv("Paid", when(o.paidAt) || "-")}
          {kv("Buyer", o.buyerEmail)}
          {kv("Workspace", row.workspace_name ?? "-")}
          {kv("Customer order no.", o.customerOrderNumber ?? "-")}
          {kv("Note", o.customerNote ?? "-")}
        </dl>
        <dl className="card p-4 text-sm">
          {kv("List subtotal", formatCents(o.listSubtotalCents))}
          {kv("Discount", `-${formatCents(o.discountCents)}`)}
          {kv("Parts", formatCents(o.partsCents))}
          {kv("Freight", o.freightQuoteRequired ? "Quote required" : formatCents(o.freightCents))}
          {kv(`Tax ${o.taxRegion ?? ""} ${formatBps(o.taxRateBps)}`, formatCents(o.taxCents))}
          {kv("Total", <strong>{formatCents(o.totalCents)}</strong>)}
        </dl>
      </div>
      <H2>Lines</H2>
      <Scroll>
        <table className="table">
          <thead><tr><th>SKU</th><th>Name</th><th>Alias</th><th>Qty</th><th>List</th><th>Disc.</th><th>Unit</th><th>Line</th></tr></thead>
          <tbody>
            {o.items.map((i) => (
              <tr key={i.id}>
                <td className="mono">{i.sku}</td>
                <td>{i.name}</td>
                <td>{i.aliasSku ? <><span className="mono">{i.aliasSku}</span> <span className="text-ice-dim">{i.aliasName ?? ""}</span></> : ""}</td>
                <td>{i.quantity}</td>
                <td>{formatCents(i.listUnitCents)}</td>
                <td>{formatCents(i.discountUnitCents)}</td>
                <td>{formatCents(i.unitCents)}</td>
                <td>{formatCents(i.lineCents)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </Scroll>
      {o.outOfStock?.length ? (
        <>
          <H2>Out of stock</H2>
          <Scroll>
            <table className="table">
              <thead><tr><th>SKU</th><th>Requested</th><th>Available</th></tr></thead>
              <tbody>{o.outOfStock.map((s) => <tr key={s.sku}><td className="mono">{s.sku}</td><td>{s.requested}</td><td>{s.available}</td></tr>)}</tbody>
            </table>
          </Scroll>
        </>
      ) : null}
      <H2>References</H2>
      <dl className="card p-4 text-sm">
        {kv("Stripe session", <span className="mono break-all">{row.stripe_session ?? "-"}</span>)}
        {kv("Stripe payment intent", <span className="mono break-all">{row.stripe_payment_intent_id ?? "-"}</span>)}
        {kv("Stripe refund", <span className="mono break-all">{row.stripe_refund_id ?? "-"}</span>)}
        {kv("Acrium order", <span className="mono break-all">{o.acriumOrderId ?? "-"}</span>)}
        {row.acrium_error ? kv("Acrium error", <span className="text-danger">{String(row.acrium_error).slice(0, 300)}</span>) : null}
      </dl>
      {o.status === "pending_payment" ? (
        <form action={cancelOrder} className="mt-6">
          <input type="hidden" name="id" value={o.id} />
          <button className="btn btn-danger">Cancel order</button>
        </form>
      ) : null}
    </>
  );
}
