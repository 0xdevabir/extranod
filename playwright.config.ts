import { defineConfig, devices } from "@playwright/test";

// Runs against the production build, because the offline copy of the app only exists there.
export default defineConfig({
  testDir: "e2e",
  workers: 1,
  timeout: 60_000,
  expect: { timeout: 15_000 },
  reporter: "list",
  globalSetup: "./e2e/clean.ts",
  use: { ...devices["Pixel 7"], baseURL: "http://localhost:3105", locale: "en-GB", trace: "retain-on-failure" },
  webServer: {
    command: "pnpm start",
    url: "http://localhost:3105/api/health",
    reuseExistingServer: false,
    env: { DATA_DIR: ".data-e2e" },
  },
});
