// What a careful visitor would notice. These tests do not fail: they write lists,
// which are printed after every run. Look at each entry and fix what is real.
import { readFileSync } from "node:fs";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import path from "node:path";
import { gzipSync } from "node:zlib";
import { expect, type Page, test } from "@playwright/test";
import { calm, clashes, covered, cut, nameOf, overflow, ownWords, report, routes, settle, sizes, torn, watch } from "./site";
import { answer, resolveFile } from "./serve.mjs";

const pages = routes().slice(0, 12);
/** A few words that say which element is meant. */
const naming = `window.nameIt = (element) => {
  if (!element || element.nodeType === 3) element = element?.parentElement;
  if (!element?.tagName) return "something";
  const words = (element.getAttribute("aria-label") || element.innerText || element.getAttribute("placeholder") || "").replace(/\\s+/g, " ").trim().slice(0, 40);
  const mark = typeof element.className === "string" && element.className.trim() ? "." + element.className.trim().split(/\\s+/)[0] : element.id ? "#" + element.id : "";
  return element.tagName.toLowerCase() + mark + (words ? " “" + words + "”" : "");
};`;

/** Notes every move of something on the page that nobody asked for. */
async function watchJumps(page: Page): Promise<void> {
  await page.addInitScript(naming);
  await page.addInitScript(() => {
    const seen: { value: number; who: string[] }[] = [];
    Object.assign(window, { jumps: seen });
    type Shift = PerformanceEntry & { value: number; hadRecentInput: boolean; sources?: { node: Node | null; previousRect: DOMRect; currentRect: DOMRect }[] };
    new PerformanceObserver((list) => {
      for (const entry of list.getEntries() as Shift[]) {
        if (entry.hadRecentInput) continue;
        const box = (one: DOMRect) => `${Math.round(one.x)},${Math.round(one.y)} ${Math.round(one.width)}×${Math.round(one.height)}`;
        const name = (window as unknown as { nameIt: (node: Node | null) => string }).nameIt;
        seen.push({ value: entry.value, who: (entry.sources ?? []).slice(0, 2).map((one) => `${name(one.node)} from ${box(one.previousRect)} to ${box(one.currentRect)}`) });
      }
    }).observe({ type: "layout-shift", buffered: true });
  });
}
/** All moves together, and the parts that took part in the largest one. */
async function jumped(page: Page): Promise<{ sum: number; who: string }> {
  const jumps = await page.evaluate(() => (window as unknown as { jumps: { value: number; who: string[] }[] }).jumps);
  const worst = [...jumps].sort((a, b) => b.value - a.value)[0];
  return { sum: jumps.reduce((all, one) => all + one.value, 0), who: worst?.who.join("; ") || "unknown" };
}
const worstFirst = (found: string[]) => found.sort((a, b) => Number.parseFloat(b) - Number.parseFloat(a));

// 0.1 and more counts as bad. Slower than the test machine, about like an ordinary phone.
test("stands still while it loads", async ({ page, context }) => {
  test.setTimeout(240_000);
  await watchJumps(page);
  const line = await context.newCDPSession(page);
  await line.send("Network.enable");
  await line.send("Network.emulateNetworkConditions", { offline: false, latency: 60, downloadThroughput: 1_100_000, uploadThroughput: 400_000 });
  await line.send("Emulation.setCPUThrottlingRate", { rate: 3 });
  const found: string[] = [];
  for (const size of ["phone", "desktop"] as const) {
    await page.setViewportSize(sizes[size]);
    for (const route of pages) {
      await page.goto(route);
      await settle(page, 1200);
      const { sum, who } = await jumped(page);
      if (sum >= 0.05) found.push(`${sum.toFixed(2)} ${size} ${route}: ${who}`);
    }
  }
  report("care-jumps", worstFirst(found));
});

/** Where a page is torn: right before its main part, and before the next block after each quarter of it. */
function tears(html: string): number[] {
  const start = html.indexOf("<main");
  const end = html.lastIndexOf("</main>");
  if (start < 0 || end < start) return [];
  const blocks = [...html.slice(start, end).matchAll(/<(?:section|article|aside|form|fieldset|figure|table|ul|ol|div)\b/g)].map((one) => start + one.index);
  return [...new Set([0, 1, 2, 3].flatMap((quarter) => blocks.find((at) => at >= start + ((end - start) * quarter) / 4) ?? []))];
}

