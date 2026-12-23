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

/** Waits until the words on the page have stopped changing and their typeface is there, for instance after another language was chosen. */
export async function calm(page: Page): Promise<void> {
  await page.evaluate(
    () =>
      new Promise<void>((done) => {
        const end = () => {
          watcher.disconnect();
          done();
        };
        let timer = setTimeout(end, 120);
        const watcher = new MutationObserver(() => {
          clearTimeout(timer);
          timer = setTimeout(end, 120);
        });
        watcher.observe(document.body, { subtree: true, childList: true, characterData: true });
        setTimeout(end, 1000);
      }).then(async () => {
        // The letters of another script are only fetched when the first of them is drawn.
        document.body.getBoundingClientRect();
        await document.fonts.ready;
      }),
  );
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
 * Words on buttons, links, tabs, labels and headlines that are torn in two, because a longer language needs more room
 * than English. The browser of these tests has not learned to hyphenate, and neither have most phones. A headline
 * outside English becomes smaller until its longest word fits: see kit/whole.ts. Japanese and Chinese may break between signs.
 * On pages wider than a phone headlines are only looked at where they are large.
 * What the page itself does not translate, such as the name of a file, may break anywhere. But many apps translate such
 * a place on their own: there a word counts unless it stands on the English page as well. Those words come in `names`.
 */
export async function torn(page: Page, names?: Iterable<string>): Promise<string[]> {
  return page.evaluate((known) => {
    const found = new Set<string>();
    const wide = window.innerWidth > 520;
    const heads = "h1, h2, h3, h4";
    const presses = "button, label, [role=button], [role=tab], [role=menuitem], [role=option], [role=radio], [role=switch]";
    const controls = wide ? `${heads}, ${presses}` : `${heads}, ${presses}, a, summary, legend, th, dt`;
    const walk = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    for (let text = walk.nextNode() as Text | null; text; text = walk.nextNode() as Text | null) {
      const holder = text.parentElement;
      const control = holder?.closest<HTMLElement>(controls);
      if (!holder || !control || !text.data.trim() || holder.closest("code, pre, kbd, svg, script, style, textarea, .ld-lang")) continue;
      if (!holder.checkVisibility({ opacityProperty: true, visibilityProperty: true } as CheckVisibilityOptions)) continue;
      if (wide && control.matches(heads) && Number.parseFloat(getComputedStyle(control).fontSize) < 32) continue;
      // Words for screen readers only stand in a box of one pixel.
      const box = holder.getBoundingClientRect();
      if (getComputedStyle(holder).display !== "inline" && (box.width <= 2 || box.height <= 2)) continue;
      const own = holder.closest("[data-user-content], [translate=no]:not(html)");
      for (const word of text.data.matchAll(/[\p{L}\p{M}\p{N}]{2,}[.,:;!?…»”’)\]؟،؛۔।]*/gu)) {
        // Names of files and the like may break anywhere, a number may not.
        if (/[\u3040-\u30ff\u4e00-\u9fff\uac00-\ud7af]/.test(word[0]) || (own && (known?.includes(word[0]) ?? true) && !/^[\p{N}\p{P}]+$/u.test(word[0]))) continue;
        const range = document.createRange();
        // A piece behind a soft hyphen begins where the hyphen stands: at the end of the line before.
        range.setStart(text, word.index + (text.data[word.index - 1] === "\u00ad" ? 1 : 0));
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
  }, names && [...names]);
}

/** The words of an English page that it does not translate: names, and what an app translates on its own. */
export async function ownWords(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const words = new Set<string>();
    for (const place of document.querySelectorAll("[data-user-content], [translate=no]:not(html)")) {
      for (const [word] of (place.textContent ?? "").matchAll(/[\p{L}\p{M}\p{N}]{2,}[.,:;!?…»”’)\]؟،؛۔।]*/gu)) words.add(word);
    }
    return [...words];
  });
}

/**
 * Text that is cut in the middle: by the edge of the window, or by a box that hides what sticks out of it.
 * What is meant to be cut is cut in English, too: whoever asks compares the marks.
 */
