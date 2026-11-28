import "server-only";
import { q, withUser } from "../db";
import type { SessionUser } from "../types";

export interface AccountMember {
  id: string;
  email: string;
  role: "owner" | "member";
  pending: boolean;
  inviteToken: string | null;
  isSelf: boolean;
}
export interface AccountOrder {
  id: string;
  number: number;
  createdAt: Date;
  status: string;
  customerOrderNumber: string | null;
  totalCents: number;
}

/** Everything the account page shows, read as the user so RLS scopes it to their workspace. */
export async function loadAccount(user: SessionUser): Promise<{ members: AccountMember[]; orders: AccountOrder[] }> {
  return withUser(user.id, async (db) => {
    const members = user.workspaceId
      ? (
          await q<{ id: string; email: string | null; role: "owner" | "member"; accepted_at: Date | null; invite_token: string | null; user_id: string | null }>(
            db,
            `select m.id, coalesce(p.email, m.invited_email) as email, m.role, m.accepted_at, m.invite_token, m.user_id
             from public.workspace_members m left join public.profiles p on p.id = m.user_id
             where m.workspace_id = $1 order by m.role desc, m.created_at`,
            [user.workspaceId],
          )
        ).map((m) => ({
          id: m.id,
          email: m.email ?? "",
          role: m.role,
          pending: m.accepted_at === null,
          inviteToken: user.workspaceRole === "owner" ? m.invite_token : null,
          isSelf: m.user_id === user.id,
        }))
      : [];
    const orders = (
      await q<{ id: string; number: string; created_at: Date; status: string; customer_order_number: string | null; total_cents: number }>(
        db,
        "select id, number, created_at, status, customer_order_number, total_cents from public.orders order by created_at desc limit 50",
      )
    ).map((o) => ({
      id: o.id,
      number: Number(o.number),
      createdAt: o.created_at,
      status: o.status,
      customerOrderNumber: o.customer_order_number,
      totalCents: o.total_cents,
    }));
    return { members, orders };
  });
}
