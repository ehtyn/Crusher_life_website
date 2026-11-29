// Test controls for the fake Acrium connector (used by /api/dev/fake-acrium and tests).
import type { AcriumErrorCode, CreateOrderInput, LeadInput } from "./types";

export interface FakeOrder {
  orderId: string;
  idempotencyKey: string;
  input: CreateOrderInput;
  status: "created" | "cancelled";
  createdAt: string;
}

export interface FakeAcriumState {
  quantities: Record<string, number>;
  orders: FakeOrder[];
  leads: (LeadInput & { leadId: string })[];
  calls: { requestType: string; at: string }[];
}

export interface FakeAcriumControls {
  /** Change stock in the fake without touching our products table (simulates a sale elsewhere). */
  setQuantity(sku: string, quantity: number): void;
  /** Make the next createOrder throw an AcriumError with this code (once). */
  failNextCreateOrder(code: AcriumErrorCode): void;
  /** Give a product these image paths (and bump its updated_at) so a sync sees a changed photo. */
  setImagePaths(sku: string, paths: string[]): void;
  /** Serve these bytes for an image path (as a data: URL from getImageUrl); null removes them. */
  setImageBytes(path: string, bytes: Uint8Array | null): void;
  /** Back to the seed inventory, no orders, no leads. */
  reset(): void;
  getState(): FakeAcriumState;
}
