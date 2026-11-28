import "server-only";
import { cache } from "react";
import { notFound, redirect } from "next/navigation";
import { env } from "../env";
import { q1, withService } from "../db";
import type { SessionUser, WorkspaceRole } from "../types";
import { localAuth } from "./local";
import { supabaseAuth } from "./supabase";
import type { AuthProvider } from "./types";

export function getAuth(): AuthProvider {
  return env.authProvider === "supabase" ? supabaseAuth : localAuth;
}

/** Load a SessionUser by id (profile + workspace membership). */
export async function loadSessionUser(userId: string): Promise<SessionUser | null> {
  const row = await withService((db) =>
    q1<{
      id: string;
      email: string;
      full_name: string | null;
      is_admin: boolean;
      workspace_id: string | null;
      workspace_name: string | null;
      role: WorkspaceRole | null;
      tax_exempt: boolean | null;
      default_region: string | null;
    }>(
      db,
      `select p.id, p.email, p.full_name, p.is_admin,
              w.id as workspace_id, w.name as workspace_name, m.role, w.tax_exempt, w.default_region
       from public.profiles p
       left join public.workspace_members m on m.user_id = p.id and m.accepted_at is not null
       left join public.workspaces w on w.id = m.workspace_id
       where p.id = $1`,
      [userId],
    ),
  );
  if (!row) return null;
  return {
    id: row.id,
    email: row.email,
    fullName: row.full_name,
    isAdmin: row.is_admin,
    workspaceId: row.workspace_id,
    workspaceName: row.workspace_name,
    workspaceRole: row.role,
    taxExempt: row.tax_exempt ?? false,
    defaultRegion: row.default_region,
  };
}

/** The signed-in user for this request, or null. Cached per request. */
export const getCurrentUser = cache(async (): Promise<SessionUser | null> => {
  const id = await getAuth().getSessionUserId();
  return id ? loadSessionUser(id) : null;
});

/** Redirects to /sign-in when signed out. */
export async function requireUser(nextPath = "/account"): Promise<SessionUser> {
  const user = await getCurrentUser();
  if (!user) redirect(`/sign-in?next=${encodeURIComponent(nextPath)}`);
  return user;
}

/** Signed out -> /sign-in. Signed in but not admin -> 404 (admin area is not advertised). */
export async function requireAdmin(nextPath = "/admin"): Promise<SessionUser> {
  const user = await requireUser(nextPath);
  if (!user.isAdmin) notFound();
  return user;
}
