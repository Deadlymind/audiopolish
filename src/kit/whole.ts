"use client";
// Words in one piece. In other languages a headline can have a word that is longer than its line: "Confidentiality"
// has 15 letters, in Russian it has 18. Browsers then break it anywhere, most of them without a hyphen, or put its
// question mark on a line of its own. Here such a headline gets the few pixels it lacks where the page has them, and
// otherwise it becomes smaller, just so that its longest word fits.
// Its lines keep apart, too, in every language: the tail of a g must not stand on the dots of an ü in the line below.
import { usePathname } from "next/navigation";
import { useEffect } from "react";
import { useLocale } from "../use-locale";

/** On wider pages only large headlines count: in a small one a hyphen does no harm, and headings side by side keep one size. */
const phone = 520;
const large = 32;
/** Smaller than this part of its size a headline does not become, a very large one not smaller than 20 px. Then a long word has to break after all. */
const least = 0.55;
const floor = 20;
/** Lines of letters this large may stand so close that they touch, and this much air they keep then, as a part of their size. */
const tight = 22;
const air = 0.03;
/** What lies over each other by more than this is not two lines, but parts that lie there on purpose. */
const stacked = 0.35;
const all = "h1, h2, h3, h4";
const theirs = "[data-user-content], [contenteditable], [data-export], [data-preview], [translate=no]:not(html), svg";

/** How large a headline may be: its size now, the room for it, the width of what is in it, and its size at first. */
export function sizeFor(size: number, room: number, width: number, first = size): number {
  if (!(room > 0) || width <= room + 0.5) return size;
  return Math.max(Math.floor((size * room * 10) / width) / 10, Math.round(Math.min(first * least, floor) * 10) / 10);
}

/** Whether a word, with the sign that closes it, stands on two lines. Chinese, Japanese and Korean may break between any two signs. */
function torn(head: HTMLElement): boolean {
  const texts = document.createTreeWalker(head, NodeFilter.SHOW_TEXT);
  const range = document.createRange();
  for (let text = texts.nextNode(); text; text = texts.nextNode()) {
    for (const word of (text.textContent ?? "").matchAll(/[\p{L}\p{M}]{4,}[.,:;!?…»”’)\]؟،؛۔।]*/gu)) {
      if (/[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}]/u.test(word[0])) continue;
      range.setStart(text, word.index);
      range.setEnd(text, word.index + word[0].length);
      const lines = range.getClientRects();
      if (lines.length > 1 && lines[lines.length - 1].top - lines[0].top > lines[0].height * 0.4) return true;
    }
  }
  return false;
}

/** A letter of a headline: where it stands, its line, and how far it reaches above and below that. */
export type Sign = { left: number; right: number; line: number; up: number; down: number; size: number };

/** How far the letters of one line reach into those of the next, as a part of their size. Below zero there is air between them. */
export function overlap(signs: readonly Sign[]): number {
  let most = -1;
  for (const over of signs) {
    if (over.down < 0.03 * over.size) continue;
    for (const under of signs) {
      const step = under.line - over.line;
      if (step < 0.4 * over.size || step > 1.7 * over.size) continue;
      if (Math.min(over.right, under.right) - Math.max(over.left, under.left) < 0.08 * over.size) continue;
      most = Math.max(most, (over.down + under.up - step) / over.size);
    }
  }
  return most;
}

/** By how much a movement enlarges or shrinks a headline at this moment. Nothing for one that leans. */
function scaleOf(head: HTMLElement): number | undefined {
  const { width, height } = head.getBoundingClientRect();
  const across = width / head.offsetWidth;
  return Math.abs(across - height / head.offsetHeight) < 0.02 ? across : undefined;
}

function signsOf(head: HTMLElement, pen: CanvasRenderingContext2D, language: string, scale: number): Sign[] {
  const signs: Sign[] = [];
  const range = document.createRange();
  const parts = typeof Intl.Segmenter === "function" ? new Intl.Segmenter(language, { granularity: "grapheme" }) : null;
  const texts = document.createTreeWalker(head, NodeFilter.SHOW_TEXT);
  for (let text = texts.nextNode(); text; text = texts.nextNode()) {
    const holder = text.parentElement ?? head;
    // Such as a copy that only keeps the place.
    if (!holder.checkVisibility?.({ opacityProperty: true, visibilityProperty: true })) continue;
    const said = text.textContent ?? "";
    const look = getComputedStyle(holder);
    pen.font = `${look.fontStyle} ${look.fontWeight} ${look.fontSize} ${look.fontFamily}`;
    let at = 0;
    for (const sign of parts ? Array.from(parts.segment(said), ({ segment }) => segment) : said) {
      range.setStart(text, at);
      at += sign.length;
      range.setEnd(text, at);
      const box = sign.trim() ? range.getBoundingClientRect() : null;
      if (!box?.width) continue;
      const drawn = pen.measureText(look.textTransform === "uppercase" ? sign.toLocaleUpperCase(language) : sign);
      const line = (box.top + box.height / 2) / scale + (drawn.fontBoundingBoxAscent - drawn.fontBoundingBoxDescent) / 2;
      signs.push({ left: box.left / scale, right: box.right / scale, line, up: drawn.actualBoundingBoxAscent, down: drawn.actualBoundingBoxDescent, size: Number.parseFloat(look.fontSize) });
    }
  }
  return signs;
}