export async function cut(page: Page): Promise<{ mark: string; what: string }[]> {
  return page.evaluate(() => {
    type Clip = { left: number; right: number; top: number; bottom: number; across: boolean; dots: boolean };
    const found: { mark: string; what: string }[] = [];
    const room = document.documentElement.clientWidth;
    const open: Clip = { left: Number.NEGATIVE_INFINITY, right: Number.POSITIVE_INFINITY, top: Number.NEGATIVE_INFINITY, bottom: Number.POSITIVE_INFINITY, across: true, dots: false };
    const moves = (value: string) => value === "auto" || value === "scroll";
    const clips = new Map<Element, Clip>();
    /** What every box from the page down to this one leaves to be seen. One that scrolls hides nothing for good. */
    const clipOf = (box: Element): Clip => {
      const known = clips.get(box);
      if (known) return known;
      let clip = open;
      if (box !== document.body && box.parentElement) {
        const css = getComputedStyle(box);
        clip = css.position === "fixed" ? open : clipOf(box.parentElement);
        const dots = clip.dots || css.textOverflow === "ellipsis" || css.webkitLineClamp !== "none";
        const [x, y] = css.display === "inline" ? ["visible", "visible"] : [css.overflowX, css.overflowY];
        if (dots !== clip.dots || x !== "visible" || y !== "visible") {
          const edge = box.getBoundingClientRect();
          clip = { ...clip, dots };
          if (moves(x)) Object.assign(clip, { left: open.left, right: open.right, across: false });
          else if (x !== "visible") Object.assign(clip, { left: Math.max(clip.left, edge.left), right: Math.min(clip.right, edge.right) });
          if (moves(y)) Object.assign(clip, { top: open.top, bottom: open.bottom });
          else if (y !== "visible") Object.assign(clip, { top: Math.max(clip.top, edge.top), bottom: Math.min(clip.bottom, edge.bottom) });
        }
      }
      clips.set(box, clip);
      return clip;
    };
    /** A copy for the eye, such as the mirror image of a headline: the same words stand beside it, and screen readers skip it. */
    const copied = (holder: Element): boolean => {
      const copy = holder.closest("[aria-hidden=true]");
      const said = (from: Element) => (from.textContent ?? "").replace(/\s+/g, " ").trim();
      if (!copy?.parentElement) return false;
      return [...copy.parentElement.querySelectorAll("*")].some((one) => {
        if (copy.contains(one) || one.closest("[aria-hidden=true]") || said(one) !== said(copy)) return false;
        const box = one.getBoundingClientRect();
        return box.width > 4 && box.height > 4;
      });
    };
    const walk = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    for (let text = walk.nextNode() as Text | null; text; text = walk.nextNode() as Text | null) {
      const holder = text.parentElement;
      // A drawing that is hidden from screen readers is decoration, such as a sheet of paper that lies half outside.
      if (!holder || !text.data.trim() || holder.closest("script, style, noscript, textarea, select, canvas, .ld-lang, svg[aria-hidden=true]")) continue;
      const clip = clipOf(holder);
      if (clip.dots) continue;
      const left = clip.across ? Math.max(clip.left, 0) : clip.left;
      const right = clip.across ? Math.min(clip.right, room) : clip.right;
      const range = document.createRange();
      range.selectNodeContents(text);
      for (const line of range.getClientRects()) {
        // Only what is partly there. What is out of sight altogether waits there on purpose.
        if (line.width <= 3 || line.height <= 3 || Math.min(line.right, right) - Math.max(line.left, left) <= 3 || Math.min(line.bottom, clip.bottom) - Math.max(line.top, clip.top) <= 3) continue;
        const beside = Math.max(line.right - right, left - line.left);
        // The box of a line is higher than its letters.
        const below = Math.max(line.bottom - clip.bottom, clip.top - line.top) - line.height * 0.24;
        if (beside <= 3 && below <= 3) continue;
        if (!holder.checkVisibility({ opacityProperty: true, visibilityProperty: true } as CheckVisibilityOptions) || copied(holder)) break;
        const names: string[] = [];
        for (let up: Element | null = holder; up && up !== document.body && names.length < 4; up = up.parentElement) {
          names.push(up.tagName.toLowerCase() + (typeof up.className === "string" && up.className.trim() ? `.${up.className.trim().split(/\s+/)[0]}` : ""));
        }
        found.push({ mark: names.join(" < "), what: `“${text.data.trim().slice(0, 40)}” is cut, ${beside > 3 ? `${Math.round(beside)} px of its width` : `${Math.round(below)} px of its height`} (${names[0]})` });
        break;
      }
    }
    return found;
  });
}

