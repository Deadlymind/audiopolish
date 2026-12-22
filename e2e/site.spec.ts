// Checks every page of the built site: it loads cleanly, fits the screen,
// can be used with a keyboard and a screen reader, and links somewhere real.
import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";
import { nameOf, overflow, report, routes, settle, sizes, standIn, untranslated, watch } from "./site";
import { resolveFile } from "./serve.mjs";

const pages = routes();

for (const route of pages) {
  test.describe(nameOf(route), () => {
    for (const size of ["desktop", "phone"] as const) {
      test(`loads cleanly on a ${size}`, async ({ page }) => {
        const problems = watch(page);
        await page.setViewportSize(sizes[size]);
        const response = await page.goto(route);
        expect(response?.status()).toBe(200);
        await settle(page);
        expect(await page.title()).not.toBe("");
        expect(await page.locator("h1").count(), "one h1 on the page").toBe(1);
        expect(await overflow(page), "nothing pushes the page sideways").toEqual([]);
        expect(problems).toEqual([]);
      });
    }

    for (const theme of ["light", "dark"] as const) {
      test(`is accessible in ${theme}`, async ({ page }) => {
        await page.emulateMedia({ colorScheme: theme, reducedMotion: "reduce" });
        await page.goto(route);
        await settle(page);
        const { violations } = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"]).analyze();
        const serious = violations
          .filter((found) => found.impact === "serious" || found.impact === "critical")
          .map((found) => `${found.id}: ${found.nodes.slice(0, 4).map((node) => `${node.target.join(" ")} ${node.any[0]?.message ?? ""}`).join(" | ")}`);
        expect(serious).toEqual([]);
      });
    }
  });
}

test("links lead to pages that exist", () => {
  const broken = new Set<string>();
  const files = (dir: string): string[] =>
    readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
      if (/^[._]/.test(entry.name)) return [];
      const full = path.join(dir, entry.name);
      return entry.isDirectory() ? files(full) : entry.name.endsWith(".html") ? [full] : [];
    });
  for (const file of files("out")) {
    const html = readFileSync(file, "utf8").replace(/<script[\s\S]*?<\/script>/g, "");
    for (const [, href] of html.matchAll(/<a\b[^>]*?\shref="([^"]+)"/g)) {
      if (!href.startsWith("/") || href.startsWith("//")) continue;
      const [address] = href.replaceAll("&amp;", "&").split(/[?#]/);
      if (address && !resolveFile("out", address)) broken.add(`${path.relative("out", file)}: ${href}`);
    }
  }
  expect([...broken]).toEqual([]);
});

// German has the longest words and Arabic runs right to left.
for (const lang of ["de", "ar"]) {
  test(`fits the screen in ${lang}`, async ({ page }) => {
    test.setTimeout(150_000);
    const wide: string[] = [];
    for (const size of ["phone", "desktop"] as const) {
      await page.setViewportSize(sizes[size]);
      for (const route of pages.slice(0, 8)) {
        await page.goto(`${route}?lang=${lang}`);
        await page.waitForFunction((wanted) => document.documentElement.lang === wanted, lang);
        await settle(page, 120);
        for (const found of await overflow(page)) wide.push(`${size} ${route}: ${found}`);
      }
    }
    expect(wide).toEqual([]);
  });
}

// Reported, and enforced once package.json says the texts are translated.
test("texts have translations", async ({ page }) => {
  test.setTimeout(180_000);
  await standIn(page);
  const left: Record<string, string[]> = {};
  for (const route of pages) {
    await page.goto(route);
    await page.waitForFunction(() => document.documentElement.lang === "fr");
    await settle(page, 120);
    const found = await untranslated(page);
    if (found.length) left[route] = found;
  }
  report("untranslated-pages", left);
});
