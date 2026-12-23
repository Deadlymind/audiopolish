// Takes pictures of the pages for people to look at. Nothing here can fail a
// release; it only fills e2e/.shots.
import { mkdirSync, readFileSync } from "node:fs";
import { type Browser, type Page, test } from "@playwright/test";
import { appOf } from "../src/kit/apps";
import { nameOf, routes, settle, type Size, sizes, type Theme } from "./site";

const folder = "e2e/.shots";
const wanted = process.env.SHOTS?.split(",").filter(Boolean);
const pages = wanted ?? routes().slice(0, 8);

type Picture = { data: string; width: number; height: number };

/** Goes down the page and back up like a visitor, so that parts which start when they come into view have started. */
async function walk(page: Page): Promise<void> {
  const height = await page.evaluate(() => document.documentElement.scrollHeight);
  const step = Math.round((page.viewportSize()?.height ?? 900) * 0.8);
  for (let top = step; top < height && top < step * 12; top += step) {
    await page.evaluate((to) => window.scrollTo({ top: to, behavior: "instant" }), top);
    await page.waitForTimeout(280);
  }
  await page.evaluate(() => window.scrollTo({ top: 0, behavior: "instant" }));
  await page.waitForTimeout(300);
}

async function take(browser: Browser, route: string, size: Size, theme: Theme, name: string): Promise<Picture> {
  const context = await browser.newContext({
    viewport: sizes[size],
    colorScheme: theme,
    hasTouch: size !== "desktop",
    isMobile: size !== "desktop",
    locale: "en-US",
  });
  const page = await context.newPage();
  await page.goto(route);
  await settle(page, 1200);
  await page.screenshot({ path: `${folder}/${name}.${size}.${theme}.jpg`, type: "jpeg", quality: 82 });
  if (size !== "tablet") await walk(page);
  const full = await page.screenshot({ type: "jpeg", quality: 80, fullPage: true });
  const height = await page.evaluate(() => document.documentElement.scrollHeight);
  await context.close();
  return { data: full.toString("base64"), width: sizes[size].width, height };
}

/** Lays long pages out as strips next to each other, so a whole page fits in one picture. */
async function sheet(browser: Browser, picture: Picture, name: string, strips: number, stripWidth: number): Promise<void> {
  const scale = stripWidth / picture.width;
  const count = Math.min(strips, Math.max(1, Math.ceil(picture.height / Math.ceil(picture.height / strips))));
  const tall = Math.ceil((picture.height * scale) / count);
  const gap = 12;
  const page = await browser.newPage({ viewport: { width: count * (stripWidth + gap) + gap, height: tall + 2 * gap } });
  const strip = (index: number) =>
    `<div style="width:${stripWidth}px;height:${tall}px;background:url(data:image/jpeg;base64,${picture.data}) 0 ${-index * tall}px/${stripWidth}px auto no-repeat"></div>`;
  await page.setContent(`<body style="margin:0;background:#7a7f8a;display:flex;gap:${gap}px;padding:${gap}px">${Array.from({ length: count }, (_, index) => strip(index)).join("")}</body>`);
  await page.waitForTimeout(100);
  await page.screenshot({ path: `${folder}/${name}.jpg`, type: "jpeg", quality: 80 });
  await page.close();
}

for (const route of pages) {
  const name = nameOf(route);
  test(`pictures of ${name}`, async ({ browser }) => {
    test.setTimeout(120_000);
    mkdirSync(folder, { recursive: true });
    for (const theme of ["light", "dark"] as const) {
      const desktop = await take(browser, route, "desktop", theme, name);
      if (desktop.height > 1300) await sheet(browser, desktop, `${name}.whole.${theme}`, 3, 620);
      const phone = await take(browser, route, "phone", theme, name);
      if (phone.height > 1000) await sheet(browser, phone, `${name}.phone-whole.${theme}`, 5, 320);
    }
    await take(browser, route, "tablet", "light", name);
  });
}

// The home page and the tool in languages with long words, with other letters and from right to left, side by side.
const tongues = ["de", "ru", "ar", "hi", "ja", "ko"];
const id = (JSON.parse(readFileSync("package.json", "utf8")).name as string).replace("pdfkit-tools", "pdfkit");
const places = wanted ? [] : [...new Set(["/", appOf(id)?.at ?? "/"])];
for (const route of places) {
  const name = route === "/" ? "home" : "tool";
  for (const size of ["desktop", "phone"] as const) {
    test(`pictures of ${name} in ${tongues.length} languages, ${size}`, async ({ browser }) => {
      test.setTimeout(120_000);
      mkdirSync(folder, { recursive: true });
      const { width, height } = sizes[size];
      const shown = size === "desktop" ? 640 : 316;
      const parts: string[] = [];
      for (const lang of tongues) {
        const context = await browser.newContext({ viewport: { width, height }, hasTouch: size === "phone", isMobile: size === "phone", locale: "en-US", serviceWorkers: "block" });
        const page = await context.newPage();
        await page.goto(`${route}?lang=${lang}`);
        await page.waitForFunction((code) => document.documentElement.lang === code, lang);
        await settle(page, 900);
        const picture = await page.screenshot({ type: "jpeg", quality: 82 });
        await context.close();
        parts.push(`<figure style="margin:0;font:14px sans-serif;color:#fff">${lang}<img style="display:block;width:${shown}px" src="data:image/jpeg;base64,${picture.toString("base64")}"></figure>`);
      }
      const page = await browser.newPage({ viewport: { width: size === "desktop" ? 3 * 652 + 12 : 6 * 328 + 12, height: 400 } });
      await page.setContent(`<body style="margin:0;background:#5b606b;display:flex;flex-wrap:wrap;gap:12px;padding:12px">${parts.join("")}</body>`);
      await page.waitForTimeout(150);
      await page.screenshot({ path: `${folder}/tongues.${name}.${size}.jpg`, type: "jpeg", quality: 84, fullPage: true });
      await page.close();
    });
  }
}
