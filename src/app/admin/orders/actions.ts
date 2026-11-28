"use server";
import { requireAdmin } from "@/lib/auth";
import { withUser } from "@/lib/db";
import { finish, parseOr, str, uuid } from "@/lib/admin/util";

function safeReturn(v: string, id: string): string {
  return v === "inbox" ? "/admin" : `/admin/orders/${id}`;
}

export async function resolveOrder(fd: FormData) {
  const admin = await requireAdmin();
  const id = parseOr(uuid, str(fd, "id"), "Bad order.", "/admin/orders");
  await finish(safeReturn(str(fd, "from"), id), async () => {
    await withUser(admin.id, (db) => db.query("update public.orders set needs_attention = false where id = $1", [id]));
    return "Marked resolved.";
  }, ["/admin", "/admin/orders", `/admin/orders/${id}`]);
}

export async function cancelOrder(fd: FormData) {
  const admin = await requireAdmin();
  const id = parseOr(uuid, str(fd, "id"), "Bad order.", "/admin/orders");
  await finish(`/admin/orders/${id}`, async () => {
    const n = await withUser(admin.id, async (db) =>
      (await db.query("update public.orders set status = 'cancelled' where id = $1 and status = 'pending_payment'", [id])).rowCount,
    );
    return n ? "Order cancelled." : "Only unpaid orders can be cancelled.";
  }, ["/admin", "/admin/orders"]);
}
