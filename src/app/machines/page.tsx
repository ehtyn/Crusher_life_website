import type { Metadata } from "next";
import { PageHead } from "@/components/page-head";
import { MachineCard } from "@/components/product-card";
import { getCurrentUser } from "@/lib/auth";
import { listMachines } from "@/lib/storefront/queries";

export const metadata: Metadata = { title: "Machines" };

export default async function MachinesPage() {
  const user = await getCurrentUser();
  const machines = await listMachines(user);
  return (
    <main className="shell py-10 md:py-16">
      <PageHead index="01" tag="Machines" title="Buy it. Or get it fixed." />
      {machines.length === 0 ? (
        <div className="grid-bg border border-line px-6 py-16 text-center text-ice-dim">No machines listed right now.</div>
      ) : (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {machines.map((m, i) => (
            <MachineCard key={m.sku} product={m} priority={i < 2} />
          ))}
        </div>
      )}
    </main>
  );
}
