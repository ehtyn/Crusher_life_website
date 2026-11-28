import Link from "next/link";
import type { ReactNode } from "react";
import { requireAdmin } from "@/lib/auth";

const NAV = [
  ["/admin", "Inbox"],
  ["/admin/orders", "Orders"],
  ["/admin/inquiries", "Inquiries"],
  ["/admin/workspaces", "Workspaces"],
  ["/admin/users", "Users"],
  ["/admin/discounts", "Discounts"],
  ["/admin/aliases", "Aliases"],
  ["/admin/products", "Products"],
  ["/admin/settings", "Settings"],
] as const;

export default async function AdminLayout({ children }: { children: ReactNode }) {
  await requireAdmin();
  return (
    <div className="mx-auto flex w-full max-w-7xl flex-col gap-4 px-4 py-6 md:flex-row md:gap-8">
      <nav aria-label="Admin" className="md:w-44 md:shrink-0">
        <ul className="flex gap-1 overflow-x-auto pb-2 md:flex-col md:overflow-visible md:pb-0">
          {NAV.map(([href, label]) => (
            <li key={href} className="shrink-0">
              <Link href={href} className="block whitespace-nowrap rounded-md px-3 py-2 text-sm text-ice-dim hover:bg-carbon-3 hover:text-ice">
                {label}
              </Link>
            </li>
          ))}
        </ul>
      </nav>
      <div className="min-w-0 flex-1">{children}</div>
    </div>
  );
}
