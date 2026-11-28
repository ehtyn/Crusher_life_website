"use server";
import { randomBytes } from "node:crypto";
import { z } from "zod";
import { requireUser } from "@/lib/auth";
import { withUser } from "@/lib/db";
import { finish, parseOr, str, UserError, uuid } from "@/lib/admin/util";

const PAGE = "/account";
const name = z.string().trim().min(1).max(120);
const email = z.string().trim().toLowerCase().email().max(254);

export async function createWorkspace(fd: FormData) {
  const user = await requireUser(PAGE);
  const n = parseOr(name, str(fd, "name"), "Name is required.", PAGE);
  await finish(PAGE, async () => {
    try {
      await withUser(user.id, (db) => db.query("select public.create_my_workspace($1)", [n]));
    } catch (err) {
      const m = (err as Error).message ?? "";
      if (m.includes("already_in_workspace")) throw new UserError("You already have a workspace.");
      if (m.includes("invalid_name")) throw new UserError("Enter a valid name.");
      throw err;
    }
    return "Workspace created.";
  }, ["/account", "/"]);
}

export async function inviteMember(fd: FormData) {
  const user = await requireUser(PAGE);
  const e = parseOr(email, str(fd, "email"), "Enter a valid email.", PAGE);
  await finish(PAGE, async () => {
    if (!user.workspaceId || user.workspaceRole !== "owner") throw new UserError("Only the owner can invite.");
    const token = randomBytes(32).toString("base64url");
    await withUser(user.id, (db) =>
      db.query(
        `insert into public.workspace_members (workspace_id, invited_email, role, invite_token, invited_by)
         values ($1, $2, 'member', $3, $4)`,
        [user.workspaceId, e, token, user.id],
      ),
    );
    return "Invite created. Copy the link below.";
  });
}

export async function removeMember(fd: FormData) {
  const user = await requireUser(PAGE);
  const id = parseOr(uuid, str(fd, "id"), "Bad member.", PAGE);
  await finish(PAGE, async () => {
    if (!user.workspaceId || user.workspaceRole !== "owner") throw new UserError("Only the owner can remove members.");
    const n = await withUser(user.id, async (db) =>
      (await db.query("delete from public.workspace_members where id = $1 and workspace_id = $2 and role = 'member'", [id, user.workspaceId])).rowCount,
    );
    return n ? "Removed." : "Nothing removed.";
  });
}
