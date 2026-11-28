// STUB (Phase 0). Implemented by the Acrium connector worker.
import type { AcriumClient } from "./types";

export interface HttpAcriumConfig {
  url: string;
  apiId: string | undefined;
  apiKey: string | undefined;
  fetchImpl?: typeof fetch;
}

export function createHttpAcrium(_config: HttpAcriumConfig): AcriumClient {
  throw new Error("not implemented");
}
