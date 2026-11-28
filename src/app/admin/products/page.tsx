import Link from "next/link";
import { requireAdmin } from "@/lib/auth";
import { q, withUser } from "@/lib/db";
import { formatCents } from "@/lib/money";
import { H1, Scroll } from "@/lib/admin/ui";
import { first } from "@/lib/admin/util";

export const metadata = { title: "Products" };
const PAGE = 100;

export default async function ProductsPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const admin = await requireAdmin("/admin/products");
  const sp = await searchParams;
  const search = (first(sp.q) ?? "").trim().slice(0, 100);
  const page = Math.max(0, Number.parseInt(first(sp.page) ?? "0", 10) || 0);
  const like = `%${search.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;
  const rows = await withUser(admin.id, (db) =>
    q<{ sku: string; name: string; category: string | null; kind: string; quantity: number; price_cents: number; active: boolean; photo: boolean }>(
      db,
      `select sku, name, category, kind, quantity, price_cents, active,
              (photo_override_url is not null or cardinality(image_urls) > 0) as photo
       from public.products
       where $1 = '' or sku ilike $2 or name ilike $2 or category ilike $2
       order by sku limit ${PAGE + 1} offset $3`,
      [search, like, page * PAGE],
    ),
  );
  const more = rows.length > PAGE;
  const shown = rows.slice(0, PAGE);
  const href = (p: number) => `/admin/products?${new URLSearchParams({ ...(search ? { q: search } : {}), page: String(p) })}`;
  return (
    <>
      <H1>Products</H1>
      <form method="get" className="mb-4 flex gap-3">
        <input name="q" defaultValue={search} className="input sm:max-w-sm" placeholder="Search SKU, name, category" aria-label="Search" />
        <button className="btn">Search</button>
      </form>
      <Scroll>
        <table className="table">
          <thead><tr><th>SKU</th><th>Name</th><th>Category</th><th>Kind</th><th>Qty</th><th>Price</th><th>Active</th><th>Photo</th></tr></thead>
          <tbody>
            {shown.map((p) => (
              <tr key={p.sku}>
                <td><Link className="mono text-cobalt-bright" href={`/admin/products/${encodeURIComponent(p.sku)}`}>{p.sku}</Link></td>
                <td>{p.name}</td>
                <td>{p.category ?? ""}</td>
                <td>{p.kind}</td>
                <td>{p.quantity}</td>
                <td>{formatCents(p.price_cents)}</td>
                <td>{p.active ? "yes" : "no"}</td>
                <td>{p.photo ? "yes" : <span className="text-warn">no</span>}</td>
              </tr>
            ))}
            {shown.length === 0 ? <tr><td colSpan={8} className="text-ice-dim">None.</td></tr> : null}
          </tbody>
        </table>
      </Scroll>
      <div className="mt-3 flex gap-4 text-sm">
        {page > 0 ? <Link className="text-cobalt-bright" href={href(page - 1)}>Previous</Link> : null}
        {more ? <Link className="text-cobalt-bright" href={href(page + 1)}>Next</Link> : null}
      </div>
    </>
  );
}
