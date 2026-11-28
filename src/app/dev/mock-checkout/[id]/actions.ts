"use server";
import { redirect } from "next/navigation";
import { env } from "@/lib/env";
import { buildMockCompletedEvent, mockSessions, signMockPayload } from "@/lib/payments/mock";

function allowed() {
  return env.paymentsMode === "mock" && (env.devToolsEnabled || process.env.NODE_ENV !== "production");
}

export async function payMockSession(form: FormData): Promise<void> {
  const id = String(form.get("id") ?? "");
  const session = allowed() ? mockSessions().get(id) : undefined;
  if (!session) redirect("/cart");
  const payload = buildMockCompletedEvent(session);
  const res = await fetch(`${env.siteUrl}/api/stripe/webhook`, {
    method: "POST",
    headers: { "content-type": "application/json", "stripe-signature": signMockPayload(payload) },
    body: payload,
  });
  if (!res.ok) console.error("mock webhook failed", res.status);
  redirect(session.successUrl);
}

export async function cancelMockSession(form: FormData): Promise<void> {
  const session = allowed() ? mockSessions().get(String(form.get("id") ?? "")) : undefined;
  redirect(session?.cancelUrl ?? "/cart");
}
