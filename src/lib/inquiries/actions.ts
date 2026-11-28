"use server";
// STUB (Phase 0). Implemented by the storage/inquiries worker.
import type { InquiryFormState } from "./types";

export async function submitInquiry(_prev: InquiryFormState, _form: FormData): Promise<InquiryFormState> {
  return { ok: false, error: "Not implemented yet.", fieldErrors: {} };
}
