import Link from "next/link";
import { Wordmark } from "./logo";

export function SiteFooter() {
  return (
    <footer className="mt-24 border-t border-line">
      <div className="shell grid gap-8 py-10 md:grid-cols-[1fr_auto] md:items-end">
        <Wordmark />
        <nav aria-label="Footer" className="flex flex-wrap gap-x-6 gap-y-2">
          <Link className="tag hover:text-ice" href="/machines">Machines</Link>
          <Link className="tag hover:text-ice" href="/parts">Parts</Link>
          <Link className="tag hover:text-ice" href="/engineering">Engineering</Link>
          <Link className="tag hover:text-ice" href="/cart">Cart</Link>
        </nav>
      </div>
      <div className="shell flex items-center justify-between border-t border-line py-4">
        <span className="tag">© {new Date().getFullYear()} Crusher Life</span>
      </div>
    </footer>
  );
}
