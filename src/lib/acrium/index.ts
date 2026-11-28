// Factory: ACRIUM_MODE=fake (default; seed data, no network) | http (real API).
import "server-only";
import { env } from "../env";
import { createFakeAcrium } from "./fake";
import { createHttpAcrium } from "./http";
import type { AcriumClient } from "./types";

export * from "./types";

declare global {
  var __clAcrium: AcriumClient | undefined;
}

/** Process-wide client. The fake keeps its stock in memory, so it must be a singleton. */
export function getAcrium(): AcriumClient {
  if (!globalThis.__clAcrium) {
    globalThis.__clAcrium =
      env.acriumMode === "http"
        ? createHttpAcrium({ url: env.acriumApiUrl, apiId: env.acriumApiId, apiKey: env.acriumApiKey })
        : createFakeAcrium();
  }
  return globalThis.__clAcrium;
}