// On a slow line a page comes in pieces, and the browser shows what it has. What is there then stays where it is.
test("stands still while it arrives in pieces", async ({ page }) => {
  test.setTimeout(240_000);
  const pause = (time: number) => new Promise((done) => setTimeout(done, time));
  const slow = createServer(async (request, response) => {
    const route = pages.find((one) => one === new URL(request.url ?? "/", "http://localhost").pathname);
    const file = route && resolveFile("out", route);
    if (!file) return answer("out", request, response);
    const html = readFileSync(file);
    // One letter for each byte, so that places in the text are places in the file.
    const cuts = tears(html.toString("latin1"));
    response.writeHead(200, { "content-type": "text/html; charset=utf-8" });
    for (const [index, cut] of [...cuts, html.length].entries()) {
      response.write(html.subarray(cuts[index - 1] ?? 0, cut));
      // The first piece waits for the styles, the others only have to be drawn.
      await pause(index ? 250 : 700);
    }
    response.end();
  });
  await new Promise<void>((done) => slow.listen(0, "127.0.0.1", done));
  const { port } = slow.address() as AddressInfo;
  await watchJumps(page);
  const found: string[] = [];
  for (const size of ["phone", "desktop"] as const) {
    await page.setViewportSize(sizes[size]);
    for (const route of pages) {
      await page.goto(`http://127.0.0.1:${port}${route}`);
      await settle(page, 600);
      const { sum, who } = await jumped(page);
      if (sum >= 0.1) found.push(`${sum.toFixed(2)} ${size} ${route}: ${who}`);
    }
  }
  slow.closeAllConnections();
  slow.close();
  report("care-pieces", worstFirst(found));
});

// German is the longest language, so what fits there fits everywhere.
test("shows its own words in full", async ({ page }) => {
  test.setTimeout(240_000);
  await page.addInitScript(naming);
  const found = new Map<string, string>();
  for (const lang of ["en", "de"]) {
    for (const size of ["phone", "desktop"] as const) {
      await page.setViewportSize(sizes[size]);
      for (const route of pages) {
        await page.goto(`${route}?lang=${lang}`);
        await page.waitForFunction((wanted) => document.documentElement.lang === wanted, lang);
        await settle(page, 200);
        const cut = await page.evaluate(() => {
          const name = (window as unknown as { nameIt: (node: Node) => string }).nameIt;
          const list: string[] = [];
          for (const element of document.querySelectorAll<HTMLElement>("body *")) {
            if (element.closest("[data-kit], [data-user-content], [translate=no], [aria-hidden=true], svg, canvas, textarea, select, code, pre")) continue;
            const text = [...element.childNodes].filter((node) => node.nodeType === 3 && (node.nodeValue ?? "").trim().length > 1);
            if (!text.length || !element.checkVisibility({ opacityProperty: true, visibilityProperty: true } as CheckVisibilityOptions)) continue;
            const box = element.getBoundingClientRect();
            if (box.width <= 2 || box.height <= 2) continue;
            const style = getComputedStyle(element);
            const hides = /hidden|clip/.test(style.overflowX);
            if (hides && element.scrollWidth > element.clientWidth + 1 && element.clientWidth) {
              list.push(`cut: ${name(element)} needs ${element.scrollWidth} px, has ${element.clientWidth}`);
              continue;
            }
            if (/hidden|clip/.test(style.overflowY) && style.webkitLineClamp !== "none" && element.scrollHeight > element.clientHeight + 2) {
              list.push(`lines missing: ${name(element)}`);
              continue;
            }
            const button = element.closest<HTMLElement>("button, a, summary, [role=tab], [role=button], label");
            if (!button) continue;
            const range = document.createRange();
            range.selectNodeContents(text[0] as Node);
            const words = range.getBoundingClientRect();
            const frame = button.getBoundingClientRect();
            const look = getComputedStyle(button);
            const framed = look.borderTopWidth !== "0px" || !/^rgba\(0, 0, 0, 0\)$|^transparent$/.test(look.backgroundColor);
            if (framed && look.display !== "inline" && (words.right > frame.right + 1 || words.left < frame.left - 1)) list.push(`runs out of its frame: ${name(button)} by ${Math.round(Math.max(words.right - frame.right, frame.left - words.left))} px`);
          }
          return list;
        });
        for (const one of cut) if (!found.has(one)) found.set(one, `${lang} ${size} ${route}`);
      }
    }
  }
  report("care-words", [...found].map(([what, where]) => `${where}: ${what}`));
});

