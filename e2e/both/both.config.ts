import { defineConfig } from "@playwright/test";

// Both designs of the app behind the real web server, at the real address. The publish workflow starts the
// server and tells the machine that this address is its own, so no test ever talks to the live site.
export default defineConfig({
  testDir: "..",
  // The app's own tests for saved work that goes from one design to the other stand in classic.spec.ts.
  testMatch: ["both/both.spec.ts", "classic.spec.ts"],
  outputDir: "../.results",
  fullyParallel: true,
  workers: 4,
  // One stumble of the browser must not keep a fix from going online. The summary still names it.
  retries: 1,
  // GitHub's machines draw 3D pages with the processor alone, and one of them can stand still for half a minute.
  timeout: 180_000,
  expect: { timeout: 40_000 },
  reporter: [["line"], ["json", { outputFile: "../.report/both.json" }]],
  use: {
    baseURL: process.env.SITE_URL,
    channel: "chrome",
    locale: "en-US",
    timezoneId: "UTC",
    actionTimeout: 20_000,
    ignoreHTTPSErrors: true,
    serviceWorkers: "block",
    screenshot: "only-on-failure",
    launchOptions: { args: ["--host-resolver-rules=MAP *.deadlymind.com 127.0.0.1:443", "--ignore-certificate-errors", "--enable-unsafe-swiftshader"] },
  },
});
