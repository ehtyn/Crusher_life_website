import Link from "next/link";
import { getCurrentUser } from "@/lib/auth";
import { readCart } from "@/lib/cart";
import { cartCount } from "@/lib/cart-codec";
import { signOut } from "@/lib/storefront/auth-actions";
import { Logo } from "./logo";
import { NavLink } from "./nav-link";

export async function SiteHeader() {
  const [user, cart] = await Promise.all([getCurrentUser().catch(() => null), readCart()]);
  const count = cartCount(cart);
  return (
    <header className="sticky top-0 z-40 border-b border-line bg-carbon/85 backdrop-blur-md">
      <div className="shell flex flex-wrap items-center gap-x-6 md:h-16 md:flex-nowrap">
        <Link href="/" className="flex h-14 shrink-0 items-center md:h-auto" aria-label="Crusher Life home">
          <Logo />
        </Link>
        <nav
          aria-label="Main"
          className="order-last -mx-4 flex h-10 w-[calc(100%+2rem)] items-center gap-1 overflow-x-auto border-t border-line px-2 md:order-none md:mx-0 md:h-auto md:w-auto md:flex-1 md:overflow-visible md:border-0 md:px-0"
        >
          <NavLink href="/machines">Machines</NavLink>
          <NavLink href="/parts">Parts</NavLink>
          <NavLink href="/engineering">Engineering</NavLink>
          <span className="ml-auto" aria-hidden="true" />
          {user ? (
            <>
              {user.isAdmin && (
                <NavLink href="/admin" testId="nav-admin">
                  Admin
                </NavLink>
              )}
              <NavLink href="/account" testId="nav-account">
                Account
              </NavLink>
              <form action={signOut} className="shrink-0">
                <button type="submit" className="nav-item" data-testid="sign-out">
                  Sign out
                </button>
              </form>
            </>
          ) : (
            <NavLink href="/sign-in" testId="nav-sign-in">
              Sign in
            </NavLink>
          )}
        </nav>
        <Link href="/cart" data-testid="nav-cart" className="nav-cart ml-auto md:ml-0" aria-label={`Cart, ${count} item${count === 1 ? "" : "s"}`}>
          <span>Cart</span>
          <span className={`nav-cart-count ${count > 0 ? "nav-cart-count-on" : ""}`} data-testid="nav-cart-count">
            {count > 999 ? "999+" : String(count).padStart(2, "0")}
          </span>
        </Link>
      </div>
    </header>
  );
}
