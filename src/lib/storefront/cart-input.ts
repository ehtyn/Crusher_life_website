// Pure parsing of cart form input. Unit-tested.
import { isRegionCode } from "../catalog";
import { MAX_LINE_QTY } from "../cart-codec";

/** Quantity from a form field: integer 1..9999, else null. */
export function parseQuantity(raw: FormDataEntryValue | null | undefined, { allowZero = false } = {}): number | null {
  if (typeof raw !== "string") return null;
  const s = raw.trim();
  if (!/^\d{1,5}$/.test(s)) return null;
  const n = Number(s);
  if (n > MAX_LINE_QTY) return null;
  if (n === 0) return allowZero ? 0 : null;
  return n;
}

export function parseSku(raw: FormDataEntryValue | null | undefined): string | null {
  if (typeof raw !== "string") return null;
  const s = raw.trim();
  return s.length > 0 && s.length <= 80 ? s : null;
}

/** Optional free text: trimmed, control chars removed, capped; empty -> null. */
export function cleanOptional(raw: FormDataEntryValue | null | undefined, max: number): string | null {
  if (typeof raw !== "string") return null;
  const s = raw.replace(/[\u0000-\u001f\u007f]/g, " ").trim().slice(0, max);
  return s.length ? s : null;
}

export function parseRegion(raw: FormDataEntryValue | null | undefined): string | null {
  return typeof raw === "string" && isRegionCode(raw) ? raw : null;
}

/** Only same-site absolute paths: "/x" yes; "//x", "/\\x", "http://x" no. */
export function safeNextPath(raw: string | null | undefined, fallback = "/"): string {
  if (typeof raw !== "string") return fallback;
  if (!raw.startsWith("/") || raw.startsWith("//") || raw.startsWith("/\\")) return fallback;
  if (/[\u0000-\u001f]/.test(raw)) return fallback;
  return raw;
}
