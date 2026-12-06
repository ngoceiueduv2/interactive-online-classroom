import { defineConfig } from "@playwright/test";

export default defineConfig({
  testDir: "./tests/e2e",
  workers: 1,
  timeout: 30_000,
  use: {
    baseURL: "http://127.0.0.1:5185",
    channel: process.env.ILW_CHROME_CHANNEL === "chrome" ? "chrome" : undefined,
  },
  webServer: {
    command: "npx vite --host 127.0.0.1 --port 5185 --strictPort",
    url: "http://127.0.0.1:5185",
    reuseExistingServer: !process.env.CI,
    timeout: 20_000,
  },
});