// The translations come last, so nobody has seen them on a phone yet.
test("keeps its words in one piece in every language", async ({ page }) => {
  test.setTimeout(700_000);
  const found = new Map<string, Set<string>>();
  // What is cut in English is meant to be, such as the end of a long list behind an edge.
  const meant = new Set<string>();
  // Words that are the same in every language, such as the name of a file: they may break.
  const names = new Map<string, string[]>();
  const look = async (lang = "", at = "") => {
    const over = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    const edges = at ? await cut(page) : [];
    if (lang === "en") for (const { mark } of edges) meant.add(`${at} ${mark}`);
    const lost = edges.filter(({ mark }) => !meant.has(`${at} ${mark}`)).map(({ what }) => what);
    const route = new URL(page.url()).pathname;
    if (lang === "en" && !names.has(route)) names.set(route, await ownWords(page));
    return [...(await torn(page, names.get(route))), ...(await clashes(page)), ...lost, ...(over > 0 ? [`the page is ${over} px wider than the screen`] : [])];
  };
  const note = (what: string, where: string) => found.set(what, (found.get(what) ?? new Set()).add(where));
  for (const route of pages) {
    await page.goto(route);
    await settle(page, 400);
    for (const lang of ["en", "de", "nl", "fr", "es", "it", "pt", "pl", "ru", "uk", "tr", "vi", "id", "hi", "bn", "ar", "ur", "ja", "ko", "zh"]) {
      await page.evaluate((wanted) => window.dispatchEvent(new CustomEvent("loadout-select", { detail: wanted })), lang);
      const spoken = await page.waitForFunction((wanted) => document.documentElement.lang === wanted, lang, { timeout: 3000 }).then(
        () => true,
        () => false,
      );
      // A page without the language button, such as one that is shown inside another
      if (!spoken) break;
      await calm(page);
      // Two columns that share the line on a wider phone tear words that a single column on a small one keeps whole.
      // On wider pages only the large headlines are looked at.
      for (const width of [1440, 1280, 1024, 768, 412, 390, 360, 320]) {
        await page.setViewportSize({ width, height: width > 520 ? 900 : 800 });
        await page.waitForTimeout(90);
        const at = `${width} ${route}`;
        // A drawing that has not yet taken its new size is no fault: what is found has to stay.
        if (!(await look(lang, at)).length) continue;
        await page.waitForTimeout(450);
        for (const one of await look(lang, at)) note(one, `${lang} ${width} ${route}`);
      }
    }
  }
  // Without animations sizes must be right at once, too, and stay so while a window changes little by little.
  await page.emulateMedia({ reducedMotion: "reduce" });
  for (const route of pages) {
    for (const lang of ["de", "ru"]) {
      await page.setViewportSize({ width: 320, height: 800 });
      await page.goto(`${route}?lang=${lang}`);
      const spoken = await page.waitForFunction((wanted) => document.documentElement.lang === wanted, lang, { timeout: 3000 }).then(
        () => true,
        () => false,
      );
      if (!spoken) break;
      await settle(page, 400);
      for (const width of [320, 321, 320, 330, 331]) {
        await page.setViewportSize({ width, height: 800 });
        await page.waitForTimeout(90);
        if (!(await look()).length) continue;
        await page.waitForTimeout(450);
        for (const one of await look()) note(one, `${lang} ${width} ${route} without animations`);
      }
    }
  }
  report("care-torn", [...found].map(([what, where]) => `${[...where][0]}: ${what}${where.size > 1 ? ` and ${where.size - 1} more` : ""}`));
});

