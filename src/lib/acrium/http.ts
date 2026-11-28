// Real Acrium client: POST {api_id, api_key, request_type, requested_data} to one URL.
// The API key is only ever placed in the request body; it never appears in errors or logs.
import { AcriumDetailError } from "./errors";
import { normalizeProductRow } from "./normalize";
import * as prov from "./request-shapes";
import {
  ACRIUM_COLUMNS,
  AcriumError,
  type AcriumClient,
  type AcriumProduct,
  type ListProductsResult,
} from "./types";

export interface HttpAcriumConfig {
  url: string;
  apiId: string | undefined;
  apiKey: string | undefined;
  fetchImpl?: typeof fetch;
}

const TIMEOUT_MS = 15_000;
const ROW_ENVELOPE_KEYS = ["data", "products", "items", "result"] as const;

/** Throws if `cost` (or anything not in the allowed column list) is about to be requested. */
function assertColumns(requested: readonly unknown[], skuFirst: boolean): void {
  const cols = skuFirst ? requested.slice(1) : requested;
  for (const c of cols) {
    if (c === "cost" || !(ACRIUM_COLUMNS as readonly unknown[]).includes(c)) {
      throw new Error(`refusing to request column ${String(c)}`);
    }
  }
}

function parseRetryAfter(header: string | null): number | null {
  if (!header) return null;
  const n = Number(header);
  if (Number.isFinite(n) && n >= 0) return Math.ceil(n);
  const t = Date.parse(header);
  if (Number.isFinite(t)) return Math.max(0, Math.ceil((t - Date.now()) / 1000));
  return null;
}

function messageFromBody(body: unknown, fallback: string): string {
  if (body && typeof body === "object") {
    const e = (body as Record<string, unknown>).error ?? (body as Record<string, unknown>).message;
    if (typeof e === "string" && e) return e;
    if (e && typeof e === "object") {
      const m = (e as Record<string, unknown>).message;
      if (typeof m === "string" && m) return m;
    }
  }
  return fallback;
}

/** Pull row objects out of whichever envelope the API used. */
function extractRows(body: unknown): unknown[] {
  if (Array.isArray(body)) return body;
  if (body && typeof body === "object") {
    const b = body as Record<string, unknown>;
    for (const k of ROW_ENVELOPE_KEYS) {
      const v = b[k];
      if (Array.isArray(v)) return v;
      if (v && typeof v === "object") return [v];
    }
    if (typeof b.sku === "string") return [b];
  }
  return [];
}

