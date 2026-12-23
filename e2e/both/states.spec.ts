// Both designs, looked at as visitors in other languages see them. On every page, and on the home page and the tool
// after every single press of a button: words stay whole and inside their buttons, nothing hangs out of its row or lies
// over its neighbour, no page grows wider than the screen, and every button can be reached. What English does the same
// way does not count, because this is about the longer words. Runs on side branches: see .github/workflows/words.yml.
// The last look is one with real scroll bars, as on Windows: no page can be pushed sideways.
//
// An app may name things that are right as they are in e2e/states-allowed.txt: one regular expression per line.
import { appendFileSync, existsSync, mkdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { type Browser, type BrowserContext, type ElementHandle, expect, type Page, test } from "@playwright/test";
import { pages, tool } from "./pages";
import { type Design, home } from "./steps";

const tongues = ["de", "nl", "ru", "pt", "fr"];
const widths = [320, 360, 768, 900, 1024, 1280];
/** Here a button counts as hidden when something lies on it, in English, too. The home page and the tool are tried at more widths. */
const reach = { tongues: ["en", "de", "ru", "ar"], widths: [320, 360, 540, 640, 700, 820, 870, 900, 960, 1024, 1100, 1280], few: [320, 360, 768, 1024, 1280] };
/** With scroll bars: windows of a desktop, from the narrowest one. Pages beside the home page and the tool are tried at a few. */
const bars = { tongues: ["en", "de", "ru", "ar"], widths: [500, 560, 640, 700, 768, 820, 861, 900, 960, 1000, 1024, 1100, 1180, 1240, 1280, 1366, 1440, 1536, 1920], few: [500, 768, 1024, 1366] };
const shares = 4;
const patience = 9 * 60_000;
const most = 45;

const folder = path.resolve("../.report");
const rulesFile = path.resolve("../states-allowed.txt");
const allowed = (existsSync(rulesFile) ? readFileSync(rulesFile, "utf8") : "").split(/\r?\n/).filter((line) => line.trim() && !line.startsWith("#")).map((line) => new RegExp(line.trim(), "u"));

const note = (line: string) => {
  mkdirSync(folder, { recursive: true });
  appendFileSync(path.join(folder, "states.txt"), `${line}\n`);
};

type Seen = { wide: number; what: string; torn: string[]; over: string[]; near: string[] };

/** Runs in the page. */
function measure(): Seen {
  const width = document.documentElement.clientWidth;
  // Behind an open dialog the page stands still, and nobody can push it aside.
  const isHeld = !![...document.querySelectorAll("[role=dialog], [role=alertdialog], dialog[open]")].find((e) => e.checkVisibility()) && [document.documentElement, document.body].some((e) => /hidden|clip/.test(getComputedStyle(e).overflowX));
  const wide = isHeld ? 0 : document.documentElement.scrollWidth - width;
  let what = "";
  if (wide > 0) {
    const past = [...document.querySelectorAll("body *")].filter((e) => e.getBoundingClientRect().width && e.getBoundingClientRect().right > width + 0.6 && getComputedStyle(e).position !== "fixed");
    const first = past.find((e) => !past.includes(e.parentElement as Element));
    if (first) what = `${first.tagName.toLowerCase()}.${String(first.getAttribute("class") ?? "").split(" ").slice(0, 3).join(".")} “${(first.textContent ?? "").trim().slice(0, 30)}”`;
  }
  const torn: string[] = [];
  const over: string[] = [];
  const parts = "button, [role=tab], [role=menuitem], [role=menuitemradio], [role=menuitemcheckbox], [role=option], summary, label, legend, th, dt, h1, h2, h3, h4, nav a, a[class*=btn], a[class*=button], a[data-slot=button]";
  for (const e of document.querySelectorAll(parts)) {
    if (!e.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true }) || e.closest("[data-user-content], [translate=no], .sr-only, .ld-lang")) continue;
    const box = e.getBoundingClientRect();
    const isButton = e.matches("button, [role=tab], a");
    const texts = document.createTreeWalker(e, NodeFilter.SHOW_TEXT);
    for (let text = texts.nextNode() as Text | null; text; text = texts.nextNode() as Text | null) {
      const holder = text.parentElement as Element;
      if (!text.data.trim() || holder.closest("p, [data-user-content], [translate=no]") || holder.getBoundingClientRect().width < 3) continue;
      let isCut = false;
      for (let c: Element | null = holder; isButton && c && c !== e.parentElement; c = c.parentElement) {
        const style = getComputedStyle(c);
        if (style.overflowX !== "visible" || style.visibility === "hidden" || style.opacity === "0") isCut = true;
      }
      for (const word of text.data.matchAll(/[\p{L}\p{M}]{3,}|\p{N}{2,}/gu)) {
        const range = document.createRange();
        range.setStart(text, word.index);
        range.setEnd(text, word.index + word[0].length);
        const rows = [...range.getClientRects()].filter((r) => r.width > 0);
        // After a soft hyphen the row before still shows the hyphen.
        if (text.data[word.index - 1] === "\u00ad" && rows.length > 1 && rows[0].width < rows[0].height * 0.6) rows.shift();
        // Pages drawn as a small picture are no texts to read.
        if (!rows.length || rows[0].height < 6) continue;
        const [r] = rows;
        if (rows.length > 1 && rows[rows.length - 1].top - r.top > r.height * 0.4) torn.push(word[0]);
        else if (isButton && !isCut && box.width > 12 && (r.right > box.right + 1 || r.left < box.left - 1 || r.bottom > box.bottom + 3 || r.top < box.top - 3)) over.push(word[0]);
      }
    }
  }
  // Running text may part a word of ten letters at a syllable, but only visitors' browsers know where. A shorter word is torn
  // when its column is narrower than the word, and so is any word where the page does not allow syllables.
  const running = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  for (let text = running.nextNode() as Text | null; text; text = running.nextNode() as Text | null) {
    const holder = text.parentElement as Element;
    if (!text.data.trim() || holder.closest("script, style, noscript, svg, code, pre, kbd, textarea, [contenteditable], [data-user-content], [translate=no], .sr-only, .ld-lang")) continue;
    if ((holder.closest(parts) && !holder.closest("p")) || holder.getBoundingClientRect().width < 3 || !holder.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true })) continue;
    const canPart = getComputedStyle(holder).hyphens === "auto";
    for (const token of text.data.matchAll(/\S+/gu)) {
      const word = token[0].replace(/^[^\p{L}]+|[^\p{L}]+$/gu, "");
      if (!/^[\p{L}\p{M}]{3,40}$/u.test(word) || (canPart && word.length > 9)) continue;
      const range = document.createRange();
      // Only the letters: a line may well end after the hyphen of "UTF-8".
      const from = token.index + token[0].indexOf(word);
      range.setStart(text, from);
      range.setEnd(text, from + word.length);
      const rows = [...range.getClientRects()].filter((r) => r.width > 0);
      if (rows.length > 1 && rows[0].height >= 6 && rows[rows.length - 1].top - rows[0].top > rows[0].height * 0.4) torn.push(word);
    }
  }
  // A comma or a full stop at the start of a line belongs to the line before it.
  const all = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  for (let text = all.nextNode() as Text | null; text; text = all.nextNode() as Text | null) {
    const sign = /^\s*([,.;:!?…%)\]»”、。，！？：；）」』،؛؟।])/u.exec(text.data);
    const before = text.previousSibling;
    if (!sign || !(before instanceof Element) || !before.checkVisibility() || !getComputedStyle(before).display.startsWith("inline")) continue;
    const range = document.createRange();
    range.setStart(text, sign[0].length - 1);
    range.setEnd(text, sign[0].length);
    const r = range.getBoundingClientRect();
    if (r.width > 0 && r.height > 6 && r.top > before.getBoundingClientRect().bottom - 2) torn.push(`a line begins with “${sign[1]}” after “${(before.textContent ?? "").trim().slice(-18)}”`);
  }
  const near: string[] = [];
  const rows = new Map<Element, Element[]>();
  const name = (e: Element) => ((e.textContent ?? "").trim() || e.getAttribute("aria-label") || e.tagName).slice(0, 18);
  for (const e of document.querySelectorAll("button, [role=tab], [role=radio], a[class*=btn], a[class*=button], a[data-slot=button]")) {
    const row = e.parentElement;
    const style = getComputedStyle(e);
    if (!row || !e.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true }) || e.closest(".sr-only") || /absolute|fixed/.test(style.position) || style.display === "inline" || style.visibility === "hidden") continue;
    const a = e.getBoundingClientRect();
    const before = rows.get(row) ?? [];
    for (const one of before) {
      const b = one.getBoundingClientRect();
      const x = Math.min(a.right, b.right) - Math.max(a.left, b.left);
      const y = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
      if (x > 2 && y > 2) near.push(`“${name(one)}” lies over “${name(e)}” by ${Math.round(Math.min(x, y))} px`);
    }
    rows.set(row, [...before, e]);
    const around = getComputedStyle(row);
    if (around.overflowX !== "visible" || around.display === "contents") continue;
    const b = row.getBoundingClientRect();
    if (a.right > b.right + 2 || a.left < b.left - 2) near.push(`“${name(e)}” hangs out by ${Math.round(Math.max(a.right - b.right, b.left - a.left))} px`);
  }
  return { wide, what, torn: [...new Set(torn)], over: [...new Set(over)], near: near.slice(0, 60) };
}

