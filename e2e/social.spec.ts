// Draws the pictures that chat apps and social networks show for a shared link,
// one per language, from e2e/social-card.html. The card borrows the site's own
// fonts and colours. The pictures end up next to the others in e2e/.shots.
import { existsSync, readFileSync } from "node:fs";
import { expect, test } from "@playwright/test";
import { settle } from "./site";

const card = "e2e/social-card.html";
const copy = "public/social/copy.json";

test("pictures of the social cards", async ({ page }) => {
  test.skip(!existsSync(card) || !existsSync(copy), "this app has no card yet");
  test.setTimeout(180_000);
  const markup = readFileSync(card, "utf8");
  const words: Record<string, string> = JSON.parse(readFileSync(copy, "utf8"));
  const name = (await (await page.request.get("/")).text()).match(/<meta property="og:site_name" content="([^"]+)"/)?.[1] ?? "";
  await page.setViewportSize({ width: 1200, height: 630 });
  await page.emulateMedia({ colorScheme: "light", reducedMotion: "reduce" });
  for (const [lang, text] of Object.entries(words)) {
    await page.goto(`/?lang=${lang}`);
    await page.waitForFunction((wanted) => document.documentElement.lang === wanted, lang);
    const filled = markup.replaceAll("{{text}}", text.replaceAll("&", "&amp;").replaceAll("<", "&lt;")).replaceAll("{{name}}", name);
    await page.evaluate((html) => {
      // Set aside the page itself; its style sheets, fonts and variables stay.
      const frame = document.createElement("div");
      frame.setAttribute("data-user-content", "");
      frame.setAttribute("translate", "no");
      frame.innerHTML = html;
      Object.assign(frame.style, { position: "fixed", inset: "0", width: "1200px", height: "630px", zIndex: "2147483647", overflow: "hidden", background: "white" });
      document.body.append(frame);
      document.documentElement.style.overflow = "hidden";
    }, filled);
    await settle(page, 350);
    const tight = await page.evaluate(() => [...document.querySelectorAll<HTMLElement>("[data-fit]")].filter((one) => one.scrollWidth > one.clientWidth + 1 || one.scrollHeight > one.clientHeight + 1).length);
    expect(tight, `the text fits its place in ${lang}`).toBe(0);
    await page.screenshot({ path: `e2e/.shots/social.${lang}.png`, type: "png" });
  }
});
