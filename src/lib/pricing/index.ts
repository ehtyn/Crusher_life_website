// Pricing engine: pure functions, integer cents only. Used for display AND recomputed on the
// server at checkout (never trust client totals).
//
// Rules (PLAN.md section 4):
// - Discounts: a rule targets one category or all items (targetCategory null); type percent
//   (basis points) or amount_per_unit (cents). For each line the single best rule wins
//   (largest discount per unit); rules never stack; unit price never below zero.
// - Freight: per line, the rule for its exact category wins over the all-items rule.
//   per_order is charged once per distinct rule present; per_unit = amount x quantity;
//   quoted adds 0 and flags the order for a freight quote. Free-freight threshold (on parts
//   total after discount) zeroes per_order/per_unit but not quoted.
// - Tax: rate for the ship-to region, else the default rate (region null), else 0. Applied
//   to parts after discount (not freight). Tax-exempt workspaces pay 0.
import type {
  BasisPoints,
  CartQuote,
  Cents,
  DiscountRule,
  FreightRule,
  FreightSettings,
  FreightType,
  PricedLine,
  TaxRate,
} from "../types";

/** Round half away from zero to whole cents. */
function roundCents(x: number): Cents {
  return Math.sign(x) * Math.round(Math.abs(x));
}

export function ruleAppliesTo(rule: Pick<DiscountRule, "targetCategory">, category: string | null): boolean {
  return rule.targetCategory === null || (category !== null && rule.targetCategory === category);
}

/** Discount in cents per unit that one rule gives on a unit price (capped at the price). */
export function discountPerUnit(rule: Pick<DiscountRule, "type" | "value">, listUnitCents: Cents): Cents {
  const raw =
    rule.type === "percent"
      ? roundCents((listUnitCents * Math.min(Math.max(rule.value, 0), 10000)) / 10000)
      : Math.max(rule.value, 0);
  return Math.min(raw, listUnitCents);
}

/** Best single rule for an item. Ties keep the first rule in input order. */
export function bestDiscount(
  listUnitCents: Cents,
  category: string | null,
  rules: DiscountRule[],
): { discountUnitCents: Cents; ruleId: string | null } {
  let best: { discountUnitCents: Cents; ruleId: string | null } = { discountUnitCents: 0, ruleId: null };
  for (const rule of rules) {
    if (!ruleAppliesTo(rule, category)) continue;
    const d = discountPerUnit(rule, listUnitCents);
    if (d > best.discountUnitCents) best = { discountUnitCents: d, ruleId: rule.id };
  }
  return best;
}

/** The freight rule for a category: exact category beats the all-items rule. */
export function freightRuleFor(category: string | null, rules: FreightRule[]): FreightRule | null {
  if (category !== null) {
    const exact = rules.find((r) => r.category === category);
    if (exact) return exact;
  }
  return rules.find((r) => r.category === null) ?? null;
}

export interface FreightLineInput {
  category: string | null;
  quantity: number;
}

export interface FreightResult {
  freightCents: Cents;
  quoteRequired: boolean;
  lineTypes: (FreightType | null)[]; // per input line, the rule type applied
  freeFreightApplied: boolean;
}

export function computeFreight(
  lines: FreightLineInput[],
  rules: FreightRule[],
  settings: FreightSettings,
  partsCents: Cents,
): FreightResult {
  const chargedPerOrder = new Set<string>();
  let freight = 0;
  let quoteRequired = false;
  const lineTypes: (FreightType | null)[] = [];
  for (const line of lines) {
    const rule = freightRuleFor(line.category, rules);
    lineTypes.push(rule?.type ?? null);
    if (!rule) continue;
    if (rule.type === "quoted") quoteRequired = true;
    else if (rule.type === "per_unit") freight += rule.amountCents * line.quantity;
    else if (rule.type === "per_order" && !chargedPerOrder.has(rule.id)) {
      chargedPerOrder.add(rule.id);
      freight += rule.amountCents;
    }
  }
  const threshold = settings.freeFreightThresholdCents;
  const freeFreightApplied = threshold !== null && lines.length > 0 && partsCents >= threshold && freight > 0;
  return { freightCents: freeFreightApplied ? 0 : freight, quoteRequired, lineTypes, freeFreightApplied };
}

export function taxRateFor(region: string | null, rates: TaxRate[]): BasisPoints {
  if (region) {
    const r = rates.find((t) => t.region === region);
    if (r) return r.rateBps;
  }
  return rates.find((t) => t.region === null)?.rateBps ?? 0;
}

export function computeTax(
  taxableCents: Cents,
  region: string | null,
  rates: TaxRate[],
  taxExempt: boolean,
): { rateBps: BasisPoints; taxCents: Cents } {
  if (taxExempt) return { rateBps: 0, taxCents: 0 };
  const rateBps = taxRateFor(region, rates);
  return { rateBps, taxCents: roundCents((taxableCents * rateBps) / 10000) };
}

export interface PriceCartLineInput {
  sku: string;
  name: string;
  category: string | null;
  listUnitCents: Cents;
  quantity: number;
  available: number;
  aliasSku?: string | null;
  aliasName?: string | null;
}

export interface PriceCartInput {
  lines: PriceCartLineInput[];
  discountRules: DiscountRule[]; // rules that apply to this buyer (user or workspace); [] when signed out
  taxRates: TaxRate[];
  freightRules: FreightRule[];
  freightSettings: FreightSettings;
  region: string | null;
  taxExempt: boolean;
}

/** Price a cart. Pure; problems are reported, not thrown. */
export function priceCart(input: PriceCartInput): CartQuote {
  const problems: string[] = [];
  const lines: PricedLine[] = input.lines.map((l) => {
    const quantity = Math.max(0, Math.floor(l.quantity));
    const { discountUnitCents, ruleId } = bestDiscount(l.listUnitCents, l.category, input.discountRules);
    const unitCents = Math.max(0, l.listUnitCents - discountUnitCents);
    const inStock = l.available >= quantity;
    if (!inStock) {
      problems.push(
        l.available <= 0 ? `${l.name} is out of stock.` : `Only ${l.available} of ${l.name} in stock.`,
      );
    }
    return {
      sku: l.sku,
      name: l.name,
      category: l.category,
      quantity,
      listUnitCents: l.listUnitCents,
      discountUnitCents,
      unitCents,
      lineCents: unitCents * quantity,
      discountRuleId: ruleId,
      freightType: null,
      aliasSku: l.aliasSku ?? null,
      aliasName: l.aliasName ?? null,
      available: l.available,
      inStock,
    };
  });

  const listSubtotalCents = lines.reduce((s, l) => s + l.listUnitCents * l.quantity, 0);
  const partsCents = lines.reduce((s, l) => s + l.lineCents, 0);
  const discountCents = listSubtotalCents - partsCents;

  const freight = computeFreight(lines, input.freightRules, input.freightSettings, partsCents);
  lines.forEach((l, i) => (l.freightType = freight.lineTypes[i] ?? null));

  const tax = computeTax(partsCents, input.region, input.taxRates, input.taxExempt);

  return {
    lines,
    listSubtotalCents,
    discountCents,
    partsCents,
    freightCents: freight.freightCents,
    freightQuoteRequired: freight.quoteRequired,
    taxRegion: input.region,
    taxRateBps: tax.rateBps,
    taxCents: tax.taxCents,
    totalCents: partsCents + freight.freightCents + tax.taxCents,
    problems,
  };
}
