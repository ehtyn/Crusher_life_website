"use server";
import { redirect } from "next/navigation";
import { z } from "zod";
import { requireUser } from "@/lib/auth";
import { withUser } from "@/lib/db";
import { str } from "@/lib/admin/util";

const MESSAGES: Record<string, string> = {
  invite_not_found: "This invite is invalid or already used.",
  invite_email_mismatch: "This invite was sent to a different email address.",
  already_in_workspace: "You already belong to a workspace.",
};

export async function acceptInvite(fd: FormData) {
  const token = z.string().min(8).max(200).regex(/^[A-Za-z0-9_-]+$/).safeParse(str(fd, "token"));
  if (!token.success) redirect("/account?error=Invalid%20invite.");
  const user = await requireUser(`/invite/${token.data}`);
  let error: string | null = null;
  try {
    await withUser(user.id, (db) => db.query("select public.accept_invite($1)", [token.data]));
  } catch (err) {
    const m = (err as Error).message ?? "";
    error = MESSAGES[Object.keys(MESSAGES).find((k) => m.includes(k)) ?? ""] ?? "Could not accept invite.";
  }
  if (error) redirect(`/invite/${token.data}?error=${encodeURIComponent(error)}`);
  redirect("/account?ok=Joined%20workspace.");
}
