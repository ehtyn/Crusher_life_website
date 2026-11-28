import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { InquiryForm } from "@/components/inquiry-form";
import { Price } from "@/components/price";
import { ProductImage } from "@/components/product-image";
import { Stock } from "@/components/stock";
import { Turntable } from "@/components/turntable";
import { getCurrentUser } from "@/lib/auth";
import { categoryLabel, mediaSlugForProduct } from "@/lib/catalog";
import { imageSourcesFor, modelTurntable } from "@/lib/storefront/media";
import { getMachineBySlug } from "@/lib/storefront/queries";

type Params = Promise<{ slug: string }>;

export async function generateMetadata({ params }: { params: Params }): Promise<Metadata> {
  const { slug } = await params;
  const m = await getMachineBySlug(slug, null).catch(() => null);
  return { title: m?.name ?? "Machine" };
}

export default async function MachinePage({ params }: { params: Params }) {
  const { slug } = await params;
  const user = await getCurrentUser();
  const machine = await getMachineBySlug(slug, user);
  if (!machine) notFound();
  const mediaSlug = mediaSlugForProduct(machine.category, machine.name);
  // Turntable only when nothing more specific (a real photo) is shown.
  const turntable = mediaSlug && !machine.photoOverrideUrl && !machine.imageUrls[0] ? modelTurntable(mediaSlug) : null;

  return (
    <main className="shell py-10 md:py-16">
      <nav aria-label="Breadcrumb" className="tag mb-8 flex gap-2">
        <Link href="/machines" className="hover:text-ice">
          Machines
        </Link>
        <span aria-hidden="true">/</span>
        <span>{categoryLabel(machine.category)}</span>
      </nav>
      <article data-testid="product-card" data-sku={machine.sku} className="grid gap-10 lg:grid-cols-[1.25fr_1fr] lg:gap-16">
        <div className="lg:sticky lg:top-24 lg:self-start">
          <div className="ticks relative aspect-[4/3] border border-line">
            <ProductImage sources={imageSourcesFor(machine)} label={categoryLabel(machine.category)} priority className="h-full w-full" />
            {turntable && <Turntable webm={turntable.webm} mp4={turntable.mp4} />}
          </div>
        </div>
        <div className="flex flex-col">
          <p className="mono text-sm text-ice-faint">{machine.sku}</p>
          <h1 className="heading mt-3">{machine.name}</h1>
          <div className="mt-6 flex flex-wrap items-center gap-x-8 gap-y-3">
            <Price listCents={machine.priceCents} yourCents={null} size="lg" />
            <Stock quantity={machine.quantity} />
          </div>
          {machine.description && <p className="mt-8 max-w-prose leading-relaxed text-ice-dim">{machine.description}</p>}
          <div className="rule my-10" />
          <InquiryForm mode="machine" productSku={machine.sku} />
        </div>
      </article>
    </main>
  );
}