/** Runs in the page: buttons, links and fields on which something else lies, wherever they are scrolled to. */
function covered(): string[] {
  const out: string[] = [];
  const say = (e: Element) => (e.getAttribute("aria-label") || (e as HTMLElement).innerText || e.getAttribute("title") || "").replaceAll("\u00ad", "").trim().replace(/\s+/g, " ").slice(0, 26);
  const modal = [...document.querySelectorAll('[aria-modal="true"], dialog:modal')].filter((e) => e.checkVisibility()).at(-1);
  const isShown = (e: Element) => {
    // What lies in a closed <details> has a size all the same, but nobody sees it.
    if (!e.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true })) return false;
    // What stands behind an open dialog is out of reach on purpose.
    if (e.closest('[aria-hidden="true"]') || (modal && !modal.contains(e))) return false;
    for (let c: Element | null = e; c; c = c.parentElement) if (getComputedStyle(c).pointerEvents === "none" || (c as HTMLElement).inert) return false;
    const { width, height } = e.getBoundingClientRect();
    return width > 6 && height > 6;
  };
  const isOwn = (e: Element, hit: Element | null) => {
    if (!hit || e.contains(hit) || hit.contains(e)) return true;
    const label = hit.closest("label");
    return !!label && (label.contains(e) || label.control === e);
  };
  /** Nothing when it can be pressed, a question mark when it is not on the screen, else what lies on it. */
  const test = (e: Element): string => {
    // A link may stand in pieces: over two lines, or among Arabic words. Then its widest piece counts, not the box around all.
    const pieces = [...e.getClientRects()].sort((one, other) => other.width - one.width);
    const r = pieces.length > 1 && pieces[0].width > 6 ? pieces[0] : e.getBoundingClientRect();
    const [x, y] = [r.left + r.width / 2, r.top + r.height / 2];
    if (x < -2 || x > innerWidth + 2) return "stands outside the page";
    if (y < 0 || y > innerHeight) return "?";
    const hits = [0.5, 0.15, 0.85].map((part) => document.elementFromPoint(r.left + r.width * part, y));
    const wrong = hits.filter((hit) => !isOwn(e, hit)) as Element[];
    if (wrong.length < 2 && isOwn(e, hits[0])) return "";
    // Messages that go away by themselves may lie on something for a moment.
    if (wrong[0].closest("[role=status], [role=alert], [role=log], [aria-live], .k-toasts, [data-sonner-toaster]")) return "";
    const top = wrong[0].closest("button, a, label, [role=tab], input, select") ?? wrong[0];
    return `lies under ${say(top) || `${top.tagName.toLowerCase()}.${String(top.getAttribute("class") ?? "").slice(0, 24)}`}`;
  };
  const start = scrollY;
  for (const e of document.querySelectorAll("button, a[href], input:not([type=hidden]):not([type=file]), select, textarea, summary, [role=tab]")) {
    const style = getComputedStyle(e);
    if ((e as HTMLButtonElement).disabled || style.clipPath !== "none" || style.clip !== "auto" || !isShown(e)) continue;
    let fault = test(e);
    for (const block of ["center", "end", "start"] as const) {
      if (!fault) break;
      e.scrollIntoView({ block, inline: "nearest", behavior: "instant" });
      fault = test(e);
    }
    for (let part = 0.1; fault && part < 0.95; part += 0.08) {
      scrollBy({ top: e.getBoundingClientRect().top - innerHeight * part, behavior: "instant" });
      fault = test(e);
    }
    if (!fault || fault === "?") continue;
    // Something that is scrolled away inside of its own box is not covered.
    const r = e.getBoundingClientRect();
    const [x, y] = [r.left + r.width / 2, r.top + r.height / 2];
    let isAway = false;
    for (let c = e.parentElement; c; c = c.parentElement) {
      const { overflowX, overflowY } = getComputedStyle(c);
      const b = c.getBoundingClientRect();
      if ((overflowX !== "visible" || overflowY !== "visible") && (x > b.right || x < b.left || y > b.bottom || y < b.top)) isAway = true;
    }
    if (!isAway) out.push(`“${say(e)}” ${fault}`);
  }
  scrollTo({ top: start, behavior: "instant" });
  return [...new Set(out)];
}