// A drawing that was as wide as the window must not hold the page open after the window has become narrower.
// On Windows the scroll bar takes 15 px of the window away. What is as wide as the window itself sticks out by them then.
test("leaves the scroll bar its place", async ({ playwright, baseURL }) => {
  test.setTimeout(240_000);
  const browser = await playwright.chromium.launch({ channel: "chrome", ignoreDefaultArgs: ["--hide-scrollbars"], args: ["--enable-unsafe-swiftshader"] });
  const page = await browser.newPage({ baseURL, locale: "en-US", reducedMotion: "reduce", serviceWorkers: "block" });
  const found: string[] = [];
  const over = () => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  await page.setContent("<div style='width: 100px; height: 100px; overflow: scroll'></div>");
  expect(await page.evaluate(() => 100 - (document.querySelector("div")?.clientWidth ?? 100)), "this browser shows its scroll bars").toBeGreaterThan(8);
  for (const route of pages) {
    for (const lang of ["en", "de", "ar"]) {
      await page.setViewportSize({ width: 1440, height: 800 });
      await page.goto(`${route}?lang=${lang}`);
      await settle(page, 300);
      for (const width of [1440, 1280, 1024, 900, 768]) {
        await page.setViewportSize({ width, height: 800 });
        await page.waitForTimeout(90);
        if ((await over()) < 1) continue;
        await page.waitForTimeout(450);
        const by = await over();
        if (by > 0) found.push(`${lang} ${width} ${route}: the page is ${by} px too wide beside a visible scroll bar`);
      }
    }
  }
  await browser.close();
  report("care-bars", found);
});

// German "Rate" stands for "Payment", and "Rate" is an English text of the same page, too: "Zins". Once "Payment" read "Zins".
// Here every translation has such a second one, so that any text that is translated twice can be seen.
test("translates nothing twice", async ({ page }) => {
  test.setTimeout(120_000);
  const words: Record<string, string> = JSON.parse(readFileSync("public/locales/de.json", "utf8"));
  const own = new Set(Object.keys(words));
  for (const value of Object.values(words))
    for (const part of value.split(/\|\|(?:\w+=)?/)) {
      const text = part.replace(/\s+/g, " ").trim().replace(/^\{\w+\} | \{\w+\}$/g, "");
      if (text && !own.has(text)) words[text] = `‼ ${text}`;
    }
  // What stands on the English pages as well, such as "110 cm", is a text of the page itself.
  for (const route of pages) {
    await page.goto(`${route}?lang=en`);
    await settle(page, 200);
    const said = await page.evaluate(() => [...document.querySelectorAll("body *")].flatMap((one) => [...[...one.attributes].map(({ value }) => value), ...[...one.childNodes].filter((node) => node.nodeType === 3).map((node) => node.nodeValue ?? "")]));
    for (const text of said) delete words[text.replace(/\s+/g, " ").trim()];
  }
  for (const [text, value] of Object.entries(JSON.parse(readFileSync("public/locales/de.json", "utf8")) as Record<string, string>)) words[text] = value;
  await page.route("**/locales/de.json*", (route) => route.fulfill({ json: words }));
  const found = new Set<string>();
  for (const route of pages) {
    await page.goto(`${route}?lang=de`);
    await settle(page, 400);
    const seen = await page.evaluate(() => {
      const list: string[] = [];
      const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT);
      for (let node = walker.nextNode(); node; node = walker.nextNode()) {
        if (node instanceof Element) {
          for (const { name, value } of node.attributes) if (value.includes("‼ ")) list.push(`${name} “${value.slice(0, 60)}”`);
        } else if (node.nodeValue?.includes("‼ ")) list.push(`“${node.nodeValue.trim().slice(0, 60)}”`);
      }
      return list;
    });
    for (const one of seen) found.add(`${route}: ${one.replaceAll("‼ ", "")}`);
  }
  report("care-twice", [...found]);
});

test("fits the screen after a phone was turned", async ({ page }) => {
  test.setTimeout(240_000);
  const found: string[] = [];
  for (const route of pages) {
    for (const [wide, high] of [
      [844, 390],
      [1180, 820],
    ]) {
      await page.setViewportSize({ width: wide, height: high });
      await page.goto(route);
      await settle(page, 700);
      await page.setViewportSize({ width: high, height: wide });
      await page.waitForTimeout(500);
      const wider = await overflow(page);
      if (wider.length) found.push(`${route} turned from ${wide} to ${high} px: ${wider.slice(0, 3).join(", ")}`);
    }
  }
  report("care-turn", found);
});

test("lets everything be pressed", async ({ page }) => {
  test.setTimeout(240_000);
  const found = new Map<string, string>();
  for (const size of ["phone", "desktop"] as const) {
    await page.setViewportSize(sizes[size]);
    for (const route of pages) {
      await page.goto(route);
      await settle(page, 800);
      for (const one of await covered(page)) if (!found.has(one)) found.set(one, `${size} ${route}`);
    }
  }
  report("care-covered", [...found].map(([what, where]) => `${where}: ${what}`));
});

