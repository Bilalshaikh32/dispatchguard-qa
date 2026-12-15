import { defineConfig } from "@playwright/test";

const chromiumPath = process.env.CHROMIUM_EXECUTABLE_PATH;
const launchOptions = chromiumPath ? { executablePath: chromiumPath } : undefined;

export default defineConfig({
  testDir: "./tests",
  fullyParallel: true,
  workers: 2,
  retries: 0,
  timeout: 20_000,
  forbidOnly: !!process.env.CI,
  reporter: [
    ["list"],
    ["html", { open: "never" }],
    ["junit", { outputFile: "test-results/junit.xml" }],
    ["json", { outputFile: "test-results/results.json" }],
  ],
  use: {
    browserName: "chromium",
    launchOptions,
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
  },
  projects: [
    { name: "api-db", testMatch: "**/api.spec.ts" },
    { name: "desktop-chromium", testMatch: "**/browser.spec.ts", use: { viewport: { width: 1440, height: 900 } } },
    { name: "mobile-viewport", testMatch: "**/browser.spec.ts", use: { viewport: { width: 390, height: 844 }, deviceScaleFactor: 1, hasTouch: true } },
  ],
});
