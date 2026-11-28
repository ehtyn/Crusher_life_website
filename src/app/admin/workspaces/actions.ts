"use server";
import { redirect } from "next/navigation";
import { z } from "zod";
import { requireAdmin } from "@/lib/auth";
import { q1, withUser, type Db } from "@/lib/db";
import { isRegionCode } from "@/lib/catalog";
import { finish, parseOr, str, UserError, uuid } from "@/lib/admin/util";

const email = z.string().trim().toLowerCase().email().max(254);
const name = z.string().trim().min(1).max(120);

async function profileByEmail(db: Db, e: string): Promise<{ id: string; ws: string | null }> {
  const p = await q1<{ id: string; ws: string | null }>(
    db,
    `select p.id, (select m.workspace_id from public.workspace_members m where m.user_id = p.id limit 1) as ws
     from public.profiles p where lower(p.email) = $1`,
    [e],
  );
  if (!p) throw new UserError("No user with that email.");
  if (p.ws) throw new UserError("That user already has a workspace.");
  return p;
}

export async function createWorkspace(fd: FormData) {
  const admin = await requireAdmin();
  const n = parseOr(name, str(fd, "name"), "Name is required.", "/admin/workspaces");
  const e = parseOr(email, str(fd, "owner_email"), "Valid owner email required.", "/admin/workspaces");
  await finish("/admin/workspaces", async () => {
    await withUser(admin.id, async (db) => {
      const p = await profileByEmail(db, e);
      const ws = await q1<{ id: string }>(db, "insert into public.workspaces (name, owner_id) values ($1, $2) returning id", [n, p.id]);
      await db.query("insert into public.workspace_members (workspace_id, user_id, role, accepted_at) values ($1, $2, 'owner', now())", [ws!.id, p.id]);
    });
    return "Workspace created.";
  });
}

export async function updateWorkspace(fd: FormData) {
  const admin = await requireAdmin();
  const id = parseOr(uuid, str(fd, "id"), "Bad workspace.", "/admin/workspaces");
  const n = parseOr(name, str(fd, "name"), "Name is required.", "/admin/workspaces");
  const region = str(fd, "default_region");
  if (region && !isRegionCode(region)) redirect(`/admin/workspaces/${id}?error=Bad%20region.`);
  const taxExempt = fd.get("tax_exempt") === "on";
  await finish(`/admin/workspaces/${id}`, async () => {
    await withUser(admin.id, (db) =>
      db.query("update public.workspaces set name = $2, tax_exempt = $3, default_region = $4 where id = $1", [id, n, taxExempt, region || null]),
    );
  });
}

export async function addWorkspaceMember(fd: FormData) {
  const admin = await requireAdmin();
  const id = parseOr(uuid, str(fd, "id"), "Bad workspace.", "/admin/workspaces");
  const e = parseOr(email, str(fd, "email"), "Valid email required.", "/admin/workspaces");
  await finish(`/admin/workspaces/${id}`, async () => {
    await withUser(admin.id, async (db) => {
      const p = await profileByEmail(db, e);
      await db.query("insert into public.workspace_members (workspace_id, user_id, role, accepted_at) values ($1, $2, 'member', now())", [id, p.id]);
    });
    return "Member added.";
  });
}

export async function removeWorkspaceMember(fd: FormData) {
  const admin = await requireAdmin();
  const id = parseOr(uuid, str(fd, "id"), "Bad workspace.", "/admin/workspaces");
  const memberId = parseOr(uuid, str(fd, "member_id"), "Bad member.", "/admin/workspaces");
  await finish(`/admin/workspaces/${id}`, async () => {
    await withUser(admin.id, (db) =>
      db.query("delete from public.workspace_members where id = $1 and workspace_id = $2 and role = 'member'", [memberId, id]),
    );
    return "Removed.";
  });
}
