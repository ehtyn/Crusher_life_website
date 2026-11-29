// Shared domain types. Money is always integer cents (USD). Percentages are basis points.

export type Cents = number;
export type BasisPoints = number; // 1% = 100, 100% = 10000

export type ProductKind = "machine" | "part" | "other";

export interface Product {
  sku: string;
  name: string;
  description: string | null;
  priceCents: Cents;
  currency: "USD";
  quantity: number;
  unit: string | null;
  category: string | null;
  kind: ProductKind;
  slug: string;
  imageUrls: string[]; // detail images (~1280 px) in our storage; may be empty
  imageThumbUrls: string[]; // card thumbnails (~480 px), parallel to imageUrls; empty on rows synced before derivatives
  photoOverrideUrl: string | null; // admin-uploaded detail image
  photoOverrideThumbUrl: string | null;
  lowStockThreshold: number | null;
  syncedAt: string; // ISO
}

/** A product as shown to a specific viewer: alias resolved for their workspace. */
export interface ProductView extends Product {
  aliasSku: string | null;
  aliasName: string | null;
}

// --- Accounts -------------------------------------------------------------

export type WorkspaceRole = "owner" | "member";

export interface SessionUser {
  id: string;
  email: string;
  fullName: string | null;
  isAdmin: boolean;
  workspaceId: string | null;
  workspaceName: string | null;
  workspaceRole: WorkspaceRole | null;
  taxExempt: boolean;
  defaultRegion: string | null;
}

export interface Workspace {
  id: string;
  name: string;
  ownerId: string | null;
  taxExempt: boolean;
  defaultRegion: string | null;
  createdAt: string;
}

export interface WorkspaceMember {
  id: string;
  workspaceId: string;
  userId: string | null;
  email: string; // profile email, or invited email when pending
  fullName: string | null;
  role: WorkspaceRole;
  pending: boolean;
  inviteToken: string | null; // only exposed to owners/admins
}

export interface SkuAlias {
  id: string;
  workspaceId: string;
  sku: string;
  aliasSku: string;
  aliasName: string | null;
}

// --- Discounts, tax, freight -------------------------------------------------

export type DiscountType = "percent" | "amount_per_unit";

export interface DiscountRule {
  id: string;
  groupId: string;
  targetCategory: string | null; // null = all items
  type: DiscountType;
  value: number; // percent: basis points; amount_per_unit: cents
}

export interface DiscountGroup {
  id: string;
  name: string;
  active: boolean;
  rules: DiscountRule[];
  members: { id: string; workspaceId: string | null; userId: string | null; label: string }[];
}

export interface TaxRate {
  id: string;
  region: string | null; // null = default rate
  label: string | null;
  rateBps: BasisPoints;
}

export type FreightType = "per_order" | "per_unit" | "quoted";

export interface FreightRule {
  id: string;
  category: string | null; // null = all items
  type: FreightType;
  amountCents: Cents;
}

export interface FreightSettings {
  freeFreightThresholdCents: Cents | null;
}

// --- Cart and pricing ---------------------------------------------------------

export interface CartLineInput {
  sku: string;
  quantity: number;
}

export interface CartState {
  lines: CartLineInput[];
  customerOrderNumber: string | null;
  customerNote: string | null;
  region: string | null; // ship-to region code, e.g. 'US-TX'
}

export interface PricedLine {
  sku: string;
  name: string;
  category: string | null;
  quantity: number;
  listUnitCents: Cents;
  discountUnitCents: Cents;
  unitCents: Cents;
  lineCents: Cents;
  discountRuleId: string | null;
  freightType: FreightType | null;
  aliasSku: string | null;
  aliasName: string | null;
  available: number; // stock in our local copy
  inStock: boolean; // available >= quantity
}

export interface CartQuote {
  lines: PricedLine[];
  listSubtotalCents: Cents;
  discountCents: Cents;
  partsCents: Cents; // after discount
  freightCents: Cents;
  freightQuoteRequired: boolean;
  taxRegion: string | null;
  taxRateBps: BasisPoints;
  taxCents: Cents;
  totalCents: Cents;
  problems: string[]; // e.g. out of stock, unknown sku; checkout refuses while non-empty
}

// --- Orders --------------------------------------------------------------------

export type OrderStatus =
  | "pending_payment"
  | "confirmed"
  | "pending_fulfilment"
  | "refunded"
  | "cancelled";

export interface OrderItem {
  id: string;
  sku: string;
  name: string;
  category: string | null;
  aliasSku: string | null;
  aliasName: string | null;
  quantity: number;
  listUnitCents: Cents;
  discountUnitCents: Cents;
  unitCents: Cents;
  lineCents: Cents;
  freightType: FreightType | null;
}

export interface OutOfStockItem {
  sku: string;
  requested: number;
  available: number;
}

export interface Order {
  id: string;
  number: number;
  workspaceId: string | null;
  buyerId: string;
  buyerEmail: string;
  status: OrderStatus;
  listSubtotalCents: Cents;
  discountCents: Cents;
  partsCents: Cents;
  freightCents: Cents;
  freightQuoteRequired: boolean;
  taxRegion: string | null;
  taxRateBps: BasisPoints;
  taxCents: Cents;
  totalCents: Cents;
  customerOrderNumber: string | null;
  customerNote: string | null;
  acriumOrderId: string | null;
  outOfStock: OutOfStockItem[] | null;
  needsAttention: boolean;
  attentionReason: string | null;
  createdAt: string;
  paidAt: string | null;
  items: OrderItem[];
}

// --- Inquiries ------------------------------------------------------------------

export type InquiryType = "machine_sale" | "machine_repair" | "engineering";
export type InquiryStatus = "new" | "in_progress" | "closed";

export interface Inquiry {
  id: string;
  type: InquiryType;
  productSku: string | null;
  name: string;
  email: string;
  company: string | null;
  message: string;
  filePaths: string[];
  status: InquiryStatus;
  createdAt: string;
}