type Pressable = { index: number; name: string; count: number };
const pressable = "button, [role=tab], [role=radio], summary";

/** Runs in the page: everything that can be pressed, in the order of the page. Of a row of the same buttons only two. */
function buttons(selector: string): Pressable[] {
  const seen: Record<string, number> = {};
  const all = [...document.querySelectorAll(selector)].filter((e) => e.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true }) && !(e as HTMLButtonElement).disabled && !e.closest(".ld-lang, [popover]"));
  return all.flatMap((e, index) => {
    const kind = `${e.tagName}${e.getAttribute("class") ?? ""}${e.parentElement?.getAttribute("class") ?? ""}`;
    seen[kind] = (seen[kind] ?? 0) + 1;
    const name = (e.getAttribute("aria-label") || e.textContent || "").trim().replace(/\s+/g, " ").slice(0, 40);
    return seen[kind] > 2 || /theme|\bdark\b|\blight mode/i.test(name) ? [] : [{ index, name, count: all.length }];
  });
}

/** A real press, because many menus open when the finger goes down. False: the page has other buttons this time. */
async function press(page: Page, { index, count }: Pressable): Promise<boolean> {
  // Some buttons come late, or can only be pressed when the work before them is done.
  await page
    .waitForFunction(
      ([selector, wanted]) => [...document.querySelectorAll(selector)].filter((e) => e.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true }) && !(e as HTMLButtonElement).disabled && !e.closest(".ld-lang, [popover]")).length === wanted,
      [pressable, count] as const,
      { timeout: 5000 },
    )
    .catch(() => undefined);
  const found = await page.evaluateHandle(
    ([selector, at, wanted]) => {
      const all = [...document.querySelectorAll(selector)].filter((e) => e.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true }) && !(e as HTMLButtonElement).disabled && !e.closest(".ld-lang, [popover]"));
      return all.length === wanted ? all[at] : null;
    },
    [pressable, index, count] as const,
  );
  const button = found.asElement() as ElementHandle<HTMLElement> | null;
  if (!button) return false;
  await button.click({ timeout: 1500, noWaitAfter: true }).catch(() => button.evaluate((e) => e.click()));
  await page.waitForTimeout(700);
  return true;
}
/** Runs in the page: how many menus, lists and dialogs are open. */
const opened = () => [...document.querySelectorAll("[role=menu], [role=listbox], [role=dialog], [role=alertdialog], dialog[open], :popover-open")].filter((e) => e.checkVisibility()).length;

