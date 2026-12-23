import { defineConfig } from "@playwright/test";
import both from "./both.config";

// The long look at both designs in other languages: see states.spec.ts and .github/workflows/words.yml.
export default defineConfig({
  ...both,
  testMatch: ["both/states.spec.ts"],
  retries: 0,
  reporter: [["line"], ["json", { outputFile: "../.report/states.json" }]],
});