/**
 * Lines of a large headline that run into each other: the tail of a g and the dots of an ü in the line below it.
 * English has few letters that reach so far, so a tight headline looks right there.
 */
export async function clashes(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const pen = document.createElement("canvas").getContext("2d");
    const found: string[] = [];
    if (!pen) return found;
    const signs = new Intl.Segmenter(document.documentElement.lang, { granularity: "grapheme" });
    for (const head of document.querySelectorAll<HTMLElement>("h1, h2, h3")) {
      if (Number.parseFloat(getComputedStyle(head).fontSize) < 24 || head.closest("[data-user-content], [translate=no]:not(html), svg")) continue;
      if (!head.checkVisibility({ opacityProperty: true, visibilityProperty: true } as CheckVisibilityOptions)) continue;
      // One that leans or is enlarged cannot be measured this way.
      const frame = head.getBoundingClientRect();
      if (Math.abs(frame.width / head.offsetWidth - 1) > 0.02 || Math.abs(frame.height / head.offsetHeight - 1) > 0.02) continue;
      const all: { sign: string; left: number; right: number; line: number; up: number; down: number; size: number }[] = [];
      const walk = document.createTreeWalker(head, NodeFilter.SHOW_TEXT);
      for (let text = walk.nextNode() as Text | null; text; text = walk.nextNode() as Text | null) {
        const holder = text.parentElement ?? head;
        // Such as a copy that only keeps the place.
        if (!holder.checkVisibility({ opacityProperty: true, visibilityProperty: true } as CheckVisibilityOptions)) continue;
        const look = getComputedStyle(holder);
        const size = Number.parseFloat(look.fontSize);
        pen.font = `${look.fontStyle} ${look.fontWeight} ${look.fontSize} ${look.fontFamily}`;
        for (const { segment, index } of signs.segment(text.data)) {
          if (!segment.trim()) continue;
          const range = document.createRange();
          range.setStart(text, index);
          range.setEnd(text, index + segment.length);
          const box = range.getBoundingClientRect();
          if (!box.width) continue;
          const drawn = pen.measureText(look.textTransform === "uppercase" ? segment.toLocaleUpperCase(document.documentElement.lang) : segment);
          const line = box.top + (box.height - drawn.fontBoundingBoxAscent - drawn.fontBoundingBoxDescent) / 2 + drawn.fontBoundingBoxAscent;
          all.push({ sign: segment, left: box.left, right: box.right, line, up: drawn.actualBoundingBoxAscent, down: drawn.actualBoundingBoxDescent, size });
        }
      }
      let worst = { by: 0, pair: "" };
      for (const over of all) {
        if (over.down < 0.03 * over.size) continue;
        for (const under of all) {
          const step = under.line - over.line;
          if (step < 0.4 * over.size || step > 1.7 * over.size || Math.min(over.right, under.right) - Math.max(over.left, under.left) < 0.08 * over.size) continue;
          const by = (over.down + under.up - step) / over.size;
          if (by > worst.by) worst = { by, pair: `${over.sign} and ${under.sign}` };
        }
      }
      // What lies over each other by more than that is meant to.
      if (worst.by > 0.01 && worst.by < 0.35) found.push(`the lines of “${(head.innerText || "").replace(/\s+/g, " ").trim().slice(0, 40)}” touch (${worst.pair}, ${Math.round(worst.by * 100)} % of the size)`);
    }
    return found;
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
