import type { ProductKind } from "./types";

/** Acrium has no type field: machine vs part comes from the category prefix. */
export function kindFromCategory(category: string | null | undefined): ProductKind {
  const c = (category ?? "").trim().toLowerCase();
  if (c.startsWith("machine")) return "machine";
  if (c.startsWith("part")) return "part";
  return "other";
}

/** "Part: Liners" -> "Liners" */
export function categoryLabel(category: string | null | undefined): string {
  if (!category) return "Other";
  const idx = category.indexOf(":");
  return (idx >= 0 ? category.slice(idx + 1) : category).trim() || category;
}

/** URL slug for a SKU: "CL-JAW-C110" -> "cl-jaw-c110" */
export function slugForSku(sku: string): string {
  return sku
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

/** Media slug (public/media/models/<slug>.webp) used as the image for a category. */
export const MEDIA_SLUGS = [
  "cone-crusher",
  "jaw-crusher",
  "screen-deck",
  "conveyor",
  "liner-set",
  "idler-roller",
  "screen-panel",
] as const;
export type MediaSlug = (typeof MEDIA_SLUGS)[number];

export function mediaSlugForProduct(category: string | null | undefined, name?: string): MediaSlug | null {
  const c = (category ?? "").toLowerCase();
  const n = (name ?? "").toLowerCase();
  if (c.startsWith("machine")) {
    if (c.includes("cone")) return "cone-crusher";
    if (c.includes("jaw")) return "jaw-crusher";
    if (c.includes("screen")) return "screen-deck";
    if (c.includes("conveyor")) return "conveyor";
    return null;
  }
  // Parts: only categories that have a matching render. Never match on "cone" in a
  // part name (a cone bushing is not a cone crusher).
  if (c.includes("liner")) return "liner-set";
  if (c.includes("idler") || c.includes("roller")) return "idler-roller";
  if (c.includes("screen media") || n.includes("screen panel")) return "screen-panel";
  if (c.includes("conveyor belt")) return "conveyor";
  return null;
}

/** Ship-to regions offered at checkout. Codes match tax_rates.region. */
export const REGIONS: { code: string; label: string }[] = [
  ...[
    ["AL", "Alabama"], ["AK", "Alaska"], ["AZ", "Arizona"], ["AR", "Arkansas"], ["CA", "California"],
    ["CO", "Colorado"], ["CT", "Connecticut"], ["DE", "Delaware"], ["FL", "Florida"], ["GA", "Georgia"],
    ["HI", "Hawaii"], ["ID", "Idaho"], ["IL", "Illinois"], ["IN", "Indiana"], ["IA", "Iowa"],
    ["KS", "Kansas"], ["KY", "Kentucky"], ["LA", "Louisiana"], ["ME", "Maine"], ["MD", "Maryland"],
    ["MA", "Massachusetts"], ["MI", "Michigan"], ["MN", "Minnesota"], ["MS", "Mississippi"], ["MO", "Missouri"],
    ["MT", "Montana"], ["NE", "Nebraska"], ["NV", "Nevada"], ["NH", "New Hampshire"], ["NJ", "New Jersey"],
    ["NM", "New Mexico"], ["NY", "New York"], ["NC", "North Carolina"], ["ND", "North Dakota"], ["OH", "Ohio"],
    ["OK", "Oklahoma"], ["OR", "Oregon"], ["PA", "Pennsylvania"], ["RI", "Rhode Island"], ["SC", "South Carolina"],
    ["SD", "South Dakota"], ["TN", "Tennessee"], ["TX", "Texas"], ["UT", "Utah"], ["VT", "Vermont"],
    ["VA", "Virginia"], ["WA", "Washington"], ["WV", "West Virginia"], ["WI", "Wisconsin"], ["WY", "Wyoming"],
  ].map(([c, l]) => ({ code: `US-${c}`, label: l })),
  ...[
    ["AB", "Alberta"], ["BC", "British Columbia"], ["MB", "Manitoba"], ["NB", "New Brunswick"],
    ["NL", "Newfoundland and Labrador"], ["NS", "Nova Scotia"], ["ON", "Ontario"], ["PE", "Prince Edward Island"],
    ["QC", "Quebec"], ["SK", "Saskatchewan"],
  ].map(([c, l]) => ({ code: `CA-${c}`, label: l })),
];

export function isRegionCode(code: string | null | undefined): code is string {
  return !!code && REGIONS.some((r) => r.code === code);
}