// The pages are built without knowing the device. What it changes, such as ⌘ instead of Ctrl, has to come later.
test("opens on a Mac without an error", async ({ page }) => {
  await page.addInitScript(() => Object.defineProperty(Navigator.prototype, "platform", { get: () => "MacIntel" }));
  const problems = watch(page);
  const found = new Set<string>();
  for (const route of pages) {
    await page.goto(route);
    await settle(page, 300);
    for (const problem of problems.splice(0)) found.add(`${route}: ${problem}`);
  }
  report("care-mac", [...found]);
});

// They are also built in English. What another language of the browser changes, such as the comma in 1,5, has to come later, too.
test("opens in a browser of another language without an error", async ({ browser }) => {
  test.setTimeout(240_000);
  const found = new Set<string>();
  for (const locale of ["de-DE", "ar-EG", "bn-BD"]) {
    const context = await browser.newContext({ locale });
    const page = await context.newPage();
    const problems = watch(page);
    for (const route of pages) {
      await page.goto(route);
      await settle(page, 300);
      for (const problem of problems.splice(0)) found.add(`${locale} ${route}: ${problem}`);
    }
    await context.close();
  }
  report("care-wake", [...found]);
});

/** The app's own pages that can be reached from the header right now, open menus included. */
const reachable = (page: Page) =>
  page.evaluate(() =>
    [...document.querySelectorAll<HTMLAnchorElement>("header a[href^='/'], :popover-open a[href^='/'], dialog[open] a[href^='/'], [role=menu] a[href^='/']")]
      .filter((link) => {
        const { width, height, left, right } = link.getBoundingClientRect();
        return link.checkVisibility({ opacityProperty: true, visibilityProperty: true } as CheckVisibilityOptions) && width > 4 && height > 4 && right > 0 && left < innerWidth;
      })
      .map((link) => new URL(link.href).pathname)
      .filter((path) => path !== "/"),
  );
// On a phone the pages fold into a menu. It is quickly built and rarely opened by its maker.
test("offers its pages on a phone too", async ({ page }) => {
  const found: string[] = [];
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/");
  await settle(page, 300);
  const wide = [...new Set(await reachable(page))];
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  await settle(page, 300);
  const menu = page.locator("header").getByRole("button", { name: /menu|pages/i }).first();
  if (await menu.count()) {
    await menu.click();
    await page.waitForTimeout(400);
  }
  const narrow = await reachable(page);
  for (const path of wide) if (!narrow.includes(path)) found.push(`${path} is in the header of a wide window, but not on a phone`);
  const [first] = narrow;
  if (first) {
    const link = page.locator("header, :popover-open, dialog[open], [role=menu]").locator(`a[href^='${first}']:visible`).last();
    const opened = link.click({ timeout: 5000 }).then(() => page.waitForURL((address) => address.pathname === first, { timeout: 8000 }));
    await opened.catch(() => found.push(`${first} did not open from the menu`));
  }
  report("care-pages", found);
});

type Field = { at: number; label: string; kind: "colour" | "number"; type: string; shown: string };
/** Fields for colours and numbers that can be used right now, each with something sensible to type. */
const fields = (page: Page): Promise<Field[]> =>
  page.evaluate(() => {
    const name = (window as unknown as { nameIt: (node: Node) => string }).nameIt;
    const all = [...document.querySelectorAll<HTMLInputElement>("input")];
    return all.flatMap((input, at): { at: number; label: string; kind: "colour" | "number"; type: string; shown: string }[] => {
      if (input.disabled || input.readOnly || input.closest("[data-kit], dialog:not([open]), [inert]") || !input.checkVisibility({ visibilityProperty: true } as CheckVisibilityOptions) || input.getBoundingClientRect().width < 12) return [];
      const label = (input.getAttribute("aria-label") || input.labels?.[0]?.innerText || input.closest("label")?.innerText || name(input)).replace(/\s+/g, " ").trim().slice(0, 50);
      const shown = input.value;
      if ((input.type === "text" || input.type === "") && /^#?[0-9a-f]{6}$/i.test(shown)) {
        const wanted = "0b7a4b";
        return [{ at, label, kind: "colour", type: shown.startsWith("#") ? `#${wanted}` : wanted, shown }];
      }
      const numeric = input.type === "number" || /^(numeric|decimal)$/.test(input.inputMode);
      if (!numeric || !/^[\s\u00a0\u202f]*[-−]?\d/.test(shown)) return [];
      const limit = (key: "min" | "max") => Number.parseFloat(input.getAttribute(key) ?? input.getAttribute(`aria-value${key}`) ?? "");
      const min = limit("min");
      const max = limit("max");
      const now = Number.parseFloat(shown.replace(",", ".").replace("−", "-"));
      const room = input.maxLength > 0 ? input.maxLength : 12;
      const fits = (one: number) => !(one < min) && !(one > max) && one !== now && String(one).length <= room;
      // With known limits two digits, whose first one alone is too small for many fields. Otherwise something near what stands there.
      const near = Math.abs(now) >= 10 ? [Math.round(now * 1.1), Math.round(now * 0.9)] : [Math.round(now) + 1];
      const target = (Number.isNaN(min) || Number.isNaN(max) ? near : [24, 36, 18, 12, 48, 60, 90, 120, 240, 1200, ...near]).find(fits);
      return target === undefined ? [] : [{ at, label, kind: "number", type: String(target), shown }];
    });
  });

