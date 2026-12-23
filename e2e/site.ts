// Helpers shared by every test of this site.
import { mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import type { Page } from "@playwright/test";

export const sizes = {
  desktop: { width: 1440, height: 900 },
  tablet: { width: 820, height: 1180 },
  phone: { width: 390, height: 844 },
} as const;
export type Size = keyof typeof sizes;
export type Theme = "light" | "dark";

const reports = "e2e/.report";
const shots = "e2e/.shots";

/** Every page of the built site, shortest address first. */
export function routes(folder = "out"): string[] {
  const found: string[] = [];
  const walk = (dir: string, prefix: string) => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      if (/^[._]/.test(entry.name)) continue;
      if (entry.isDirectory()) walk(path.join(dir, entry.name), `${prefix}${entry.name}/`);
      else if (entry.name === "index.html") found.push(prefix);
      else if (entry.name.endsWith(".html") && entry.name !== "404.html") found.push(prefix + entry.name.slice(0, -5));
    }
  };
  try {
    walk(folder, "/");
  } catch {
    return ["/"];
  }
  const pages = found.filter((route) => !/^\/(404|_not-found)\/?$/.test(route));
  return pages.sort((a, b) => a.split("/").length - b.split("/").length || a.localeCompare(b));
}

/** A short file name for a route: "/" is home, "/tools/base64/" is tools-base64. */
export const nameOf = (route: string) => route.replace(/^\/|\/$/g, "").replaceAll("/", "-") || "home";

/** Collects everything that goes wrong on the page from now on. */
export function watch(page: Page): string[] {
  const problems: string[] = [];
  page.on("pageerror", (error) => problems.push(`error: ${error.message.slice(0, 300)}`));
  page.on("console", (message) => {
    if (message.type() === "error") problems.push(`console: ${message.text().slice(0, 300)} (${message.location().url})`);
  });
  page.on("response", (response) => {
    if (response.status() >= 400) problems.push(`${response.status()}: ${response.url()}`);
  });
  return problems;
}

/** False once a page with the kit never said that it reacts: an older kit, which does not set the mark. */
let marks = true;

/** Waits until the page reacts, its fonts are in and it has stopped moving things around. */
export async function settle(page: Page, extra = 250): Promise<void> {
  await page.waitForLoadState("load");
  if (marks && (await page.locator("[data-kit]").count())) {
    marks = await page.waitForFunction(() => document.documentElement.dataset.loadout === "ready", undefined, { timeout: 5000 }).then(
      () => true,
      () => false,
    );
  }
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(extra);
}

/**
 * Buttons, links and fields that something else lies over, so that a click there does nothing.
 * Often it is a layer nobody sees. Each one is scrolled to the middle first, as a person would do.
 * It looks at what is there right now: open a panel or window before calling it.
 */
