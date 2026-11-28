"use server";
import { headers } from "next/headers";
import { getAcrium } from "@/lib/acrium";
import { getCurrentUser } from "@/lib/auth";
import { q, q1, withService } from "@/lib/db";
import { getStorage } from "@/lib/storage";
import { allowRequest } from "./rate-limit";
import type { InquiryFormState } from "./types";
import { sanitiseFilename, validateInquiry } from "./validate";

const GENERIC_ERROR = "Something went wrong. Please try again.";

export async function submitInquiry(_prev: InquiryFormState, form: FormData): Promise<InquiryFormState> {
  const ok: InquiryFormState = { ok: true, error: null, fieldErrors: {} };
  try {
    const result = validateInquiry(form);
    if (result.honeypot) return ok;

    const h = await headers();
    const ip = h.get("x-forwarded-for")?.split(",")[0]?.trim() || "unknown";
    if (!allowRequest(`inquiry:${ip}`)) return { ok: false, error: "Too many requests. Try again later.", fieldErrors: {} };

    if (!result.ok) return { ok: false, error: null, fieldErrors: result.fieldErrors };
    const { data, files } = result;

    if (data.productSku) {
      const sku = data.productSku;
      const found = await withService((db) =>
        q1(db, "select 1 as ok from products where sku = $1 and active and kind = 'machine'", [sku]),
      );
      if (!found) return { ok: false, error: "That product is no longer available.", fieldErrors: {} };
    }

    const user = await getCurrentUser();
    const inquiryId = await withService(async (db) => {
      const rows = await q<{ id: string }>(
        db,
        `insert into inquiries (type, product_sku, user_id, name, email, company, message)
         values ($1, $2, $3, $4, $5, $6, $7) returning id`,
        [data.type, data.productSku, user?.id ?? null, data.name, data.email, data.company, data.message],
      );
      return rows[0].id;
    });

    if (files.length > 0) {
      const storage = getStorage();
      const paths: string[] = [];
      for (const [i, file] of files.entries()) {
        const p = `${inquiryId}/${i}-${sanitiseFilename(file.name)}`;
        await storage.put("inquiry-files", p, new Uint8Array(await file.arrayBuffer()), file.type);
        paths.push(p);
      }
      await withService((db) => db.query("update inquiries set file_paths = $2 where id = $1", [inquiryId, paths]));
    }

    try {
      const { leadId } = await getAcrium().saveLead({
        type: data.type,
        name: data.name,
        email: data.email,
        company: data.company,
        message: data.message,
        productSku: data.productSku,
        externalRef: inquiryId,
      });
      if (leadId) {
        await withService((db) => db.query("update inquiries set acrium_lead_id = $2 where id = $1", [inquiryId, leadId]));
      }
    } catch (err) {
      console.error("inquiry: Acrium saveLead failed", inquiryId, err instanceof Error ? err.message : err);
    }
    return ok;
  } catch (err) {
    console.error("inquiry: submit failed", err instanceof Error ? err.message : err);
    return { ok: false, error: GENERIC_ERROR, fieldErrors: {} };
  }
}
