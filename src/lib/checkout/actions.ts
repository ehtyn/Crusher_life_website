"use server";
// startCheckout: <form action={startCheckout}> on /cart. Server-priced; redirects to the payment page.
import { redirect } from "next/navigation";
import { getCurrentUser } from "../auth";
import { isRegionCode } from "../catalog";
import { env } from "../env";
import { getPayments } from "../payments";
import { readCart, writeCart } from "../cart";
import { attachCheckoutSession, cancelPendingOrder, createPendingOrder, stripeLines } from "./create-order";
import { quoteCart } from "./quote";

function text(form: FormData, name: string, max: number): string | null {
  const v = form.get(name);
  if (typeof v !== "string") return null;
  const t = v.trim().slice(0, max);
  return t === "" ? null : t;
}

export async function startCheckout(form: FormData): Promise<void> {
  const user = await getCurrentUser();
  if (!user) redirect("/sign-in?next=/cart");

  const cart = await readCart();
  const region = text(form, "region", 16);
  const merged = {
    ...cart,
    customerOrderNumber: text(form, "customerOrderNumber", 64),
    customerNote: text(form, "customerNote", 500),
    region: isRegionCode(region) ? region : null,
  };
  await writeCart(merged);
  if (merged.lines.length === 0) redirect("/cart");

  const { quote } = await quoteCart(user, merged);
  if (quote.problems.length > 0) redirect("/cart?error=" + encodeURIComponent(quote.problems[0]!));
  if (quote.lines.length === 0) redirect("/cart");

  const order = await createPendingOrder(user, quote, {
    customerOrderNumber: merged.customerOrderNumber,
    customerNote: merged.customerNote,
  });
  let url: string;
  try {
    const session = await getPayments().createCheckoutSession({
      orderId: order.id,
      orderRef: order.ref,
      customerEmail: user.email,
      lines: stripeLines(quote),
      successUrl: `${env.siteUrl}/checkout/success?order=${order.id}`,
      cancelUrl: `${env.siteUrl}/cart`,
    });
    await attachCheckoutSession(order.id, session.sessionId);
    url = session.url;
  } catch (err) {
    console.error("checkout session failed", err);
    await cancelPendingOrder(order.id);
    redirect("/cart?error=" + encodeURIComponent("Payment could not be started. Please try again."));
  }
  redirect(url);
}
