import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { AddToCart } from "@/components/add-to-cart";
import { Alias } from "@/components/alias";
import { Price } from "@/components/price";
import { ProductImage } from "@/components/product-image";
import { Stock } from "@/components/stock";
import { getCurrentUser } from "@/lib/auth";
import { categoryLabel } from "@/lib/catalog";
import { imageSourcesFor } from "@/lib/storefront/media";
import { getPartBySku } from "@/lib/storefront/queries";

type Params = Promise<{ sku: string }>;

function decode(raw: string): string | null {
  try {
    return decodeURIComponent(raw);
  } catch {
    return null;
  }
}

export async function generateMetadata({ params }: { params: Params }): Promise<Metadata> {
  const sku = decode((await params).sku);
  return { title: sku ?? "Part" };
}

export default async function PartPage({ params }: { params: Params }) {
  const sku = decode((await params).sku);
  if (!sku) notFound();
  const user = await getCurrentUser();
  const part = await getPartBySku(sku, user);
  if (!part) notFound();
  const out = part.quantity <= 0;

  return (
    <main className="shell py-10 md:py-16">
      <nav aria-label="Breadcrumb" className="tag mb-8 flex gap-2">
        <Link href="/parts" className="hover:text-ice">
          Parts
        </Link>
        <span aria-hidden="true">/</span>
        <Link href={`/parts?category=${encodeURIComponent(part.category ?? "")}`} className="hover:text-ice">
          {categoryLabel(part.category)}
        </Link>
      </nav>
      <article data-testid="product-card" data-sku={part.sku} className="grid gap-10 lg:grid-cols-[1.15fr_1fr] lg:gap-16">
        <div className="ticks border border-line">
          <ProductImage sources={imageSourcesFor(part)} label={categoryLabel(part.category)} priority className="aspect-[4/3]" />
        </div>
        <div className="flex flex-col">
          <p className="mono text-sm text-ice-faint">{part.sku}</p>
          <h1 className="heading mt-3">{part.name}</h1>
          <div className="mt-4">
            <Alias aliasSku={part.aliasSku} aliasName={part.aliasName} />
          </div>
          <div className="rule my-8" />
          <Price listCents={part.priceCents} yourCents={part.yourUnitCents} size="lg" />
          <div className="mt-4">
            <Stock quantity={part.quantity} unit={part.unit} />
          </div>
          <div className="mt-8 max-w-sm">
            <AddToCart sku={part.sku} disabled={out} max={part.quantity} />
          </div>
          {part.description && <p className="mt-10 max-w-prose leading-relaxed text-ice-dim">{part.description}</p>}
          <dl className="mt-10 grid grid-cols-2 gap-px border border-line bg-line text-sm">
            {[
              ["SKU", part.sku],
              ["Category", categoryLabel(part.category)],
              ["Unit", part.unit ?? "each"],
              ["On hand", String(Math.max(0, part.quantity))],
            ].map(([k, v]) => (
              <div key={k} className="bg-carbon p-4">
                <dt className="tag">{k}</dt>
                <dd className="mono mt-1 text-ice">{v}</dd>
              </div>
            ))}
          </dl>
        </div>
      </article>
    </main>
  );
}
