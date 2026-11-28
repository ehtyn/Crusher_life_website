import "server-only";
import { env, productionConfigProblems } from "../env";
import { createMockPayments } from "./mock";
import { createStripePayments } from "./stripe";
import type { PaymentProvider } from "./types";

export * from "./types";

declare global {
  var __clPayments: PaymentProvider | undefined;
}

export function getPayments(): PaymentProvider {
  // Never take (or accept webhooks for) payments on the live site with unsafe settings.
  const problems = productionConfigProblems();
  if (problems.length) throw new Error(`Payments disabled: ${problems.join("; ")}`);
  const mode = env.paymentsMode;
  if (!globalThis.__clPayments || globalThis.__clPayments.mode !== mode) {
    globalThis.__clPayments = mode === "stripe" ? createStripePayments() : createMockPayments();
  }
  return globalThis.__clPayments;
}
