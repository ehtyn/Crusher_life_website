import Link from "next/link";
import { getCurrentUser } from "@/lib/auth";
import { readCart } from "@/lib/cart";
import { REGIONS } from "@/lib/catalog";
import { quoteCart } from "@/lib/checkout/quote";
import { startCheckout } from "@/lib/checkout/actions";
import { formatCents } from "@/lib/money";
import { removeLine, updateCartDetails, updateQuantity } from "@/lib/storefront/cart-actions";
import { RegionSelect } from "./region-select";
import { Totals } from "./summary";

export const metadata = { title: "Cart" };

export default async function CartPage({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const { error } = await searchParams;
  const user = await getCurrentUser();
  const cart = await readCart();
  const { quote } = await quoteCart(user, cart);

  if (quote.lines.length === 0 && quote.problems.length === 0) {
    return (
      <main className="shell py-10 md:py-16">
        <p className="tag">Cart</p>
        <h1 className="heading mt-3">Cart</h1>
        <div className="rule mt-8" />
        {error && <div className="notice notice-error mt-8" role="alert">{error}</div>}
        <p className="mt-8 text-ice-dim">Your cart is empty.</p>
        <Link href="/parts" className="btn btn-primary mt-6 inline-flex">Shop parts</Link>
      </main>
    );
  }

  const groups = [
    { label: "United States", options: REGIONS.filter((r) => r.code.startsWith("US-")) },
    { label: "Canada", options: REGIONS.filter((r) => r.code.startsWith("CA-")) },
  ];
  const blocked = quote.problems.length > 0;

  return (
    <main className="shell py-10 md:py-16">
      <p className="tag">Cart</p>
      <h1 className="heading mt-3">Cart</h1>
      <div className="rule mt-8" />
      {error && <div className="notice notice-error mt-8" role="alert">{error}</div>}
      <div className="mt-8 grid gap-10 lg:grid-cols-[1fr_24rem]">
        <section aria-label="Cart lines" className="min-w-0">
          <div className="tag hidden grid-cols-[1fr_9rem_8rem_8rem] gap-4 border-b border-line pb-2 md:grid">
            <span>Item</span>
            <span>Qty</span>
            <span className="text-right">Unit</span>
            <span className="text-right">Total</span>
          </div>
          <ul>
            {quote.lines.map((line) => (
              <li
                key={line.sku}
                data-testid="cart-line"
                data-sku={line.sku}
                className="grid gap-3 border-b border-line py-5 md:grid-cols-[1fr_9rem_8rem_8rem] md:gap-4"
              >
                <div className="min-w-0">
                  <Link href={`/parts/${encodeURIComponent(line.sku)}`} className="link font-medium">{line.name}</Link>
                  <p className="mono mt-1 text-xs text-ice-dim">{line.sku}</p>
                  {line.aliasSku && (
                    <p className="mono mt-1 text-xs text-cobalt-bright" data-testid="alias-sku">
                      Your no. {line.aliasSku}{line.aliasName ? ` · ${line.aliasName}` : ""}
                    </p>
                  )}
                  {!line.inStock && <p className="mt-1 text-xs text-warn">Only {line.available} in stock</p>}
                </div>
                <div className="flex flex-col items-start gap-2">
                  <form action={updateQuantity} className="flex items-center gap-2">
                    <input type="hidden" name="sku" value={line.sku} />
                    <input
                      type="number"
                      name="quantity"
                      min={0}
                      max={9999}
                      key={line.quantity}
                      defaultValue={line.quantity}
                      aria-label={`Quantity for ${line.sku}`}
                      className="input mono w-20 tabular-nums"
                    />
                    <button type="submit" className="btn btn-sm">Update</button>
                  </form>
                  <form action={removeLine}>
                    <input type="hidden" name="sku" value={line.sku} />
                    <button type="submit" className="tag cursor-pointer py-1 hover:text-danger" aria-label={`Remove ${line.sku}`}>Remove</button>
                  </form>
                </div>
                <div className="flex items-baseline justify-between gap-3 md:block md:text-right">
                  <span className="tag md:hidden">Unit</span>
                  <div className="mono tabular-nums">
                    {line.discountUnitCents > 0 && <div className="text-xs text-ice-faint line-through">{formatCents(line.listUnitCents)}</div>}
                    <div>{formatCents(line.unitCents)}</div>
                  </div>
                </div>
                <div className="flex items-baseline justify-between gap-3 md:block md:text-right">
                  <span className="tag md:hidden">Total</span>
                  <span className="mono tabular-nums font-semibold">{formatCents(line.lineCents)}</span>
                </div>
              </li>
            ))}
          </ul>
        </section>

        <aside className="min-w-0">
          <form action={startCheckout} className="card flex flex-col gap-5 p-5 lg:sticky lg:top-24">
            <div>
              <label htmlFor="cart-order-number" className="label">Your order number (optional)</label>
              <input
                id="cart-order-number"
                name="customerOrderNumber"
                className="input mono"
                maxLength={64}
                key={`on-${cart.customerOrderNumber ?? ""}`}
                defaultValue={cart.customerOrderNumber ?? ""}
                data-testid="order-number-input"
              />
            </div>
            <div>
              <label htmlFor="cart-note" className="label">Note</label>
              <textarea key={`note-${cart.customerNote ?? ""}`} id="cart-note" name="customerNote" className="textarea" rows={3} maxLength={500} defaultValue={cart.customerNote ?? ""} />
            </div>
            <div>
              <label htmlFor="cart-region" className="label">Ship-to region</label>
              <RegionSelect key={cart.region ?? user?.defaultRegion ?? ""} defaultValue={cart.region ?? user?.defaultRegion ?? ""} groups={groups} />
              <button type="submit" formAction={updateCartDetails} data-recalc className="btn btn-sm mt-2">Recalculate</button>
            </div>
            <div className="rule" />
            <Totals t={quote} taxExempt={!!user?.taxExempt} />
            {quote.problems.map((p) => (
              <div key={p} className="notice notice-error" role="alert">{p}</div>
            ))}
            <div>
              <button type="submit" className="btn btn-primary w-full" data-testid="checkout-button" disabled={blocked}>Checkout</button>
              {!user && <p className="tag mt-3 text-center">Sign in at checkout</p>}
            </div>
          </form>
        </aside>
      </div>
    </main>
  );
}