export function createHttpAcrium(config: HttpAcriumConfig): AcriumClient {
  const doFetch = config.fetchImpl ?? fetch;

  async function call(
    requestType: string,
    requestedData: unknown,
    opts: { write?: boolean; extra?: Record<string, unknown>; allow409?: boolean } = {},
  ): Promise<{ status: number; body: unknown }> {
    const { apiId, apiKey } = config;
    if (!apiId || !apiKey) throw new AcriumError("not_configured", "Acrium API id/key are not configured");

    const scrub = (s: string) => s.split(apiKey).join("[redacted]");
    let res: Response;
    try {
      res = await doFetch(config.url, {
        method: "POST",
        headers: { "content-type": "application/json", accept: "application/json" },
        body: JSON.stringify({ api_id: apiId, api_key: apiKey, request_type: requestType, requested_data: requestedData, ...opts.extra }),
        signal: AbortSignal.timeout(TIMEOUT_MS),
        cache: "no-store",
      });
    } catch (e) {
      const timedOut = e instanceof Error && (e.name === "TimeoutError" || e.name === "AbortError");
      throw new AcriumError("network", scrub(timedOut ? `Acrium request timed out (${requestType})` : `Acrium request failed (${requestType}): ${e instanceof Error ? e.message : "network error"}`));
    }

    let body: unknown = null;
    const text = await res.text().catch(() => "");
    if (text) {
      try {
        body = JSON.parse(text);
      } catch {
        body = null;
      }
    }

    const status = res.status;
    if (status >= 200 && status < 300) {
      if (body && typeof body === "object" && !Array.isArray(body) && (body as Record<string, unknown>).error) {
        throw new AcriumError("api_error", scrub(messageFromBody(body, "Acrium returned an error")), status);
      }
      return { status, body };
    }
    if (status === 409 && opts.allow409) return { status, body };

    const msg = scrub(messageFromBody(body, `Acrium returned HTTP ${status}`));
    const errName = body && typeof body === "object" && typeof (body as Record<string, unknown>).error === "string" ? ((body as Record<string, unknown>).error as string) : null;
    if (status === 429) {
      const fromBody = body && typeof body === "object" ? Number((body as Record<string, unknown>).retry_after) : NaN;
      const retry = parseRetryAfter(res.headers.get("retry-after")) ?? (Number.isFinite(fromBody) ? Math.ceil(fromBody) : null);
      throw new AcriumError("rate_limited", msg, status, retry);
    }
    if (status === 400) {
      if (errName === "invalid_request" || errName === "unknown_column") throw new AcriumDetailError(msg, errName, status, "bad_request");
      throw new AcriumError("bad_request", msg, status);
    }
    if (status === 401) throw new AcriumError("unauthorized", msg, status);
    if (status === 403) throw new AcriumError(opts.write || errName === "write_not_allowed" ? "write_not_allowed" : "unauthorized", msg, status);
    if ((status === 404 || status === 409) && errName) throw new AcriumDetailError(msg, errName, status);
    throw new AcriumError("unknown", msg, status);
  }

  function singleRow(body: unknown): AcriumProduct | null {
    const row = extractRows(body)[0];
    if (!row) return null;
    const n = normalizeProductRow(row);
    return n.ok ? n.product : null;
  }

  async function readSingle(requestType: string, sku: string, columns: readonly string[]): Promise<unknown> {
    const data = [sku, ...columns];
    assertColumns(data, true);
    try {
      return (await call(requestType, data)).body;
    } catch (e) {
      if (e instanceof AcriumError && e.code === "api_error" && /not.?found|no such|does not exist/i.test(e.message)) return null;
      throw e;
    }
  }

  return {
    mode: "http",

    async listProducts(opts = {}): Promise<ListProductsResult> {
      const columns = [...ACRIUM_COLUMNS];
      assertColumns(columns, false);
      const { body } = await call("grab_products", columns, { extra: prov.listProductsExtras(opts) });
      const items: AcriumProduct[] = [];
      const skipped: ListProductsResult["skipped"] = [];
      for (const raw of extractRows(body)) {
        const n = normalizeProductRow(raw);
        if (n.ok) items.push(n.product);
        else skipped.push({ reason: n.reason, raw });
      }
      return { items, nextCursor: prov.readNextCursor(body), skipped };
    },

    async getProduct(sku) {
      return singleRow(await readSingle("grab_single_product", sku, ACRIUM_COLUMNS));
    },

    async getInventory(sku) {
      const body = await readSingle("grab_single_inventory", sku, ["sku", "quantity"]);
      const row = extractRows(body)[0];
      if (!row || typeof row !== "object") return null;
      const r = row as Record<string, unknown>;
      const q = Number(r.quantity);
      return { sku: typeof r.sku === "string" && r.sku ? r.sku : sku, quantity: Number.isFinite(q) && q > 0 ? Math.trunc(q) : 0 };
    },

    async createOrder(input) {
      const { status, body } = await call(prov.REQUEST_TYPES.createOrder, prov.buildCreateOrderData(input), { write: true, allow409: true });
      if (status === 409) {
        const short = prov.parseInsufficientStock(body);
        if (short) return short;
        throw new AcriumDetailError(messageFromBody(body, "Acrium rejected the order (409)"), String((body as Record<string, unknown> | null)?.error ?? "conflict"), 409);
      }
      const ok = prov.parseCreateOrderResponse(body);
      if (!ok) throw new AcriumError("unknown", "Unexpected create_order response", status);
      return ok;
    },

    async cancelOrder(input) {
      await call(prov.REQUEST_TYPES.cancelOrder, prov.buildCancelOrderData(input), { write: true });
      return { ok: true };
    },

    async getImageUrl(path) {
      const { status, body } = await call(prov.REQUEST_TYPES.imageUrl, prov.buildImageUrlData(path));
      const r = prov.parseImageUrlResponse(body);
      if (!r) throw new AcriumError("unknown", "Unexpected grab_image_url response", status);
      return r;
    },

    async saveLead(input) {
      const { status, body } = await call(prov.REQUEST_TYPES.saveLead, prov.buildSaveLeadData(input), { write: true, allow409: true });
      if (status === 409 && (body as Record<string, unknown> | null)?.error !== "duplicate_lead") {
        throw new AcriumDetailError(messageFromBody(body, "Acrium rejected the lead (409)"), String((body as Record<string, unknown> | null)?.error ?? "conflict"), 409);
      }
      // 409 duplicate_lead means an open lead already exists: that counts as success.
      return prov.parseSaveLeadResponse(body);
    },
  };
}
