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

/** Waits until fonts are in and the page has stopped moving things around. */
export async function settle(page: Page, extra = 250): Promise<void> {
  await page.waitForLoadState("load");
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(extra);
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
