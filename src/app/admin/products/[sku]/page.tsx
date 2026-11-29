import Link from "next/link";
import { notFound } from "next/navigation";
import { requireAdmin } from "@/lib/auth";
import { q1, withUser } from "@/lib/db";
import { formatCents } from "@/lib/money";
import { Flash, H1 } from "@/lib/admin/ui";
import { first } from "@/lib/admin/util";
import { removePhoto, uploadPhoto } from "../actions";

export default async function ProductDetail({
  params,
  searchParams,
}: {
  params: Promise<{ sku: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { sku: raw } = await params;
  let sku = raw;
  try {
    sku = decodeURIComponent(raw);
  } catch {
    notFound();
  }
  const admin = await requireAdmin(`/admin/products/${raw}`);
  const sp = await searchParams;
  const p = await withUser(admin.id, (db) =>
    q1<{ sku: string; name: string; category: string | null; kind: string; quantity: number; price_cents: number; photo_override_url: string | null; photo_override_thumb_url: string | null; image_urls: string[]; image_thumb_urls: string[] }>(
      db,
      "select sku, name, category, kind, quantity, price_cents, photo_override_url, photo_override_thumb_url, image_urls, image_thumb_urls from public.products where sku = $1",
      [sku],
    ),
  );
  if (!p) notFound();
  const current = p.photo_override_url ? (p.photo_override_thumb_url ?? p.photo_override_url) : (p.image_thumb_urls[0] ?? p.image_urls[0] ?? null);
  return (
    <>
      <H1 right={<Link href="/admin/products" className="text-sm text-ice-dim">All products</Link>}>{p.name}</H1>
      <Flash error={first(sp.error)} ok={first(sp.ok)} />
      <dl className="card grid gap-2 p-4 text-sm sm:grid-cols-2">
        <div><dt className="text-ice-dim">SKU</dt><dd className="mono">{p.sku}</dd></div>
        <div><dt className="text-ice-dim">Category</dt><dd>{p.category ?? "-"}</dd></div>
        <div><dt className="text-ice-dim">Qty</dt><dd>{p.quantity}</dd></div>
        <div><dt className="text-ice-dim">Price</dt><dd>{formatCents(p.price_cents)}</dd></div>
      </dl>
      <div className="mt-4 card p-4">
        {current ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={current} alt={p.name} className="mb-4 max-h-64 rounded-md object-contain" />
        ) : (
          <p className="mb-4 text-sm text-ice-dim">No photo.</p>
        )}
        <form action={uploadPhoto} className="flex flex-wrap items-end gap-3">
          <input type="hidden" name="sku" value={p.sku} />
          <div>
            <label className="label" htmlFor="photo">Fallback photo (JPEG, PNG, WebP, 4 MB max; resized for the site)</label>
            <input id="photo" name="photo" type="file" accept="image/*" required className="text-sm" />
          </div>
          <button className="btn btn-primary">Upload</button>
        </form>
        {p.photo_override_url ? (
          <form action={removePhoto} className="mt-3">
            <input type="hidden" name="sku" value={p.sku} />
            <button className="btn btn-sm btn-danger">Remove fallback photo</button>
          </form>
        ) : null}
      </div>
    </>
  );
}
