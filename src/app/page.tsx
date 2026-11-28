import Link from "next/link";
import { Hero } from "@/components/hero";
import { ProductImage } from "@/components/product-image";
import { modelStill } from "@/lib/storefront/media";

const DOORS = [
  { href: "/machines", label: "Machines", index: "01", image: modelStill("cone-crusher") },
  { href: "/parts", label: "Parts", index: "02", image: modelStill("liner-set") },
  { href: "/engineering", label: "Engineering", index: "03", image: modelStill("idler-roller") },
] as const;

export default function Home() {
  return (
    <main>
      <Hero
        title="Never wait on a crusher part again."
        body="Crusher Life keeps crusher parts on the shelf and priced in the open: belts, screens, liners, rollers. We also sell and repair whole machines. And when something keeps failing, send it to our lab and we'll engineer the fix."
        cta={{ href: "/parts", label: "Shop parts" }}
      />
      <nav aria-label="Sections" className="shell grid gap-px py-12 md:grid-cols-3 md:py-20">
        {DOORS.map((d) => (
          <Link key={d.href} href={d.href} className="panel-link ticks group">
            <ProductImage sources={[d.image]} label={d.label} className="aspect-[16/10] md:aspect-[5/4]" />
            <span className="flex items-center justify-between border-t border-line px-5 py-4">
              <span className="text-xl font-semibold tracking-tight md:text-2xl">{d.label}</span>
              <span className="mono text-xs text-ice-faint transition-colors group-hover:text-cobalt-bright">
                {d.index} <span aria-hidden="true">→</span>
              </span>
            </span>
          </Link>
        ))}
      </nav>
    </main>
  );
}
