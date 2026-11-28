import { defineConfig, devices } from "@playwright/test";
import { existsSync } from "node:fs";

// Smoke tests run against `next start` with local Postgres, fake Acrium and mock payments.
// Prepare first: `npm run db:setup && npm run build` (CI does this), then `npm run e2e`.
const PORT = Number(process.env.E2E_PORT ?? 3200);
const baseURL = `http://localhost:${PORT}`;
const localChromium = "/opt/pw-browsers/chromium";
const executablePath = process.env.PW_CHROMIUM_PATH ?? (existsSync(localChromium) ? localChromium : undefined);

export default defineConfig({
  testDir: "e2e",
  fullyParallel: false,
  workers: 1,
  retries: process.env.CI ? 1 : 0,
  timeout: 60_000,
  reporter: process.env.CI ? [["list"], ["html", { open: "never" }]] : "list",
  use: {
    baseURL,
    trace: "off",
    screenshot: "only-on-failure",
    launchOptions: executablePath ? { executablePath } : {},
  },
  projects: [
    { name: "desktop", use: { ...devices["Desktop Chrome"], viewport: { width: 1440, height: 900 } } },
    { name: "mobile", use: { ...devices["Pixel 7"], viewport: { width: 390, height: 844 } }, grep: /@mobile/ },
  ],
  webServer: {
    command: `npx next start -p ${PORT}`,
    url: `${baseURL}/api/health`,
    reuseExistingServer: !process.env.CI,
    timeout: 120_000,
    env: {
      SITE_URL: baseURL,
      ACRIUM_MODE: "fake",
      PAYMENTS_PROVIDER: "mock",
      AUTH_PROVIDER: "local",
      STORAGE_PROVIDER: "local",
      ENABLE_DEV_TOOLS: "1",
      DATABASE_URL: process.env.DATABASE_URL ?? "postgresql://postgres:postgres@localhost:5432/crusher_life",
      SESSION_SECRET: "e2e-session-secret",
    },
  },
});