export async function covered(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const name = (one: Element) => {
      const mark = one.getAttribute("class")?.trim().split(/\s+/)[0];
      const words = (one.getAttribute("aria-label") || (one as HTMLElement).innerText || one.getAttribute("placeholder") || "").replace(/\s+/g, " ").trim().slice(0, 40);
      return `${one.tagName.toLowerCase()}${mark ? `.${mark}` : ""}${words ? ` “${words}”` : ""}`;
    };
    /** Everything around it that cuts off what sticks out. */
    const framesOf = (one: Element) => {
      const list: Element[] = [];
      for (let part = one.parentElement; part && part !== document.body; part = part.parentElement) if (/auto|scroll|hidden|clip/.test(getComputedStyle(part).overflow)) list.push(part);
      return list;
    };
    const around = "a, button, label, summary";
    const parts = [...document.querySelectorAll<HTMLElement>("a[href], button, label, input, select, textarea, summary, [role=slider], [role=tab], [role=button]")].filter(
      (part) => part.checkVisibility({ opacityProperty: true, visibilityProperty: true } as CheckVisibilityOptions) && !part.closest("[inert]") && !part.matches(":disabled") && getComputedStyle(part).pointerEvents !== "none",
    );
    const found = new Set<string>();
    for (const part of parts) {
      const frames = framesOf(part);
      // Boxes that nobody can scroll stay as they are.
      const still = frames.filter((frame) => !/auto|scroll/.test(getComputedStyle(frame).overflow)).map((frame) => [frame, frame.scrollLeft, frame.scrollTop] as const);
      part.scrollIntoView({ block: "center", inline: "center", behavior: "instant" });
      for (const [frame, x, y] of still) frame.scrollTo({ left: x, top: y, behavior: "instant" });
      const { left, top, width, height } = part.getBoundingClientRect();
      if (width <= 4 || height <= 4) continue;
      const clips = frames.map((frame) => frame.getBoundingClientRect());
      const hits = [[0.5, 0.5], [0.15, 0.2], [0.85, 0.2], [0.15, 0.8], [0.85, 0.8]].map(([across, down]) => {
        const x = left + width * (across as number);
        const y = top + height * (down as number);
        if (clips.some((box) => x < box.left || x > box.right || y < box.top || y > box.bottom)) return null;
        const over = document.elementFromPoint(x, y);
        if (!over || part.contains(over) || over.contains(part) || over.matches("input[type=file]")) return null;
        // In a drawing, one thing may stand in front of another.
        const [drawing, other] = [part.closest<Element>("svg"), over.closest<Element>("svg")];
        if (drawing && drawing !== part && drawing === other) return null;
        const [mine, theirs] = [part.closest<HTMLElement>(around), over.closest<HTMLElement>(around)];
        if (mine && mine === theirs) return null;
        if ([mine, theirs].some((one) => one instanceof HTMLLabelElement && (one.control === part || one.control === over || one.contains(part)))) return null;
        return over;
      });
      const over = hits[0] ?? hits.find((hit, at) => hit && hits.indexOf(hit) !== at);
      if (over) found.add(`${name(over)} lies over ${name(part)}`);
    }
    scrollTo({ top: 0, behavior: "instant" });
    return [...found];
  });
}

/** Elements that make the page scroll sideways, or an empty list. */
export async function overflow(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const room = document.documentElement.clientWidth;
    if (document.documentElement.scrollWidth <= room + 1) return [];
    const guilty: string[] = [];
    for (const element of document.querySelectorAll<HTMLElement>("body *")) {
      const box = element.getBoundingClientRect();
      if (box.width === 0 || (box.right <= room + 1 && box.left >= -1)) continue;
      let clipped = false;
      for (let up = element.parentElement; up && up !== document.body; up = up.parentElement) {
        if (getComputedStyle(up).overflowX !== "visible") {
          clipped = true;
          break;
        }
      }
      if (clipped || getComputedStyle(element).position === "fixed") continue;
      const label = element.className && typeof element.className === "string" ? `.${element.className.trim().split(/\s+/).slice(0, 3).join(".")}` : "";
      guilty.push(`${element.tagName.toLowerCase()}${label} ${Math.round(box.left)}..${Math.round(box.right)} of ${room}`);
      if (guilty.length === 6) break;
    }
    return guilty.length ? guilty : [`page is ${document.documentElement.scrollWidth} wide in ${room}`];
  });
}

/**
 * Words on buttons, links, tabs, labels and small headings that are torn in two, because a longer language needs more
 * room than English. The browser of these tests has not learned to hyphenate, others set a hyphen there: fine in a
 * large headline, which is left out here, but not on a button. Japanese and Chinese may break between signs.
 */
