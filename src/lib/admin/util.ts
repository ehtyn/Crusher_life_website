import "server-only";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";

/** Thrown by actions for expected, user-facing failures. */
export class UserError extends Error {}

export const uuid = z.string().uuid();

export function str(fd: FormData, key: string): string {
  const v = fd.get(key);
  return typeof v === "string" ? v.trim() : "";
}

/** Validate input; on failure redirect to `path` with ?error= (never a 500). */
export function parseOr<T>(schema: z.ZodType<T>, value: unknown, message: string, path: string): T {
  const r = schema.safeParse(value);
  if (!r.success) redirect(withParam(path, "error", message));
  return r.data;
}

export function dbMessage(err: unknown): string {
  const e = err as { code?: string; message?: string };
  if (err instanceof UserError) return err.message;
  switch (e?.code) {
    case "23505":
      return "Already exists.";
    case "23503":
      return "Refers to something that does not exist (or is still in use).";
    case "23514":
    case "22P02":
    case "22023":
      return "Invalid value.";
    case "42501":
      return "Not allowed.";
    default:
      return "Something went wrong.";
  }
}

function isRedirect(err: unknown): boolean {
  const d = (err as { digest?: unknown })?.digest;
  return typeof d === "string" && (d.startsWith("NEXT_REDIRECT") || d.startsWith("NEXT_HTTP_ERROR_FALLBACK"));
}

function withParam(path: string, key: string, msg: string): string {
  const [base, hash] = path.split("#");
  const sep = base.includes("?") ? "&" : "?";
  return `${base}${sep}${key}=${encodeURIComponent(msg)}${hash ? `#${hash}` : ""}`;
}

/**
 * Run an action body, then redirect back to `path` with ?ok= or ?error=.
 * `fn` returns an ok message (or nothing). Auth guards must run inside `fn`'s caller first.
 */
export async function finish(path: string, fn: () => Promise<string | void>, revalidate: string[] = [path]): Promise<never> {
  let key = "ok";
  let msg = "Saved.";
  try {
    const r = await fn();
    if (typeof r === "string") msg = r;
  } catch (err) {
    if (isRedirect(err)) throw err;
    if (!(err instanceof UserError)) console.error("admin action failed", err);
    key = "error";
    msg = dbMessage(err);
  }
  for (const p of new Set([...revalidate, path.split("?")[0]])) revalidatePath(p);
  redirect(withParam(path, key, msg));
}

export function first(v: string | string[] | undefined): string | undefined {
  return Array.isArray(v) ? v[0] : v;
}
