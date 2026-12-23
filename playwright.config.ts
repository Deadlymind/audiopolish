import { readFileSync } from "node:fs";
import { defineConfig } from "@playwright/test";

// The tests run against the built site in out/, exactly as it is published.
// Set BASE_URL to test another address.
// The app gets a name of its own, so that tests can play another Loadout app next to it.
const name = JSON.parse(readFileSync("package.json", "utf8")).name.replace("pdfkit-tools", "pdfkit");
const baseURL = process.env.BASE_URL ?? `http://${name}.localhost:4173`;

export default defineConfig({
  testDir: "e2e",
  // Needs both designs side by side: the publish workflow runs it.
  testIgnore: ["both/**", "classic.spec.ts"],
  outputDir: "e2e/.results",
  fullyParallel: true,
  workers: process.env.CI ? 4 : 2,
  retries: 0,
  timeout: 60_000,
  expect: { timeout: 10_000 },
  reporter: [["line"], ["json", { outputFile: "e2e/.report/results.json" }]],
  use: {
    baseURL,
    // The runner already has Chrome, and only Chrome itself can record H.264 video.
    channel: "chrome",
    locale: "en-US",
    timezoneId: "UTC",
    acceptDownloads: true,
    // Something that cannot be pressed is reported with the reason, before the whole test runs out of time.
    actionTimeout: 30_000,
    // A kept copy of the site would hide what a page really loads. Only the test of working offline allows it.
    serviceWorkers: "block",
    screenshot: "only-on-failure",
    permissions: ["clipboard-read", "clipboard-write"],
    launchOptions: {
      args: ["--enable-unsafe-swiftshader", "--autoplay-policy=no-user-gesture-required"],
    },
  },
  webServer: process.env.BASE_URL
    ? undefined
    : { command: "node e2e/serve.mjs out 4173", url: "http://127.0.0.1:4173", reuseExistingServer: true },
});
