import { defineConfig, devices } from "@playwright/test";

const basePath = (process.env.BASE_PATH ?? "").replace(/\/+$/, "");
// Separate result folders so the root and /site project-path runs do not overwrite each other.
const runName = basePath ? `base-path${basePath.replace(/\//g, "-")}` : "root";

export default defineConfig({
  testDir: "./e2e",
  outputDir: `test-results/${runName}`,
  forbidOnly: !!process.env.CI,
  retries: 0,
  reporter: [
    ...(process.env.CI ? [["github"] as const] : []),
    ["list"],
    ["html", { open: "never", outputFolder: `playwright-report/${runName}` }],
  ],
  use: {
    ...devices["Desktop Chrome"],
    baseURL: `http://127.0.0.1:4173${basePath}/`,
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
  },
  webServer: {
    command: "node scripts/static-server.mjs",
    port: 4173,
    reuseExistingServer: !process.env.CI,
  },
});
