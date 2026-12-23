// Draws the pictures that chat apps and social networks show for a shared link,
// one per language, from e2e/social-card.html. The card borrows the site's own
// fonts and colours. The pictures end up next to the others in e2e/.shots.
import { existsSync, readFileSync } from "node:fs";
import { expect, test } from "@playwright/test";
import { settle } from "./site";

const card = "e2e/social-card.html";
const copy = "public/social/copy.json";

/** A Chinese line may end after any sign, also in the middle of a word. A sign without a width keeps the words of a picture whole. */
const joined = (text: string): string =>
  [...new Intl.Segmenter("zh", { granularity: "word" }).segment(text)].map(({ segment }) => (/^\p{Script=Han}{2,4}$/u.test(segment) ? [...segment].join("\u2060") : segment)).join("");

/** Letters that no font of their element has: they are drawn as an empty box, all of them the same one. */
function boxes(): string[] {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 72;
  const pen = canvas.getContext("2d", { willReadFrequently: true });
  const frame = document.body.lastElementChild;
  if (!pen || !frame) return ["no card"];
  const drawn = (letter: string, font: string) => {
    pen.clearRect(0, 0, 72, 72);
    pen.font = font;
    pen.fillText(letter, 12, 50);
    return pen.getImageData(0, 0, 72, 72).data.join();
  };
  const missing = new Set<string>();
  const nodes = document.createTreeWalker(frame, NodeFilter.SHOW_TEXT);
  while (nodes.nextNode()) {
    const { nodeValue, parentElement } = nodes.currentNode;
    if (!parentElement || !nodeValue?.trim() || parentElement.closest("style, script")) continue;
    const { fontWeight, fontFamily } = getComputedStyle(parentElement);
    const font = `${fontWeight} 40px ${fontFamily}`;
    const box = drawn("\u0378", font);
    for (const letter of new Set(nodeValue.match(/\p{L}/gu) ?? [])) if (drawn(letter, font) === box) missing.add(letter);
  }
  return [...missing];
}

/** Lines of the words that leave a box they stand in: once a Japanese one ran over the picture beside it. */
function outside(): string[] {
  const left: string[] = [];
  for (const place of document.querySelectorAll<HTMLElement>("[data-fit]")) {
    const range = document.createRange();
    range.selectNodeContents(place);
    for (const line of range.getClientRects()) {
      if (line.width < 1) continue;
      for (let box = place.parentElement; box && box !== document.body; box = box.parentElement) {
        const { left: from, right: to } = box.getBoundingClientRect();
        if (to > from && (line.left < from - 1 || line.right > to + 1)) {
          left.push(`${Math.round(line.left)}..${Math.round(line.right)} in ${box.className || box.tagName} ${Math.round(from)}..${Math.round(to)}`);
          break;
        }
      }
    }
  }
  return left;
}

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
    const filled = markup.replaceAll("{{text}}", (lang === "zh" ? joined(text) : text).replaceAll("&", "&amp;").replaceAll("<", "&lt;")).replaceAll("{{name}}", name);
    await page.evaluate((html) => {
      // Set aside the page itself; its style sheets, fonts and variables stay.
      const frame = document.createElement("div");
      frame.setAttribute("data-user-content", "");
      frame.setAttribute("translate", "no");
      // Korean lines end between words, never inside one, whatever the card says about its other languages. Japanese
      // ones end where a phrase does.
      frame.innerHTML = `${html}<style>html[lang="ko"] [data-user-content] * { word-break: keep-all !important; }</style><style id="phrases">html[lang="ja"] [data-user-content] * { word-break: auto-phrase !important; }</style>`;
      Object.assign(frame.style, { position: "fixed", inset: "0", width: "1200px", height: "630px", zIndex: "2147483647", overflow: "hidden", background: "white" });
      document.body.append(frame);
      document.documentElement.style.overflow = "hidden";
    }, filled);
    await settle(page, 350);
    // A phrase wider than its place breaks like any other Japanese line.
    if (lang === "ja" && (await page.evaluate(outside)).length) {
      await page.evaluate(() => document.getElementById("phrases")?.remove());
      await settle(page, 350);
    }
    expect(await page.evaluate(outside), `every line stays in its place in ${lang}`).toEqual([]);
    const tight = await page.evaluate(() => [...document.querySelectorAll<HTMLElement>("[data-fit]")].filter((one) => one.scrollWidth > one.clientWidth + 1 || one.scrollHeight > one.clientHeight + 1).length);
    expect(tight, `the text fits its place in ${lang}`).toBe(0);
    // A style sheet of the page once took the size of the words away: they were 16 px large, and they "fitted".
    const size = await page.evaluate(() => {
      const spoken = [...document.querySelectorAll<HTMLElement>("[data-fit], [data-fit] *")].filter((one) => [...one.childNodes].some((node) => node.nodeType === Node.TEXT_NODE && node.nodeValue?.trim()));
      return Math.max(0, ...spoken.map((one) => Number.parseFloat(getComputedStyle(one).fontSize)));
    });
    expect(size, `the words can be read in a small preview in ${lang}`).toBeGreaterThanOrEqual(36);
    expect.soft(await page.evaluate(boxes), `letters without a shape in ${lang}: put "Loadout Script" into the card's own font-family`).toEqual([]);
    await page.screenshot({ path: `e2e/.shots/social.${lang}.png`, type: "png" });
  }
});
