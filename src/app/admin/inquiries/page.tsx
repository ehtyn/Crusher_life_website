import Link from "next/link";
import { requireAdmin } from "@/lib/auth";
import { q, withUser } from "@/lib/db";
import { H1, Scroll, when } from "@/lib/admin/ui";

export const metadata = { title: "Inquiries" };

export default async function InquiriesPage() {
  const admin = await requireAdmin("/admin/inquiries");
  const rows = await withUser(admin.id, (db) =>
    q<{ id: string; type: string; name: string; email: string; company: string | null; product_sku: string | null; created_at: Date; status: string }>(
      db,
      "select id, type, name, email, company, product_sku, created_at, status from public.inquiries order by (status = 'closed'), created_at desc limit 200",
    ),
  );
  return (
    <>
      <H1>Inquiries</H1>
      <Scroll>
        <table className="table">
          <thead><tr><th>Type</th><th>Name</th><th>Email</th><th>Company</th><th>Product</th><th>Created</th><th>Status</th></tr></thead>
          <tbody>
            {rows.map((i) => (
              <tr key={i.id}>
                <td><Link className="text-cobalt-bright" href={`/admin/inquiries/${i.id}`}>{i.type}</Link></td>
                <td>{i.name}</td>
                <td>{i.email}</td>
                <td>{i.company ?? ""}</td>
                <td className="mono">{i.product_sku ?? ""}</td>
                <td className="whitespace-nowrap">{when(i.created_at)}</td>
                <td className={i.status === "new" ? "text-warn" : ""}>{i.status}</td>
              </tr>
            ))}
            {rows.length === 0 ? <tr><td colSpan={7} className="text-ice-dim">None.</td></tr> : null}
          </tbody>
        </table>
      </Scroll>
    </>
  );
}
