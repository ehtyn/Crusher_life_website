import Link from "next/link";
import { requireAdmin } from "@/lib/auth";
import { q, withUser } from "@/lib/db";
import { orderRef } from "@/lib/db/mappers";
import { formatCents } from "@/lib/money";
import { H1, Scroll, when } from "@/lib/admin/ui";
import { first } from "@/lib/admin/util";

export const metadata = { title: "Orders" };
const STATUSES = ["pending_payment", "confirmed", "pending_fulfilment", "refunded", "cancelled"];

export default async function OrdersPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const admin = await requireAdmin("/admin/orders");
  const sp = await searchParams;
  const status = STATUSES.includes(first(sp.status) ?? "") ? first(sp.status)! : "";
  const attention = first(sp.attention) === "1";
  const rows = await withUser(admin.id, (db) =>
    q<{ id: string; number: string; status: string; buyer_email: string; total_cents: number; customer_order_number: string | null; needs_attention: boolean; created_at: Date }>(
      db,
      `select id, number, status, buyer_email, total_cents, customer_order_number, needs_attention, created_at
       from public.orders
       where ($1 = '' or status = $1) and (not $2 or needs_attention)
       order by created_at desc limit 200`,
      [status, attention],
    ),
  );
  return (
    <>
      <H1>Orders</H1>
      <form className="mb-4 flex flex-wrap items-end gap-3" method="get">
        <div className="w-48">
          <label className="label" htmlFor="status">Status</label>
          <select id="status" name="status" className="select" defaultValue={status}>
            <option value="">All</option>
            {STATUSES.map((s) => <option key={s} value={s}>{s}</option>)}
          </select>
        </div>
        <label className="flex min-h-11 items-center gap-2 text-sm">
          <input type="checkbox" name="attention" value="1" defaultChecked={attention} /> Needs attention
        </label>
        <button className="btn">Filter</button>
      </form>
      <Scroll>
        <table className="table">
          <thead><tr><th>Order</th><th>Created</th><th>Status</th><th>Buyer</th><th>PO</th><th>Total</th><th></th></tr></thead>
          <tbody>
            {rows.map((o) => (
              <tr key={o.id}>
                <td><Link className="mono text-cobalt-bright" href={`/admin/orders/${o.id}`}>{orderRef(Number(o.number))}</Link></td>
                <td className="whitespace-nowrap">{when(o.created_at)}</td>
                <td>{o.status}</td>
                <td>{o.buyer_email}</td>
                <td>{o.customer_order_number ?? ""}</td>
                <td>{formatCents(o.total_cents)}</td>
                <td>{o.needs_attention ? <span className="text-warn">attention</span> : null}</td>
              </tr>
            ))}
            {rows.length === 0 ? <tr><td colSpan={7} className="text-ice-dim">No orders.</td></tr> : null}
          </tbody>
        </table>
      </Scroll>
    </>
  );
}
