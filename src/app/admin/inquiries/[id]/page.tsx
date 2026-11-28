import Link from "next/link";
import { notFound } from "next/navigation";
import { requireAdmin } from "@/lib/auth";
import { q1, withUser } from "@/lib/db";
import { getStorage } from "@/lib/storage";
import { Flash, H1, when } from "@/lib/admin/ui";
import { first } from "@/lib/admin/util";
import { setInquiryStatus } from "../actions";

const isUuid = (s: string) => /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(s);

export default async function InquiryDetail({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { id } = await params;
  const admin = await requireAdmin(`/admin/inquiries/${id}`);
  if (!isUuid(id)) notFound();
  const sp = await searchParams;
  const i = await withUser(admin.id, (db) =>
    q1<{ id: string; type: string; product_sku: string | null; name: string; email: string; company: string | null; message: string; file_paths: string[]; status: string; created_at: Date }>(
      db,
      "select id, type, product_sku, name, email, company, message, file_paths, status, created_at from public.inquiries where id = $1",
      [id],
    ),
  );
  if (!i) notFound();
  const files = await Promise.all(
    i.file_paths.map(async (path) => {
      let url: string | null = null;
      try {
        url = await getStorage().signedUrl("inquiry-files", path, 600);
      } catch {
        url = null;
      }
      return { path, url };
    }),
  );
  return (
    <>
      <H1 right={<Link href="/admin/inquiries" className="text-sm text-ice-dim">All inquiries</Link>}>{i.type}</H1>
      <Flash error={first(sp.error)} ok={first(sp.ok)} />
      <dl className="card grid gap-x-6 gap-y-2 p-4 text-sm sm:grid-cols-2">
        <div><dt className="text-ice-dim">Name</dt><dd>{i.name}</dd></div>
        <div><dt className="text-ice-dim">Email</dt><dd><a className="text-cobalt-bright" href={`mailto:${i.email}`}>{i.email}</a></dd></div>
        <div><dt className="text-ice-dim">Company</dt><dd>{i.company ?? "-"}</dd></div>
        <div><dt className="text-ice-dim">Product</dt><dd className="mono">{i.product_sku ?? "-"}</dd></div>
        <div><dt className="text-ice-dim">Created</dt><dd>{when(i.created_at)}</dd></div>
      </dl>
      <p className="card mt-4 whitespace-pre-wrap break-words p-4 text-sm">{i.message}</p>
      {files.length ? (
        <ul className="mt-4 space-y-1 text-sm">
          {files.map((f) => (
            <li key={f.path}>
              {f.url ? <a className="mono text-cobalt-bright" href={f.url}>{f.path.split("/").pop()}</a> : <span className="mono text-ice-dim">{f.path} (unavailable)</span>}
            </li>
          ))}
        </ul>
      ) : null}
      <form action={setInquiryStatus} className="mt-6 flex items-end gap-3">
        <input type="hidden" name="id" value={i.id} />
        <div className="w-48">
          <label className="label" htmlFor="status">Status</label>
          <select id="status" name="status" className="select" defaultValue={i.status}>
            <option value="new">new</option>
            <option value="in_progress">in_progress</option>
            <option value="closed">closed</option>
          </select>
        </div>
        <button className="btn btn-primary">Save</button>
      </form>
    </>
  );
}