const speak = async (page: Page, language: string) => {
  await page.evaluate((detail) => window.dispatchEvent(new CustomEvent("loadout-select", { detail })), language);
  await page.waitForFunction((wanted) => document.documentElement.lang === wanted, language, { timeout: 15_000 });
  await page.waitForTimeout(250);
};
const size = async (page: Page, width: number) => {
  await page.setViewportSize({ width, height: 860 });
  await page.waitForTimeout(110);
};

/** A fresh visitor on this page, with dialogs of the machine out of the way. */
async function visit(browser: Browser, route: string, design: Design): Promise<{ context: BrowserContext; page: Page }> {
  const context = await browser.newContext({ baseURL: home, viewport: { width: widths[0], height: 860 }, reducedMotion: "reduce", ignoreHTTPSErrors: true, serviceWorkers: "block", locale: "en-US" });
  await context.addInitScript(() => {
    window.print = () => undefined;
    window.open = () => null;
    window.confirm = () => false;
  });
  const page = await context.newPage();
  page.on("dialog", (dialog) => dialog.dismiss().catch(() => undefined));
  await page.goto(`${route}?look=${design}&lang=en`);
  await page.waitForFunction(() => document.documentElement.lang === "en");
  // Only where things come to rest counts, not where they are on their way when the window changes.
  await page.addStyleTag({ content: "*, ::before, ::after { transition-duration: 1ms !important; transition-delay: 0s !important; }" });
  await page.waitForTimeout(700);
  return { context, page };
}

