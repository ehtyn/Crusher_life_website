"use server";
import { requireAdmin } from "@/lib/auth";
import { withUser } from "@/lib/db";
import { finish, parseOr, str, UserError, uuid } from "@/lib/admin/util";

export async function setAdmin(fd: FormData) {
  const admin = await requireAdmin();
  const id = parseOr(uuid, str(fd, "id"), "Bad user.", "/admin/users");
  const value = str(fd, "value") === "true";
  await finish("/admin/users", async () => {
    if (id === admin.id && !value) throw new UserError("You cannot remove your own admin access.");
    await withUser(admin.id, (db) => db.query("update public.profiles set is_admin = $2 where id = $1", [id, value]));
    return value ? "Admin granted." : "Admin removed.";
  });
}
