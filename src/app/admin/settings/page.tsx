import { requireAdmin } from "@/lib/auth";
import { q, q1, withUser } from "@/lib/db";
import { REGIONS } from "@/lib/catalog";
import { formatBps, formatCents } from "@/lib/money";
import { Flash, H1, H2, Scroll } from "@/lib/admin/ui";
import { first } from "@/lib/admin/util";
import { deleteFreightRule, deleteTaxRate, saveFreeThreshold, saveFreightRule, saveTaxRate } from "./actions";

export const metadata = { title: "Settings" };

const FREIGHT_LABEL: Record<string, string> = { per_order: "Per order", per_unit: "Per unit", quoted: "Quoted after order" };

export default async function SettingsPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const admin = await requireAdmin("/admin/settings");
  const sp = await searchParams;
  const data = await withUser(admin.id, async (db) => ({
    tax: await q<{ id: string; region: string | null; label: string | null; rate_bps: number }>(db, "select id, region, label, rate_bps from public.tax_rates order by region nulls first"),
    freight: await q<{ id: string; category: string | null; type: string; amount_cents: number }>(db, "select id, category, type, amount_cents from public.freight_rules order by category nulls first"),
    categories: await q<{ category: string }>(db, "select distinct category from public.products where category is not null order by 1"),
    threshold: await q1<{ value: unknown }>(db, "select value from public.settings where key = 'free_freight_threshold_cents'"),
  }));
  const thr = typeof data.threshold?.value === "number" ? data.threshold.value : null;
  const regionLabel = (code: string | null) => (code ? `${REGIONS.find((r) => r.code === code)?.label ?? code} (${code})` : "Default");
  return (
    <>
      <H1>Settings</H1>
      <Flash error={first(sp.error)} ok={first(sp.ok)} />

      <H2>Tax</H2>
      <Scroll>
        <table className="table">
          <thead><tr><th>Region</th><th>Rate</th><th></th></tr></thead>
          <tbody>
            {data.tax.map((t) => (
              <tr key={t.id}>
                <td>{regionLabel(t.region)}</td>
                <td>{formatBps(t.rate_bps)}</td>
                <td className="text-right">
                  <form action={deleteTaxRate}>
                    <input type="hidden" name="id" value={t.id} />
                    <button className="btn btn-sm btn-danger">Delete</button>
                  </form>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </Scroll>
      <form action={saveTaxRate} className="mt-3 grid gap-3 sm:grid-cols-[1.5fr_1fr_auto] sm:items-end">
        <div>
          <label className="label" htmlFor="region">Region (saving an existing region edits it)</label>
          <select id="region" name="region" className="select">
            <option value="">Default rate</option>
            {REGIONS.map((r) => <option key={r.code} value={r.code}>{r.label} ({r.code})</option>)}
          </select>
        </div>
        <div><label className="label" htmlFor="rate">Rate %</label><input id="rate" name="rate" className="input" inputMode="decimal" required placeholder="8.25" /></div>
        <button className="btn btn-primary">Save</button>
      </form>

      <H2>Freight</H2>
      <Scroll>
        <table className="table">
          <thead><tr><th>Category</th><th>Type</th><th>Amount</th><th></th></tr></thead>
          <tbody>
            {data.freight.map((f) => (
              <tr key={f.id}>
                <td>{f.category ?? "All items"}</td>
                <td>{FREIGHT_LABEL[f.type] ?? f.type}</td>
                <td>{f.type === "quoted" ? "-" : formatCents(f.amount_cents)}</td>
                <td className="text-right">
                  <form action={deleteFreightRule}>
                    <input type="hidden" name="id" value={f.id} />
                    <button className="btn btn-sm btn-danger">Delete</button>
                  </form>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </Scroll>
      <form action={saveFreightRule} className="mt-3 grid gap-3 sm:grid-cols-[1.5fr_1fr_1fr_auto] sm:items-end">
        <div>
          <label className="label" htmlFor="category">Category (saving an existing one edits it)</label>
          <select id="category" name="category" className="select">
            <option value="">All items</option>
            {data.categories.map((c) => <option key={c.category} value={c.category}>{c.category}</option>)}
          </select>
        </div>
        <div>
          <label className="label" htmlFor="type">Type</label>
          <select id="type" name="type" className="select">
            <option value="per_order">Per order</option>
            <option value="per_unit">Per unit</option>
            <option value="quoted">Quoted after order</option>
          </select>
        </div>
        <div><label className="label" htmlFor="amount">Amount $</label><input id="amount" name="amount" className="input" inputMode="decimal" placeholder="45.00" /></div>
        <button className="btn btn-primary">Save</button>
      </form>

      <H2>Free freight threshold</H2>
      <form action={saveFreeThreshold} className="flex flex-wrap items-end gap-3">
        <div className="w-full sm:w-56"><label className="label" htmlFor="threshold">Order parts total $ (blank = none)</label><input id="threshold" name="threshold" className="input" inputMode="decimal" defaultValue={thr === null ? "" : (thr / 100).toFixed(2)} /></div>
        <button className="btn btn-primary">Save</button>
      </form>
    </>
  );
}
