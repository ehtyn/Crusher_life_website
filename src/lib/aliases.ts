import "server-only";
import { q, withUser } from "./db";
import type { SessionUser } from "./types";

export type AliasMap = Map<string, { aliasSku: string; aliasName: string | null }>;

/**
 * Aliases visible to this user: their workspace's only (RLS-enforced, read as the user).
 * Admins would see every workspace's aliases through RLS, so for display we always filter
 * to the user's own workspace; users without a workspace get none.
 */
export async function loadAliasesForUser(user: SessionUser | null): Promise<AliasMap> {
  const map: AliasMap = new Map();
  if (!user?.workspaceId) return map;
  const rows = await withUser(user.id, (db) =>
    q<{ sku: string; alias_sku: string; alias_name: string | null }>(
      db,
      "select sku, alias_sku, alias_name from public.sku_aliases where workspace_id = $1",
      [user.workspaceId],
    ),
  );
  for (const r of rows) map.set(r.sku, { aliasSku: r.alias_sku, aliasName: r.alias_name });
  return map;
}
