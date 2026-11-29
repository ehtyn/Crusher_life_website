import Link from "next/link";
import { categoryLabel } from "@/lib/catalog";
import { imageSourcesFor } from "@/lib/storefront/media";
import type { StorefrontProduct } from "@/lib/storefront/queries";
import { AddToCart } from "./add-to-cart";
import { Alias } from "./alias";
import { Price } from "./price";
import { ProductImage } from "./product-image";
import { Stock } from "./stock";

export function PartCard({ product, priority = false }: { product: StorefrontProduct; priority?: boolean }) {
  const href = `/parts/${encodeURIComponent(product.sku)}`;
  const out = product.quantity <= 0;
  return (
    <article data-testid="product-card" data-sku={product.sku} className="panel-link group flex flex-col">
      <Link href={href} className="block" tabIndex={-1} aria-hidden="true">
        <ProductImage
          sources={imageSourcesFor(product, undefined, "thumb")}
          label={categoryLabel(product.category)}
          priority={priority}
          className={`aspect-[4/3] border-b border-line ${out ? "opacity-60" : ""}`}
        />
      </Link>
      <div className="flex flex-1 flex-col gap-3 p-4">
        <div className="flex items-center justify-between gap-3">
          <span className="mono text-xs text-ice-faint">{product.sku}</span>
          <span className="tag truncate">{categoryLabel(product.category)}</span>
        </div>
        <h2 className="text-base font-semibold leading-snug">
          <Link href={href} className="hover:text-cobalt-bright">
            {product.name}
          </Link>
        </h2>
        <Alias aliasSku={product.aliasSku} aliasName={product.aliasName} />
        <div className="mt-auto flex flex-col gap-3 pt-2">
          <div className="flex items-end justify-between gap-3">
            <Price listCents={product.priceCents} yourCents={product.yourUnitCents} />
          </div>
          <Stock quantity={product.quantity} unit={product.unit} />
          <AddToCart sku={product.sku} disabled={out} max={product.quantity} compact />
        </div>
      </div>
    </article>
  );
}

export function MachineCard({ product, priority = false }: { product: StorefrontProduct; priority?: boolean }) {
  const href = `/machines/${product.slug}`;
  return (
    <article data-testid="product-card" data-sku={product.sku} className="panel-link group relative">
      <ProductImage
        sources={imageSourcesFor(product, undefined, "thumb")}
        label={categoryLabel(product.category)}
        priority={priority}
        className="aspect-[16/11] border-b border-line transition-transform"
      />
      <div className="flex flex-col gap-3 p-5">
        <div className="flex items-center justify-between gap-3">
          <span className="mono text-xs text-ice-faint">{product.sku}</span>
          <span className="tag">{categoryLabel(product.category)}</span>
        </div>
        <h2 className="text-lg font-semibold leading-snug">
          <Link href={href} className="after:absolute after:inset-0 group-hover:text-cobalt-bright">
            {product.name}
          </Link>
        </h2>
        <div className="flex items-end justify-between gap-3">
          <Price listCents={product.priceCents} yourCents={null} />
          <Stock quantity={product.quantity} />
        </div>
      </div>
    </article>
  );
}
