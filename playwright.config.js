const { defineConfig } = require("@playwright/test");

module.exports = defineConfig({
  testDir: "e2e",
  timeout: 60_000,
  workers: 1,
  forbidOnly: Boolean(process.env.CI),
  reporter: process.env.CI ? [["list"], ["html", { open: "never" }]] : "list",
  use: {
    baseURL: "http://localhost:4330",
    viewport: { width: 412, height: 915 }, // a common phone
    trace: "retain-on-failure",
  },
  webServer: {
    command: "node e2e/server.js",
    url: "http://localhost:4330",
    reuseExistingServer: !process.env.CI,
  },
});
