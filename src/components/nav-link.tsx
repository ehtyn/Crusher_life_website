"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";

export function NavLink({ href, children, testId }: { href: string; children: React.ReactNode; testId?: string }) {
  const path = usePathname();
  const active = path === href || path.startsWith(`${href}/`);
  return (
    <Link
      href={href}
      data-testid={testId}
      aria-current={active ? "page" : undefined}
      className={`nav-item ${active ? "nav-item-active" : ""}`}
    >
      {children}
    </Link>
  );
}
