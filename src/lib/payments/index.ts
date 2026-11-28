// STUB factory (Phase 0). The checkout worker implements ./stripe and ./mock.
import "server-only";
import type { PaymentProvider } from "./types";

export * from "./types";

export function getPayments(): PaymentProvider {
  throw new Error("not implemented");
}