/** Moves the lines of these headlines apart where they touch. */
function part(heads: readonly HTMLElement[], language: string): void {
  const pen = document.createElement("canvas").getContext("2d");
  if (!pen) return;
  const found = heads.flatMap((head) => {
    const look = getComputedStyle(head);
    const size = Number.parseFloat(look.fontSize);
    const line = Number.parseFloat(look.lineHeight);
    const scale = size < tight || !(head.clientHeight > line * 1.5) ? undefined : scaleOf(head);
    if (!scale) return [];
    const by = overlap(signsOf(head, pen, language, scale));
    return by > -0.01 && by < stacked ? [{ head, line: line / size + by + air }] : [];
  });
  for (const { head, line } of found) {
    head.style.setProperty("--whole-line", line.toFixed(3));
    head.dataset.wholeLine = "";
  }
}

/** Measures the headlines of the page and returns them. */
function fit(language: string): readonly HTMLElement[] {
  const page = document.documentElement;
  // A size that glides to its new value would be measured on the way there.
  page.dataset.wholeStill = "";
  const heads = measure(page, language);
  void page.offsetWidth;
  delete page.dataset.wholeStill;
  return heads;
}

function measure(page: HTMLElement, language: string): readonly HTMLElement[] {
  for (const head of document.querySelectorAll<HTMLElement>("[data-whole-size], [data-whole-room], [data-whole-line]")) {
    for (const name of ["size", "room", "line"]) {
      head.style.removeProperty(`--whole-${name}`);
      head.removeAttribute(`data-whole-${name}`);
    }
  }
  // What already sticks out, such as a name in one line that ends in dots, is meant to.
  const shown = [...document.querySelectorAll<HTMLElement>(all)].filter((head) => head.clientWidth > 2 && head.scrollWidth <= head.clientWidth + 1 && !head.closest(theirs));
  if (language !== "en") shrink(page, shown);
  part(shown, language);
  return shown;
}

/** Makes headlines smaller whose longest word does not fit. */
function shrink(page: HTMLElement, shown: readonly HTMLElement[]): void {
  const wide = window.innerWidth > phone;
  const heads = shown.filter((head) => !wide || Number.parseFloat(getComputedStyle(head).fontSize) >= large);
  const first = new Map(heads.map((head) => [head, Number.parseFloat(getComputedStyle(head).fontSize)]));
  // More than one look: a headline's own width can depend on its size, browsers tell widths in whole pixels, and
  // letters do not shrink evenly. What is still torn becomes a little smaller again.
  for (let look = 0, open = heads; look < 7 && open.length; look++) {
    const rooms = open.map((head) => head.clientWidth);
    const broken = open.map(torn);
    // While this mark is there, words do not break, and stick out where they are too long: see kit.css.
    page.dataset.whole = "";
    const found = open.map((head) => {
      const { fontSize, maxWidth } = getComputedStyle(head);
      return { head, size: Number.parseFloat(fontSize), width: Math.max(head.scrollWidth, head.clientWidth), measured: maxWidth !== "none" && maxWidth !== "100%" };
    });
    delete page.dataset.whole;
    open = found.flatMap(({ head, size, width, measured }, i) => {
      const wanted = broken[i] ? Math.max(width, rooms[i] * 1.012) : width;
      const next = sizeFor(size, rooms[i], wanted, first.get(head) ?? size);
      if (next >= size) return [];
      // "Never wider than 12 letters" shrinks together with the letters, so the word would never fit. Such a headline
      // first becomes as wide as its longest word, as far as its place allows.
      if (measured && head.dataset.wholeRoom === undefined) {
        head.style.setProperty("--whole-room", `min(100%, ${Math.ceil(wanted) + 1}px)`);
        head.dataset.wholeRoom = "";
      } else {
        head.style.setProperty("--whole-size", `${next}px`);
        head.dataset.wholeSize = "";
      }
      return [head];
    });
  }
}

/** Mounted once, by <Kit>. */
export function useWholeWords(): void {
  const language = useLocale();
  const at = usePathname();
  // biome-ignore lint/correctness/useExhaustiveDependencies: another language or page has other headlines
  useEffect(() => {
    let frame = 0;
    let width = window.innerWidth;
    let gone = false;
    // Many pages change their columns a moment after the window has changed, and the headline has another width then.
    // It is measured again on the way, so that nobody sees it torn, and once more when all has come to rest. But not for
    // ever: a page that answers every new size with another one would never end.
    let [again, ends] = [8, 4];
    let rest: ReturnType<typeof setTimeout> | undefined;
    const widths = new WeakMap<Element, number>();
    let watch: ResizeObserver | null = null;
    try {
      watch = new ResizeObserver((entries) => {
        if (!entries.some(({ target }) => Math.abs((widths.get(target) ?? target.clientWidth) - target.clientWidth) > 1)) return;
        if (again-- > 0) soon();
        clearTimeout(rest);
        rest = setTimeout(() => {
          if (ends-- > 0) soon();
        }, 90);
      });
    } catch {
      // This runs on every page, and no headline is worth a page. The window's own changes have to do then.
    }
    const now = () => {
      for (const head of fit(language)) {
        widths.set(head, head.clientWidth);
        watch?.observe(head);
      }
    };
    const soon = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(now);
    };
    const turned = () => {
      if (window.innerWidth === width) return;
      width = window.innerWidth;
      [again, ends] = [8, 4];
      soon();
    };
    // Now, before the words are drawn for the first time, and again with the right letters. The English words are in
    // the page from the start.
    if (language !== "en") {
      now();
      soon();
    }
    void document.fonts?.ready.then(() => gone || soon());
    window.addEventListener("resize", turned);
    return () => {
      gone = true;
      cancelAnimationFrame(frame);
      clearTimeout(rest);
      watch?.disconnect();
      window.removeEventListener("resize", turned);
    };
  }, [language, at]);
}
