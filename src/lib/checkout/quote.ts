// Load everything pricing needs from the database and price a cart for a viewer.
// Used by the cart page (display) and by checkout (authoritative, server-side).
import "server-only";
import { loadAliasesForUser } from "../aliases";
import { q, withService, withUser } from "../db";
import { mapDiscountRule, mapFreightRule, mapProduct, mapTaxRate, PRODUCT_COLUMNS } from "../db/mappers";
import { priceCart } from "../pricing";
import type { CartQuote, CartState, DiscountRule, FreightSettings, Product, SessionUser } from "../types";

export async function loadPricingContext(user: SessionUser | null) {
  const [discountRules, shared] = await Promise.all([
    user
      ? withUser(user.id, (db) => q(db, "select * from public.my_discount_rules()")).then((rows) => rows.map(mapDiscountRule))
      : Promise.resolve([] as DiscountRule[]),
    withService(async (db) => {
      const tax = await q(db, "select id, region, label, rate_bps from public.tax_rates");
      const freight = await q(db, "select id, category, type, amount_cents from public.freight_rules");
      const setting = await q<{ value: unknown }>(db, "select value from public.settings where key = 'free_freight_threshold_cents'");
      const threshold = setting[0]?.value;
      const freightSettings: FreightSettings = {
        freeFreightThresholdCents: typeof threshold === "number" && threshold >= 0 ? threshold : null,
      };
      return { taxRates: tax.map(mapTaxRate), freightRules: freight.map(mapFreightRule), freightSettings };
    }),
  ]);
  return { discountRules, ...shared };
}

/** Price the cart for this viewer. Unknown or inactive SKUs become problems, not lines. */
export async function quoteCart(user: SessionUser | null, cart: CartState): Promise<{ quote: CartQuote; products: Product[] }> {
  const skus = cart.lines.map((l) => l.sku);
  const [productRows, ctx, aliases] = await Promise.all([
    skus.length
      ? withService((db) => q(db, `select ${PRODUCT_COLUMNS} from public.products where active and sku = any($1)`, [skus]))
      : Promise.resolve([]),
    loadPricingContext(user),
    loadAliasesForUser(user),
  ]);
  const products = productRows.map(mapProduct);
  const bySku = new Map(products.map((p) => [p.sku, p]));
  const problems: string[] = [];
  const lines = [];
  for (const l of cart.lines) {
    const p = bySku.get(l.sku);
    if (!p) {
      problems.push(`${l.sku} is no longer available.`);
      continue;
    }
    if (p.kind === "machine") {
      problems.push(`${p.name} is sold by inquiry, not online.`);
      continue;
    }
    const alias = aliases.get(p.sku);
    lines.push({
      sku: p.sku,
      name: p.name,
      category: p.category,
      listUnitCents: p.priceCents,
      quantity: l.quantity,
      available: p.quantity,
      aliasSku: alias?.aliasSku ?? null,
      aliasName: alias?.aliasName ?? null,
    });
  }
  const region = cart.region ?? user?.defaultRegion ?? null;
  const quote = priceCart({
    lines,
    discountRules: ctx.discountRules,
    taxRates: ctx.taxRates,
    freightRules: ctx.freightRules,
    freightSettings: ctx.freightSettings,
    region,
    taxExempt: user?.taxExempt ?? false,
  });
  quote.problems.unshift(...problems);
  return { quote, products };
}
