// Documented Acrium error details that do not get their own AcriumErrorCode (types.ts is a
// frozen contract). They surface as AcriumError code "api_error" plus a `detail` string.
import { AcriumError, type AcriumErrorCode } from "./types";

export type AcriumErrorDetail =
  | "unknown_sku"
  | "order_not_found"
  | "image_not_found"
  | "order_not_pending"
  | "idempotency_key_reused"
  | "duplicate_lead"
  | "invalid_request"
  | "unknown_column";

export class AcriumDetailError extends AcriumError {
  constructor(
    message: string,
    public readonly detail: string,
    status: number | null,
    code: AcriumErrorCode = "api_error",
    retryAfterSeconds: number | null = null,
  ) {
    super(code, message, status, retryAfterSeconds);
    this.name = "AcriumDetailError";
  }
}

/** The documented `detail` of an error, or null. */
export function errorDetail(e: unknown): string | null {
  return e instanceof AcriumDetailError ? e.detail : null;
}