/** Writes down a fault. The same one is told once, not for every width. */
function tell(found: Set<string>, where: string, width: number, fault: string): void {
  const line = `${where}: ${fault}`;
  const same = (one: string) => one.replace(/ -?\d+ px/g, "");
  if (allowed.some((rule) => rule.test(line)) || [...found].some((one) => same(one).startsWith(same(line)))) return;
  found.add(`${line} [${width}]`);
  note(`${line} [${width}]`);
}

/** The open state in every language and width, compared with English. Some lists close when the window changes: `again` opens them. */
async function compare(page: Page, where: string, found: Set<string>, again?: () => Promise<unknown>): Promise<void> {
  const english = new Map<number, Seen>();
  const start = new URL(page.url()).pathname;
  const isOpen = again ? await page.evaluate(opened) : 0;
  const look = async (width: number): Promise<Seen> => {
    await size(page, width);
    if (isOpen && !(await page.evaluate(opened))) await again?.();
    return page.evaluate(measure);
  };
  for (const width of widths) {
    const seen = await look(width);
    english.set(width, seen);
    if (seen.wide > 0) tell(found, `${where} en`, width, `${seen.wide} px too wide ${seen.what}`);
  }
  for (const language of tongues) {
    await speak(page, language);
    if (new URL(page.url()).pathname !== start) throw new Error("another page");
    for (const width of [...widths].reverse()) {
      const seen = await look(width);
      const plain = english.get(width) as Seen;
      for (const fault of [
        ...(seen.wide > Math.max(0, plain.wide) + 0.9 ? [`${seen.wide} px too wide ${seen.what}`] : []),
        ...seen.torn.filter((word) => !plain.torn.includes(word)).map((word) => `torn ${word}`),
        ...(plain.over.length ? [] : seen.over.map((word) => `over the edge ${word}`)),
        ...(seen.near.length > plain.near.length ? seen.near : []),
      ])
        tell(found, `${where} ${language}`, width, fault);
    }
  }
}

/** Can every button, link and field be reached, or does something lie on it? */
async function reachable(page: Page, where: string, found: Set<string>, sizes: number[]): Promise<void> {
  for (const language of reach.tongues) {
    await speak(page, language);
    for (const width of sizes) {
      await size(page, width);
      for (const fault of await page.evaluate(covered)) tell(found, `${where} ${language}`, width, fault);
    }
  }
}

test.describe.configure({ retries: 0 });

