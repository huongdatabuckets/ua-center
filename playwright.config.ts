import { defineConfig, devices } from "@playwright/test";

// E2E_PROD=1 (npm run e2e:perf) serves the production build: SPEC's 1-second budget is about what users get, and the
// dev server is several times slower. Its own port, so it never reuses a running dev server.
const PROD = process.env.E2E_PROD === "1";
const PORT = PROD ? 3200 : 3100;

export default defineConfig({
  testDir: "./e2e",
  outputDir: "./test-results",
  fullyParallel: true,
  // One dev server serves every worker; more than 4 at once makes the AG Grid pages time out.
  workers: 4,
  reporter: [["list"]],
  // The dev server compiles each route on its first visit; with tests in parallel that can take over 5 s.
  expect: { timeout: 15_000 },
  use: {
    baseURL: `http://localhost:${PORT}`,
    viewport: { width: 1920, height: 1080 },
    trace: "retain-on-failure",
  },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"], viewport: { width: 1920, height: 1080 } } }],
  webServer: {
    command: PROD ? `npm run build && npx next start --port ${PORT}` : `npm run dev -- --port ${PORT}`,
    url: `http://localhost:${PORT}`,
    reuseExistingServer: !process.env.CI,
    // The e2e suite checks the report pages on the CSV snapshots, whatever .env.local holds; sign-in and live
    // data have their own unit tests (src/server/auth, src/lib/data).
    env: { AUTH_DISABLED: "1", DATABUCKETS_MCP_URL: "" },
    timeout: PROD ? 300_000 : 120_000,
  },
});
