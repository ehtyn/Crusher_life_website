"use server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireAdmin } from "@/lib/auth";
import { withUser } from "@/lib/db";
import { parseAliasCsv } from "@/lib/admin/csv";
import { finish, parseOr, str, UserError, uuid } from "@/lib/admin/util";

const LIST = "/admin/aliases";
const page = (ws: string) => `${LIST}?ws=${ws}`;
const MAX_ROWS = 2000;
const MAX_BYTES = 512 * 1024;

export async function addAlias(fd: FormData) {
  const admin = await requireAdmin();
  const ws = parseOr(uuid, str(fd, "ws"), "Choose a workspace.", LIST);
  const sku = parseOr(z.string().trim().min(1).max(120), str(fd, "sku"), "SKU is required.", page(ws));
  const aliasSku = parseOr(z.string().trim().min(1).max(120), str(fd, "alias_sku"), "Alias SKU is required.", page(ws));
  const aliasName = str(fd, "alias_name").slice(0, 200) || null;
  await finish(page(ws), async () => {
    await withUser(admin.id, async (db) => {
      const p = await db.query("select 1 from public.products where sku = $1", [sku]);
      if (!p.rowCount) throw new UserError("Unknown SKU.");
      await db.query(
        `insert into public.sku_aliases (workspace_id, sku, alias_sku, alias_name) values ($1, $2, $3, $4)
         on conflict (workspace_id, sku) do update set alias_sku = excluded.alias_sku, alias_name = excluded.alias_name`,
        [ws, sku, aliasSku, aliasName],
      );
    });
    return "Alias saved.";
  }, [LIST]);
}

export async function deleteAlias(fd: FormData) {
  const admin = await requireAdmin();
  const ws = parseOr(uuid, str(fd, "ws"), "Choose a workspace.", LIST);
  const id = parseOr(uuid, str(fd, "id"), "Bad alias.", page(ws));
  await finish(page(ws), async () => {
    await withUser(admin.id, (db) => db.query("delete from public.sku_aliases where id = $1 and workspace_id = $2", [id, ws]));
    return "Alias deleted.";
  }, [LIST]);
}

export interface ImportState {
  imported: number;
  failed: { line: number; reason: string }[];
  error?: string;
}

export async function importAliases(_prev: ImportState | null, fd: FormData): Promise<ImportState> {
  const admin = await requireAdmin();
  const wsParsed = uuid.safeParse(str(fd, "ws"));
  if (!wsParsed.success) return { imported: 0, failed: [], error: "Choose a workspace." };
  const ws = wsParsed.data;

  let text = String(fd.get("csv") ?? "");
  const file = fd.get("file");
  if (file instanceof File && file.size > 0) {
    if (file.size > MAX_BYTES) return { imported: 0, failed: [], error: "File too large (512 KB max)." };
    text = await file.text();
  }
  if (text.length > MAX_BYTES) return { imported: 0, failed: [], error: "Too much text (512 KB max)." };
  const parsed = parseAliasCsv(text);
  if (parsed.rows.length > MAX_ROWS) return { imported: 0, failed: [], error: `Too many rows (${MAX_ROWS} max).` };
  if (parsed.rows.length === 0 && parsed.errors.length === 0) return { imported: 0, failed: [], error: "Nothing to import." };

  const failed = [...parsed.errors];
  let imported = 0;
  try {
    await withUser(admin.id, async (db) => {
      const known = new Set(
        (await db.query<{ sku: string }>("select sku from public.products where sku = any($1::text[])", [parsed.rows.map((r) => r.sku)])).rows.map((r) => r.sku),
      );
      for (const r of parsed.rows) {
        if (!known.has(r.sku)) {
          failed.push({ line: r.line, reason: `unknown SKU ${r.sku}` });
          continue;
        }
        await db.query("savepoint row_sp");
        try {
          await db.query(
            `insert into public.sku_aliases (workspace_id, sku, alias_sku, alias_name) values ($1, $2, $3, $4)
             on conflict (workspace_id, sku) do update set alias_sku = excluded.alias_sku, alias_name = excluded.alias_name`,
            [ws, r.sku, r.aliasSku.slice(0, 120), r.aliasName?.slice(0, 200) ?? null],
          );
          await db.query("release savepoint row_sp");
          imported++;
        } catch (err) {
          await db.query("rollback to savepoint row_sp");
          const code = (err as { code?: string }).code;
          failed.push({ line: r.line, reason: code === "23505" ? "alias_sku already used in this workspace" : code === "23503" ? "unknown workspace" : "rejected" });
        }
      }
    });
  } catch {
    return { imported: 0, failed: [], error: "Import failed." };
  }
  failed.sort((a, b) => a.line - b.line);
  revalidatePath(LIST);
  return { imported, failed };
}
