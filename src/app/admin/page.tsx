import Link from "next/link";
import { requireAdmin } from "@/lib/auth";
import { q, q1, withUser } from "@/lib/db";
import { orderRef } from "@/lib/db/mappers";
import { formatCents } from "@/lib/money";
import { Flash, H1, H2, Scroll, when } from "@/lib/admin/ui";
import { first } from "@/lib/admin/util";
import { resolveOrder } from "./orders/actions";

export const metadata = { title: "Admin" };

export default async function AdminInbox({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const admin = await requireAdmin();
  const sp = await searchParams;
  const data = await withUser(admin.id, async (db) => ({
    orders: await q<{ id: string; number: string; status: string; attention_reason: string | null; attention_kind: string | null; total_cents: number }>(
      db,
      "select id, number, status, attention_reason, attention_kind, total_cents from public.orders where needs_attention order by created_at desc limit 100",
    ),
    inquiries: await q<{ id: string; type: string; name: string; email: string; created_at: Date }>(
      db,
      "select id, type, name, email, created_at from public.inquiries where status = 'new' order by created_at desc limit 20",
    ),
    sync: await q1<{ started_at: Date; finished_at: Date | null; ok: boolean | null; items_seen: number; error: string | null }>(
      db,
      "select started_at, finished_at, ok, items_seen, error from public.sync_runs order by started_at desc limit 1",
    ),
  }));
  return (
    <>
      <H1>Inbox</H1>
      <Flash error={first(sp.error)} ok={first(sp.ok)} />
      {data.orders.some((o) => o.attention_kind === "config") ? (
        <p className="notice notice-error my-4" data-testid="config-error">
          Acrium is refusing orders: the API key lacks &ldquo;Allow writes&rdquo;. Paid orders are kept and retried once it is switched on.
        </p>
      ) : null}
      <H2>Needs attention ({data.orders.length})</H2>
      <Scroll>
        <table className="table">
          <thead><tr><th>Order</th><th>Status</th><th>Reason</th><th>Total</th><th></th></tr></thead>
          <tbody>
            {data.orders.map((o) => (
              <tr key={o.id}>
                <td><Link className="mono text-cobalt-bright" href={`/admin/orders/${o.id}`}>{orderRef(Number(o.number))}</Link></td>
                <td>{o.status}</td>
                <td>{o.attention_kind === "config" ? <strong className="text-danger">Config: </strong> : null}{o.attention_reason ?? ""}</td>
                <td>{formatCents(o.total_cents)}</td>
                <td>
                  <form action={resolveOrder}>
                    <input type="hidden" name="id" value={o.id} />
                    <input type="hidden" name="from" value="inbox" />
                    <button className="btn btn-sm">Mark resolved</button>
                  </form>
                </td>
              </tr>
            ))}
            {data.orders.length === 0 ? <tr><td colSpan={5} className="text-ice-dim">Nothing.</td></tr> : null}
          </tbody>
        </table>
      </Scroll>
      <H2>New inquiries ({data.inquiries.length})</H2>
      <Scroll>
        <table className="table">
          <thead><tr><th>Type</th><th>Name</th><th>Email</th><th>Created</th></tr></thead>
          <tbody>
            {data.inquiries.map((i) => (
              <tr key={i.id}>
                <td><Link className="text-cobalt-bright" href={`/admin/inquiries/${i.id}`}>{i.type}</Link></td>
                <td>{i.name}</td>
                <td>{i.email}</td>
                <td>{when(i.created_at)}</td>
              </tr>
            ))}
            {data.inquiries.length === 0 ? <tr><td colSpan={4} className="text-ice-dim">Nothing.</td></tr> : null}
          </tbody>
        </table>
      </Scroll>
      <H2>Last sync</H2>
      <div className="card p-4 text-sm">
        {data.sync ? (
          <p>
            <span className={data.sync.ok ? "text-ok" : data.sync.ok === false ? "text-danger" : "text-warn"}>
              {data.sync.ok ? "OK" : data.sync.ok === false ? "Failed" : "Running"}
            </span>{" "}
            <span className="mono text-ice-dim">{when(data.sync.started_at)}</span> · {data.sync.items_seen} items
            {data.sync.error ? <span className="text-danger"> · {data.sync.error.slice(0, 200)}</span> : null}
          </p>
        ) : (
          <p className="text-ice-dim">No sync yet.</p>
        )}
      </div>
    </>
  );
}