export async function torn(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const found = new Set<string>();
    const controls = "h1, h2, h3, h4, button, a, label, summary, legend, th, dt, [role=button], [role=tab], [role=menuitem], [role=option], [role=radio], [role=switch]";
    const walk = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    for (let text = walk.nextNode() as Text | null; text; text = walk.nextNode() as Text | null) {
      const holder = text.parentElement;
      const control = holder?.closest<HTMLElement>(controls);
      if (!holder || !control || !text.data.trim() || holder.closest("code, pre, kbd, svg, script, style, textarea, .ld-lang")) continue;
      if (!holder.checkVisibility({ opacityProperty: true, visibilityProperty: true } as CheckVisibilityOptions)) continue;
      // Words for screen readers only stand in a box of one pixel.
      const box = holder.getBoundingClientRect();
      if (getComputedStyle(holder).display !== "inline" && (box.width <= 2 || box.height <= 2)) continue;
      if (control.matches("h1, h2, h3, h4") && Number.parseFloat(getComputedStyle(holder).fontSize) > 20) continue;
      const own = holder.closest("[data-user-content], [translate=no]:not(html)");
      for (const word of text.data.matchAll(/[\p{L}\p{M}\p{N}]{2,}/gu)) {
        // Names of files and the like may break anywhere, a number may not.
        if (/[\u3040-\u30ff\u4e00-\u9fff\uac00-\ud7af]/.test(word[0]) || (own && !/^\p{N}+$/u.test(word[0]))) continue;
        const range = document.createRange();
        range.setStart(text, word.index);
        range.setEnd(text, word.index + word[0].length);
        const boxes = [...range.getClientRects()].filter((box) => box.width > 0);
        const tops = boxes.map((box) => box.top);
        if (boxes.length > 1 && Math.max(...tops) - Math.min(...tops) > 0.6 * boxes[0].height) {
          const all = (control.innerText || "").replace(/\s+/g, " ").trim();
          found.add(all.length > word[0].length + 2 ? `“${word[0]}” in “${all.slice(0, 40)}”` : `“${word[0]}”`);
        }
      }
    }
    return [...found];
  });
}

/** Writes a finding list next to the test results. */
export function report(name: string, data: unknown): void {
  mkdirSync(reports, { recursive: true });
  writeFileSync(path.join(reports, `${name}.json`), `${JSON.stringify(data, null, 2)}\n`);
}

/** Saves a picture of the current state, for people to look at. */
export async function shoot(page: Page, name: string, fullPage = false): Promise<void> {
  mkdirSync(shots, { recursive: true });
  await page.screenshot({ path: path.join(shots, `${name}.jpg`), type: "jpeg", quality: 82, fullPage });
}

/** The English texts this site has translations for. */
export function dictionary(): string[] {
  return Object.keys(JSON.parse(readFileSync("public/locales/fr.json", "utf8")));
}

// The same parts that src/app/language.tsx leaves alone.
const untouched =
  "[data-kit], [translate=no]:not(html), [data-user-content], [contenteditable], script, noscript, style, pre, code, kbd, samp, [data-export], [data-preview], .ProseMirror, .tiptap, output[data-value], .markdown-body, .md-body, .editor-mirror, .rf-root, .rf-sheet, .doc-sheet, #print-portal, [data-export-root], [data-document], svg text, [role=textbox], .cm-editor, .monaco-editor, [data-language], textarea, iframe, canvas";

/**
 * Loads the site in a stand-in language in which every translated text reads ⟦like this⟧.
 * Whatever is left in plain English has no translation yet.
 */
export async function standIn(page: Page): Promise<void> {
  const words = Object.fromEntries(dictionary().map((key) => [key, `⟦${key}⟧`]));
  await page.route("**/locales/fr.json*", (route) => route.fulfill({ json: words }));
  await page.addInitScript(() => localStorage.setItem("loadout.language", "fr"));
}

/** Texts on screen that `standIn` did not translate. */
export async function untranslated(page: Page): Promise<string[]> {
  return page.evaluate((skip) => {
    const left = new Set<string>();
    const consider = (value: string | null) => {
      const text = (value ?? "").replace(/\s+/g, " ").trim();
      // Names of file formats, such as "PNG, JPG", read the same everywhere.
      if (!text.includes("⟦") && /\p{L}{2,}/u.test(text) && !/^[A-Z0-9\s.,/+&×-]+$/.test(text)) left.add(text);
    };
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT, {
      acceptNode: (node) => (node instanceof Element && node.matches(skip) ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT),
    });
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      if (node instanceof Element) {
        for (const name of ["aria-label", "title", "placeholder", "alt", "aria-description", "aria-valuetext"]) consider(node.getAttribute(name));
      } else consider(node.nodeValue);
    }
    return [...left];
  }, untouched);
}