for (const design of ["classic", "new"] as const) {
  for (let share = 0; share < shares; share += 1)
    test(`${design}, pages ${share + 1} of ${shares}: words stay whole and every button can be reached`, async ({ browser }) => {
      test.setTimeout(patience + 120_000);
      const end = Date.now() + patience;
      const found = new Set<string>();
      let [done, left] = [0, 0];
      for (const route of pages[design].filter((_, index) => index % shares === share)) {
        if (Date.now() > end) {
          left += 1;
          continue;
        }
        const { context, page } = await visit(browser, route, design);
        await compare(page, `${design} ${route}`, found);
        await reachable(page, `${design} ${route}`, found, route === "/" || route === tool ? reach.widths : reach.few);
        await context.close();
        done += 1;
      }
      note(`= ${design} pages ${share + 1}: ${done} looked at, ${left} left, ${found.size} finds`);
      expect([...found]).toEqual([]);
    });

  for (const route of new Set(["/", tool]))
    for (let share = 0; share < shares; share += 1)
      test(`${design} ${route}, buttons ${share + 1} of ${shares}: words stay whole after every press`, async ({ browser }) => {
        test.setTimeout(patience + 120_000);
        const end = Date.now() + patience;
        const found = new Set<string>();
        let [done, left, missed] = [0, 0, 0];
        const first = await visit(browser, route, design);
        const start = await first.page.evaluate(buttons, pressable);
        // A tool that starts empty is pressed once more with its sample.
        const sample = start.find(({ name }) => /example|sample|demo/i.test(name) && !/reset|clear/i.test(name));
        const plan: (Pressable & { before?: Pressable })[] = start.slice(0, most);
        if (sample) {
          await press(first.page, sample);
          const known = new Set(start.map(({ name }) => name));
          plan.push(...(await first.page.evaluate(buttons, pressable)).filter(({ name }) => !known.has(name)).slice(0, most).map((one) => ({ ...one, before: sample })));
        }
        await first.context.close();
        for (const step of plan.filter((_, index) => index % shares === share)) {
          if (Date.now() > end) {
            left += 1;
            continue;
          }
          const { context, page } = await visit(browser, route, design);
          try {
            const where = `${design} ${route} (${step.before ? "sample, " : ""}${step.name})`;
            const before = new URL(page.url()).pathname;
            const isThere = (!step.before || (await press(page, step.before))) && (await press(page, step));
            // Another page is looked at by itself, and a page that comes up differently has other buttons.
            if (!isThere || new URL(page.url()).pathname !== before) missed += 1;
            else {
              await compare(page, where, found, () => press(page, step));
              // An open menu lies over other things on purpose.
              if (step === sample && !(await page.evaluate(opened))) await reachable(page, where, found, reach.widths);
              done += 1;
            }
          } catch {
            missed += 1;
          }
          await context.close();
        }
        note(`= ${design} ${route} buttons ${share + 1}: ${done} looked at, ${left} left, ${missed} not reached, ${found.size} finds`);
        expect([...found]).toEqual([]);
      });
}

/** Runs in the page: how far it can be pushed to the side. From right to left it goes the other way. */
function pushed(): number {
  const [from, top] = [scrollX, scrollY];
  scrollTo({ left: document.documentElement.dir === "rtl" ? -9999 : 9999, top, behavior: "instant" });
  const by = Math.round(Math.abs(scrollX));
  scrollTo({ left: from, top, behavior: "instant" });
  return by;
}

// The browsers of all other tests hide their scroll bars. On Windows they take 15 px from the page, and what reckons
// with the whole window (100vw) is too wide by as much.
for (const design of ["classic", "new"] as const)
  test(`${design}: beside real scroll bars no page can be pushed sideways`, async ({ playwright }) => {
    test.setTimeout(patience + 120_000);
    const end = Date.now() + patience;
    const found = new Set<string>();
    let [done, left] = [0, 0];
    const browser = await playwright.chromium.launch({ ignoreDefaultArgs: ["--hide-scrollbars"] });
    for (const route of pages[design]) {
      if (Date.now() > end) {
        left += 1;
        continue;
      }
      const { context, page } = await visit(browser, route, design);
      if (!done) {
        // This look is only worth something when the bars are there and a line of the whole window is noticed.
        await size(page, 1024);
        const by = await page.evaluate(() => {
          const line = Object.assign(document.createElement("div"), { id: "too-wide" });
          line.style.cssText = "position: absolute; top: 0; left: 0; width: 100vw; height: 4000px;";
          document.body.append(line);
          return innerWidth - document.documentElement.clientWidth;
        });
        expect(by).toBeGreaterThan(0);
        expect(await page.evaluate(() => (document.querySelector("#too-wide") as Element).getBoundingClientRect().width - document.documentElement.clientWidth)).toBe(by);
        await page.evaluate(() => document.querySelector("#too-wide")?.remove());
      }
      for (const language of bars.tongues) {
        await speak(page, language);
        for (const width of route === "/" || route === tool ? bars.widths : bars.few) {
          await size(page, width);
          let by = await page.evaluate(pushed);
          // Something may still be on its way.
          if (by) {
            await page.waitForTimeout(500);
            by = await page.evaluate(pushed);
          }
          if (by) tell(found, `${design} ${route} ${language}`, width, `can be pushed sideways by ${by} px`);
        }
      }
      await context.close();
      done += 1;
    }
    await browser.close();
    note(`= ${design} scroll bars: ${done} looked at, ${left} left, ${found.size} finds`);
    expect([...found]).toEqual([]);
  });
