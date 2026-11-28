// Pure inquiry form validation (no server-only imports so it is unit-testable).
import { z } from "zod";
import type { InquiryType } from "./types";

export const MAX_FILES = 5;
// Vercel functions accept request bodies up to 4.5 MB, so all files together stay under 4 MB.
export const MAX_FILE_BYTES = 4 * 1024 * 1024;
export const MAX_TOTAL_BYTES = 4 * 1024 * 1024;
export const ALLOWED_FILE_TYPES = ["image/jpeg", "image/png", "image/webp", "image/heic", "application/pdf"] as const;

export interface FileLike {
  name: string;
  size: number;
  type: string;
}

export interface InquiryInput {
  type: InquiryType;
  productSku: string | null;
  name: string;
  email: string;
  company: string | null;
  message: string;
}

export type InquiryFieldErrors = Partial<Record<"name" | "email" | "company" | "message" | "files" | "type", string>>;

export type ValidationResult =
  | { ok: true; honeypot: false; data: InquiryInput; files: File[] }
  | { ok: false; honeypot: true }
  | { ok: false; honeypot: false; fieldErrors: InquiryFieldErrors };

const schema = z.object({
  type: z.enum(["machine_sale", "machine_repair", "engineering"], { message: "Choose an inquiry type." }),
  name: z.string().trim().min(1, "Enter your name.").max(120, "Keep this under 120 characters."),
  email: z.string().trim().max(200, "Keep this under 200 characters.").email("Enter a valid email."),
  company: z.string().trim().max(160, "Keep this under 160 characters.").optional(),
  message: z
    .string()
    .trim()
    .min(10, "Tell us a little more (at least 10 characters).")
    .max(4000, "Keep this under 4000 characters."),
  productSku: z.string().trim().max(80, "Invalid product.").optional(),
});

function str(form: FormData, key: string): string {
  const v = form.get(key);
  return typeof v === "string" ? v : "";
}

export function validateFiles(files: FileLike[]): string | null {
  if (files.length > MAX_FILES) return `Attach at most ${MAX_FILES} files.`;
  for (const f of files) {
    if (!(ALLOWED_FILE_TYPES as readonly string[]).includes(f.type)) return "Files must be JPG, PNG, WebP, HEIC or PDF.";
    if (f.size > MAX_FILE_BYTES) return "Files must total 4 MB or less.";
  }
  if (files.reduce((n, f) => n + f.size, 0) > MAX_TOTAL_BYTES) return "Files must total 4 MB or less.";
  return null;
}

export function validateInquiry(form: FormData): ValidationResult {
  if (str(form, "website").trim() !== "") return { ok: false, honeypot: true };

  const parsed = schema.safeParse({
    type: str(form, "type"),
    name: str(form, "name"),
    email: str(form, "email"),
    company: str(form, "company"),
    message: str(form, "message"),
    productSku: str(form, "productSku"),
  });
  const fieldErrors: InquiryFieldErrors = {};
  if (!parsed.success) {
    for (const issue of parsed.error.issues) {
      const key = issue.path[0] as keyof InquiryFieldErrors | "productSku";
      if (key === "productSku") continue;
      if (!fieldErrors[key]) fieldErrors[key] = issue.message;
    }
  }

  const files = form
    .getAll("files")
    .filter((v): v is File => typeof v !== "string" && v.size > 0);
  if (parsed.success && parsed.data.type === "engineering") {
    const err = validateFiles(files);
    if (err) fieldErrors.files = err;
  }
  if (!parsed.success || Object.keys(fieldErrors).length > 0) return { ok: false, honeypot: false, fieldErrors };

  const d = parsed.data;
  return {
    ok: true,
    honeypot: false,
    data: {
      type: d.type,
      productSku: d.productSku ? d.productSku : null,
      name: d.name,
      email: d.email,
      company: d.company ? d.company : null,
      message: d.message,
    },
    files: d.type === "engineering" ? files : [],
  };
}

/** Safe filename for a storage path segment. */
export function sanitiseFilename(name: string): string {
  const base = name.split(/[\\/]/).pop() ?? "file";
  const cleaned = base.replace(/[^A-Za-z0-9._-]+/g, "_").replace(/^\.+/, "").slice(-80);
  return cleaned || "file";
}
