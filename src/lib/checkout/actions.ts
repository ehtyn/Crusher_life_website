"use server";
// STUB (Phase 0). Implemented by the checkout worker.
//
// startCheckout: <form action={startCheckout}> on /cart. Reads the cart cookie, plus form fields
//   customerOrderNumber (optional, max 64), customerNote (optional, max 500), region (REGIONS code).
// Signed out -> redirect /sign-in?next=/cart. Problems -> redirect /cart?error=<message>.
// Otherwise creates the order (server-priced) and redirects to the payment page.
export async function startCheckout(_form: FormData): Promise<void> {
  throw new Error("not implemented");
}
