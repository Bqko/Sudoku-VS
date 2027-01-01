import { defineConfig } from "@playwright/test";

export default defineConfig({
  testDir: "tests/e2e",
  timeout: 30000,
  workers: 1,
  use: { baseURL: "http://localhost:8799", channel: "msedge" },
  webServer: { command: "npx wrangler dev --port 8799", url: "http://localhost:8799", reuseExistingServer: true, timeout: 60000 },
});