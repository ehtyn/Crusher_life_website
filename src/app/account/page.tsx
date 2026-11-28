import Link from "next/link";
import { requireUser } from "@/lib/auth";
import { env } from "@/lib/env";
import { orderRef } from "@/lib/db/mappers";
import { formatCents } from "@/lib/money";
import { loadAccount } from "@/lib/account/queries";
import { Flash, H2, Scroll, when } from "@/lib/admin/ui";
import { first } from "@/lib/admin/util";
import { createWorkspace, inviteMember, removeMember } from "./actions";

export const metadata = { title: "Account" };

export default async function AccountPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const user = await requireUser("/account");
  const sp = await searchParams;
  const { members, orders } = await loadAccount(user);
  const owner = user.workspaceRole === "owner";
  return (
    <main className="mx-auto w-full max-w-4xl px-4 py-8">
      <h1 className="mb-1 text-xl font-semibold tracking-tight">Account</h1>
      <p className="mb-5 text-sm text-ice-dim">{user.email}</p>
      <Flash error={first(sp.error)} ok={first(sp.ok)} />

      {user.workspaceId ? (
        <>
          <H2>{user.workspaceName}</H2>
          <Scroll>
            <table className="table">
              <thead><tr><th>Member</th><th>Role</th><th>Invite link</th><th></th></tr></thead>
              <tbody>
                {members.map((m) => (
                  <tr key={m.id}>
                    <td>{m.email}{m.pending ? <span className="ml-2 text-warn">pending</span> : null}</td>
                    <td>{m.role}</td>
                    <td>
                      {m.pending && m.inviteToken ? (
                        <input readOnly aria-label="Invite link" className="input mono min-w-64 !min-h-8 !py-1 text-xs" value={`${env.siteUrl}/invite/${m.inviteToken}`} />
                      ) : null}
                    </td>
                    <td className="text-right">
                      {owner && m.role === "member" ? (
                        <form action={removeMember}>
                          <input type="hidden" name="id" value={m.id} />
                          <button className="btn btn-sm btn-danger">{m.pending ? "Revoke" : "Remove"}</button>
                        </form>
                      ) : null}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </Scroll>
          {owner ? (
            <form action={inviteMember} className="mt-3 flex flex-wrap items-end gap-3">
              <div className="w-full sm:w-72"><label className="label" htmlFor="email">Invite by email</label><input id="email" name="email" type="email" required className="input" /></div>
              <button className="btn btn-primary">Invite</button>
            </form>
          ) : null}
        </>
      ) : (
        <>
          <H2>Workspace</H2>
          <form action={createWorkspace} className="flex flex-wrap items-end gap-3">
            <div className="w-full sm:w-72"><label className="label" htmlFor="name">Company name</label><input id="name" name="name" required maxLength={120} className="input" /></div>
            <button className="btn btn-primary">Create workspace</button>
          </form>
        </>
      )}

      <H2>Orders</H2>
      <Scroll>
        <table className="table">
          <thead><tr><th>Order</th><th>Date</th><th>Status</th><th>PO</th><th>Total</th></tr></thead>
          <tbody>
            {orders.map((o) => (
              <tr key={o.id}>
                <td><Link className="mono text-cobalt-bright" href={`/order/${o.id}`}>{orderRef(o.number)}</Link></td>
                <td className="whitespace-nowrap">{when(o.createdAt).slice(0, 10)}</td>
                <td>{o.status}</td>
                <td>{o.customerOrderNumber ?? ""}</td>
                <td>{formatCents(o.totalCents)}</td>
              </tr>
            ))}
            {orders.length === 0 ? <tr><td colSpan={5} className="text-ice-dim">No orders.</td></tr> : null}
          </tbody>
        </table>
      </Scroll>
    </main>
  );
}
