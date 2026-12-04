import { defineConfig } from "@playwright/test";

// WEB_URL set: test that deployed site. Otherwise build output is started locally on port 3100.
const url = process.env.WEB_URL;
export default defineConfig({
  testDir: "./e2e",
  timeout: 120_000,
  retries: 1,
  reporter: [["list"]],
  use: { baseURL: url ?? "http://localhost:3100", viewport: { width: 1280, height: 900 } },
  webServer: url ? undefined : { command: "npx next start -p 3100", port: 3100, reuseExistingServer: true, timeout: 60_000 },
});
