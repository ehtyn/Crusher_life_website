"use server";
import { z } from "zod";
import { requireAdmin } from "@/lib/auth";
import { withUser } from "@/lib/db";
import { finish, parseOr, str, uuid } from "@/lib/admin/util";

export async function setInquiryStatus(fd: FormData) {
  const admin = await requireAdmin();
  const id = parseOr(uuid, str(fd, "id"), "Bad inquiry.", "/admin/inquiries");
  const status = parseOr(z.enum(["new", "in_progress", "closed"]), str(fd, "status"), "Bad status.", "/admin/inquiries");
  await finish(`/admin/inquiries/${id}`, async () => {
    await withUser(admin.id, (db) => db.query("update public.inquiries set status = $2 where id = $1", [id, status]));
  }, ["/admin", "/admin/inquiries"]);
}
