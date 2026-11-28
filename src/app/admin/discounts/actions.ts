"use server";
import { z } from "zod";
import { requireAdmin } from "@/lib/auth";
import { q1, withUser } from "@/lib/db";
import { dollarsInputToCents, percentInputToBps } from "@/lib/money";
import { finish, parseOr, str, UserError, uuid } from "@/lib/admin/util";

const LIST = "/admin/discounts";
const name = z.string().trim().min(1).max(120);
const detail = (id: string) => `/admin/discounts/${id}`;

export async function createGroup(fd: FormData) {
  const admin = await requireAdmin();
  const n = parseOr(name, str(fd, "name"), "Name is required.", LIST);
  await finish(LIST, async () => {
    await withUser(admin.id, (db) => db.query("insert into public.discount_groups (name) values ($1)", [n]));
    return "Group created.";
  });
}

export async function renameGroup(fd: FormData) {
  const admin = await requireAdmin();
  const id = parseOr(uuid, str(fd, "id"), "Bad group.", LIST);
  const n = parseOr(name, str(fd, "name"), "Name is required.", detail(id));
  await finish(detail(id), async () => {
    await withUser(admin.id, (db) => db.query("update public.discount_groups set name = $2 where id = $1", [id, n]));
  }, [LIST]);
}

export async function toggleGroup(fd: FormData) {
  const admin = await requireAdmin();
  const id = parseOr(uuid, str(fd, "id"), "Bad group.", LIST);
  const active = str(fd, "active") === "true";
  await finish(detail(id), async () => {
    await withUser(admin.id, (db) => db.query("update public.discount_groups set active = $2 where id = $1", [id, active]));
  }, [LIST]);
}

export async function deleteGroup(fd: FormData) {
  const admin = await requireAdmin();
  const id = parseOr(uuid, str(fd, "id"), "Bad group.", LIST);
  await finish(LIST, async () => {
    await withUser(admin.id, (db) => db.query("delete from public.discount_groups where id = $1", [id]));
    return "Group deleted.";
  });
}

export async function addRule(fd: FormData) {
  const admin = await requireAdmin();
  const id = parseOr(uuid, str(fd, "id"), "Bad group.", LIST);
  const type = parseOr(z.enum(["percent", "amount_per_unit"]), str(fd, "type"), "Bad type.", detail(id));
  const target = str(fd, "target"); // "" = all items
  await finish(detail(id), async () => {
    const value = type === "percent" ? percentInputToBps(str(fd, "value")) : dollarsInputToCents(str(fd, "value"));
    if (value === null) throw new UserError(type === "percent" ? "Percent must be 0-100." : "Enter a dollar amount.");
    await withUser(admin.id, async (db) => {
      if (target) {
        const ok = await q1(db, "select 1 from public.products where category = $1 limit 1", [target]);
        if (!ok) throw new UserError("Unknown category.");
      }
      await db.query("insert into public.discount_rules (group_id, target_category, type, value) values ($1, $2, $3, $4)", [id, target || null, type, value]);
    });
    return "Rule added.";
  });
}

export async function deleteRule(fd: FormData) {
  const admin = await requireAdmin();
  const id = parseOr(uuid, str(fd, "id"), "Bad group.", LIST);
  const ruleId = parseOr(uuid, str(fd, "rule_id"), "Bad rule.", detail(id));
  await finish(detail(id), async () => {
    await withUser(admin.id, (db) => db.query("delete from public.discount_rules where id = $1 and group_id = $2", [ruleId, id]));
    return "Rule deleted.";
  }, [LIST]);
}

export async function addGroupMember(fd: FormData) {
  const admin = await requireAdmin();
  const id = parseOr(uuid, str(fd, "id"), "Bad group.", LIST);
  const kind = parseOr(z.enum(["workspace", "user"]), str(fd, "kind"), "Bad member type.", detail(id));
  await finish(detail(id), async () => {
    await withUser(admin.id, async (db) => {
      if (kind === "workspace") {
        const ws = parseOr(uuid, str(fd, "workspace_id"), "Choose a workspace.", detail(id));
        await db.query("insert into public.discount_group_members (group_id, workspace_id) values ($1, $2)", [id, ws]);
      } else {
        const email = str(fd, "email").toLowerCase();
        const u = await q1<{ id: string }>(db, "select id from public.profiles where lower(email) = $1", [email]);
        if (!u) throw new UserError("No user with that email.");
        await db.query("insert into public.discount_group_members (group_id, user_id) values ($1, $2)", [id, u.id]);
      }
    });
    return "Member added.";
  }, [LIST]);
}

export async function removeGroupMember(fd: FormData) {
  const admin = await requireAdmin();
  const id = parseOr(uuid, str(fd, "id"), "Bad group.", LIST);
  const memberId = parseOr(uuid, str(fd, "member_id"), "Bad member.", detail(id));
  await finish(detail(id), async () => {
    await withUser(admin.id, (db) => db.query("delete from public.discount_group_members where id = $1 and group_id = $2", [memberId, id]));
    return "Removed.";
  }, [LIST]);
}
