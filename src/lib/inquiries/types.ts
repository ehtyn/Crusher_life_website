import type { InquiryType } from "../types";

/** State for useActionState(submitInquiry, INITIAL_INQUIRY_STATE). */
export interface InquiryFormState {
  ok: boolean;
  error: string | null;
  fieldErrors: Partial<Record<"name" | "email" | "company" | "message" | "files" | "type", string>>;
}

export const INITIAL_INQUIRY_STATE: InquiryFormState = { ok: false, error: null, fieldErrors: {} };

/**
 * Form fields submitInquiry reads:
 *   type        InquiryType ("machine_sale" | "machine_repair" | "engineering")
 *   productSku  optional (machine inquiries)
 *   name, email, company (optional), message
 *   files       optional, multiple <input type="file" name="files"> (engineering only; images or PDF)
 *   website     honeypot: must stay empty (hide it visually, aria-hidden, tabIndex -1)
 */
export type InquiryFieldName = "type" | "productSku" | "name" | "email" | "company" | "message" | "files" | "website";
export type { InquiryType };
