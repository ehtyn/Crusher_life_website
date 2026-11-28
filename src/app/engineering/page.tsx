import type { Metadata } from "next";
import { InquiryForm } from "@/components/inquiry-form";
import { PageHead } from "@/components/page-head";
import { ProductImage } from "@/components/product-image";
import { modelStill } from "@/lib/storefront/media";

export const metadata: Metadata = { title: "Engineering" };

export default function EngineeringPage() {
  return (
    <main className="shell py-10 md:py-16">
      <PageHead index="03" tag="Engineering" title="Send us what keeps breaking." />
      <div className="grid gap-10 lg:grid-cols-[1fr_1.1fr] lg:gap-16">
        <div className="ticks hidden border border-line lg:block lg:self-start">
          <ProductImage sources={[modelStill("idler-roller")]} label="Lab" className="aspect-[4/5]" />
        </div>
        <InquiryForm mode="engineering" />
      </div>
    </main>
  );
}