test("fields leave alone what is typed", async ({ page }) => {
  test.setTimeout(300_000);
  await page.addInitScript(naming);
  await page.setViewportSize(sizes.desktop);
  const found: string[] = [];
  // A field for a time may answer 12 with 0:12.000.
  const read = (text: string) => {
    const bare = text.replace(/[\s\u00a0\u202f]/g, "").replace(",", ".").replace("−", "-");
    return /^-?\d+(:\d\d)+(\.\d+)?$/.test(bare) ? bare.split(":").reduce((sum, part) => sum * 60 + Number(part), 0) : Number.parseFloat(bare);
  };
  for (const route of pages) {
    await page.goto(route);
    await settle(page, 600);
    // Some tools prepare their engine first, and nobody can type before that.
    await page.waitForFunction(() => !document.querySelector("main [inert], main[inert]"), undefined, { timeout: 10_000 }).catch(() => undefined);
    const list = (await fields(page)).slice(0, 30);
    for (const field of list) {
      const input = page.locator("input").nth(field.at);
      try {
        await input.focus({ timeout: 1500 });
        await page.keyboard.press("ControlOrMeta+a");
        await page.keyboard.type(field.type, { delay: 25 });
        await page.waitForTimeout(60);
        const same = (text: string) => (field.kind === "colour" ? text.trim().toLowerCase() === field.type : read(text) === Number(field.type));
        const typed = await input.inputValue({ timeout: 1500 });
        await input.blur({ timeout: 1500 });
        await page.waitForTimeout(60);
        const left = await input.inputValue({ timeout: 1500 });
        if (!same(typed)) found.push(`${nameOf(route)}: “${field.label}” (${field.shown}): typed ${field.type}, shows ${typed || "nothing"}`);
        else if (!same(left)) found.push(`${nameOf(route)}: “${field.label}” (${field.shown}): typed ${field.type}, shows ${left || "nothing"} after leaving it`);
      } catch {
        // The field went away because of an earlier one. The next page starts fresh.
      }
    }
  }
  report("care-fields", found);
});

// What a first visit costs, compressed as the real server does it.
test("weighs little", () => {
  const sizeOf = (address: string): number => {
    const file = resolveFile("out", address);
    return file ? gzipSync(readFileSync(file)).length : 0;
  };
  const kb = (bytes: number) => Math.round(bytes / 1024);
  const all = pages.map((route) => {
    // Browsers of today skip the scripts marked "nomodule".
    const html = readFileSync(path.join("out", route, "index.html"), "utf8").replace(/<script[^>]*\snomodule\b[^>]*>/gi, "");
    const of = (pattern: RegExp) => new Set([...html.matchAll(pattern)].map(([, address]) => (address as string).split("?")[0] as string));
    const scripts = kb([...of(/<script[^>]+src="(\/[^"]+\.js[^"]*)"/g)].reduce((sum, one) => sum + sizeOf(one), 0));
    const styles = kb([...of(/<link[^>]+href="(\/[^"]+\.css[^"]*)"/g)].reduce((sum, one) => sum + sizeOf(one), 0));
    const fonts = kb([...of(/<link[^>]+href="(\/[^"]+\.woff2[^"]*)"/g)].reduce((sum, one) => sum + sizeOf(one), 0));
    return { route, page: kb(gzipSync(html).length), scripts, styles, fonts, all: kb(gzipSync(html).length) + scripts + styles + fonts };
  });
  report("care-weight", all.sort((a, b) => b.all - a.all));
});
