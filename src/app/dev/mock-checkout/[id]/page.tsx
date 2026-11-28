import { notFound } from "next/navigation";
import { env } from "@/lib/env";
import { formatCents } from "@/lib/money";
import { mockSessions } from "@/lib/payments/mock";
import { cancelMockSession, payMockSession } from "./actions";

export const dynamic = "force-dynamic";

export default async function MockCheckoutPage({ params }: { params: Promise<{ id: string }> }) {
  if (env.paymentsMode !== "mock" || !(env.devToolsEnabled || process.env.NODE_ENV !== "production")) notFound();
  const { id } = await params;
  const session = mockSessions().get(id);
  if (!session) notFound();
  return (
    <main className="mx-auto max-w-xl px-4 py-12">
      <h1 className="text-2xl font-semibold">Mock payment {session.orderRef}</h1>
      <ul className="mt-6 divide-y">
        {session.lines.map((l, i) => (
          <li key={i} className="flex justify-between py-2">
            <span>{l.name} x {l.quantity}</span>
            <span>{formatCents(l.unitAmountCents * l.quantity)}</span>
          </li>
        ))}
      </ul>
      <p className="mt-4 font-semibold">Total {formatCents(session.totalCents)}</p>
      <div className="mt-6 flex gap-3">
        <form action={payMockSession}>
          <input type="hidden" name="id" value={id} />
          <button type="submit" className="btn btn-primary" data-testid="mock-pay">Pay</button>
        </form>
        <form action={cancelMockSession}>
          <input type="hidden" name="id" value={id} />
          <button type="submit" className="btn" data-testid="mock-cancel">Cancel</button>
        </form>
      </div>
    </main>
  );
}
