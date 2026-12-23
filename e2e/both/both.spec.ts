// Two designs at one address, and the button that changes between them. Runs against the packed site behind
// the real web server, right before it is published: see .github/workflows/publish.yml on the branch main.
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { type Browser, expect, type Page, test } from "@playwright/test";
import { button, cookie, type Design, home, listen, open, other, press, shows, stored } from "./steps";

const site = path.resolve(process.env.SITE_FOLDER ?? "../site");
const beside = process.env.OTHER_URL ?? "";
const languages = "en fr ar tr es de it pt nl pl ru uk hi bn id vi ja ko zh ur".split(" ");

/** Every page of a design, by its folder. */
function pagesOf(folder: string, at = "/"): string[] {
  return readdirSync(path.join(folder, at), { withFileTypes: true }).flatMap((entry) => {
    if (entry.isFile()) return entry.name === "index.html" ? [at] : /^(?!404|_)[^.]+\.html$/.test(entry.name) ? [`${at}${entry.name.slice(0, -5)}`] : [];
    return entry.isDirectory() && !entry.name.startsWith("_") && entry.name !== "404" ? pagesOf(folder, `${at}${entry.name}/`) : [];
  });
}
const plain = (route: string) => (route === "/" ? route : route.replace(/\/$/, ""));
const pages = { classic: pagesOf(site), new: pagesOf(path.join(site, "_new")) };
const inBoth = pages.new.filter((route) => pages.classic.some((one) => plain(one) === plain(route)));
const onlyIn = (design: Design) => pages[design].filter((route) => !pages[other(design)].some((one) => plain(one) === plain(route)));
/** The page where people work, if it is not the home page. */
const tool = inBoth.find((route) => /^\/(editor|generator|app|lab|compress|viewer|builder|calculator|optimize|tester|bulk|merge-pdf|tools\/[^/]+)\/?$/.test(route)) ?? "/";

test("a visitor sees the classic design first", async ({ page, context }) => {
  const faults = listen(page);
  for (const route of new Set(["/", tool])) {
    await page.goto(route);
    await shows(page, "classic");
  }
  expect(await cookie(context)).toEqual([]);
  expect(faults).toEqual([]);
});

for (const route of new Set(["/", tool]))
  test(`the button changes the design of ${route}, stays on the page and is remembered`, async ({ page, context }) => {
    const faults = listen(page);
    await page.goto(`${route}?lang=en#part`);
    await press(page, "classic");
    await expect(page).toHaveURL((address) => address.pathname === route && !address.searchParams.has("look") && address.hash === "#part");
    const [kept] = await cookie(context);
    expect(kept).toMatchObject({ value: "new", domain: ".deadlymind.com", path: "/", secure: true });
    expect(kept.expires).toBeGreaterThan(Date.now() / 1000 + 360 * 86_400);

    await page.reload();
    await shows(page, "new");
    // Another app keeps to the choice.
    await page.goto(beside);
    await shows(page, "new");

    await page.goto(route);
    await press(page, "new");
    await expect(page).toHaveURL((address) => address.pathname === route && !address.searchParams.has("look"));
    expect(await cookie(context)).toEqual([]);
    await page.reload();
    await shows(page, "classic");
    expect(faults).toEqual([]);
  });

test("open work in the classic design is not lost", async ({ page, context }) => {
  await page.goto(tool);
  await shows(page, "classic");
  const keeps = await page.locator("script[data-keeps]").count();
  const field = page.locator("textarea, input, canvas, [contenteditable]").first();
  // Many tools are drawn only when the page is awake. Whoever counts too early skips the test and proves nothing.
  if (!keeps) await field.waitFor({ state: "attached", timeout: 10_000 }).catch(() => undefined);
  test.skip(!keeps && !(await field.count()), "nobody can work on this page");
  if (!keeps) {
    await field.dispatchEvent("input", { bubbles: true });
    const opened = context.waitForEvent("page");
    await button(page, "classic").filter({ visible: true }).first().click();
    const beside = await opened;
    await shows(beside, "new");
    expect(new URL(beside.url()).pathname).toBe(tool);
    await shows(page, "classic");
    await expect(page).toHaveURL((address) => !address.searchParams.has("look"));
  } else {
    await press(page, "classic");
    expect(context.pages()).toHaveLength(1);
  }
});

test("the new design leaves alone what the classic one has saved", async ({ page }) => {
  const faults = listen(page);
  await page.goto(tool);
  await shows(page, "classic");
  const fields = page.locator("textarea:visible, input[type=text]:visible, input:not([type]):visible, input[type=number]:visible");
  await fields.first().waitFor({ timeout: 5000 }).catch(() => undefined);
  for (const field of (await fields.all()).slice(0, 5)) if (await field.isEditable()) await field.fill("12").catch(() => undefined);
  await page.waitForTimeout(1800);
  const before = await stored(page);
  await open(page, tool, "new");
  await page.waitForTimeout(2500);
  await page.goto("/");
  await page.waitForTimeout(800);
  const after = await stored(page);
  for (const [name, value] of Object.entries(before)) expect(after[name], name).toBe(value);
  // The classic design opens with it again, and with whatever the new one has put beside it.
  await open(page, tool, "classic");
  await page.waitForTimeout(1200);
  expect(faults).toEqual([]);
});

test("the button works before the page is awake", async ({ browser }) => {
  const context = await browser.newContext({ javaScriptEnabled: false, baseURL: home });
  const page = await context.newPage();
  await page.goto("/");
  await button(page, "classic").first().click();
  await shows(page, "new");
  await context.close();
});

test("language and theme stay when the design changes", async ({ page }) => {
  await page.goto("/?lang=ar");
  await expect(page.locator("html")).toHaveAttribute("dir", "rtl");
  await page.evaluate(() => localStorage.setItem("theme", "dark"));
  await page.reload();
  const isDark = () => page.evaluate(() => /(^|\s)dark(\s|$)/.test(document.documentElement.className) || document.documentElement.dataset.theme === "dark" || getComputedStyle(document.documentElement).colorScheme === "dark");
  await expect.poll(isDark).toBe(true);
  for (const here of ["classic", "new"] as const) {
    await press(page, here);
    await expect(page.locator("html")).toHaveAttribute("lang", "ar");
    await expect(page.locator("html")).toHaveAttribute("dir", "rtl");
    await expect.poll(isDark).toBe(true);
  }
});

/** What the packed site holds for an address: the design's own file, else the one that only the other design has. */
function packed(pathname: string, design: Design): Buffer | undefined {
  for (const part of design === "new" ? ["_new", ""] : ["", "_new"]) {
    const file = path.join(site, part, decodeURIComponent(pathname));
    if (existsSync(file) && statSync(file).isFile()) return readFileSync(file);
  }
  return undefined;
}

for (const design of ["classic", "new"] as const)
  test(`the ${design} design gets its own words, pictures and files`, async ({ page }) => {
    const checked = new Set<string>();
    const wrong = new Set<string>();
    const work: Promise<unknown>[] = [];
    page.on("response", (response) => {
      const { origin, pathname } = new URL(response.url());
      if (origin !== new URL(home).origin || !response.ok() || response.request().isNavigationRequest() || pathname.startsWith("/_next/")) return;
      const own = packed(pathname, design);
      if (!own) return;
      checked.add(pathname);
      work.push(response.body().then((body) => body.equals(own) || wrong.add(pathname), () => undefined));
    });
    await open(page, "/", design);
    for (const route of new Set(["/", tool])) {
      await page.goto(`${route}?lang=de`);
      await shows(page, design);
      await expect(page.locator("html")).toHaveAttribute("lang", "de");
      await page.waitForTimeout(1200);
    }
    // The browser asks for this one without cookies, and only when somebody installs the app.
    const manifest = await page.evaluate(async () => {
      const link = document.querySelector<HTMLLinkElement>('link[rel="manifest"]');
      if (!link) return null;
      const answer = await fetch(link.href, { credentials: link.crossOrigin === "use-credentials" ? "include" : "omit" });
      return { pathname: new URL(link.href).pathname, text: await answer.text() };
    });
    if (manifest && manifest.text !== packed(manifest.pathname, design)?.toString()) wrong.add(manifest.pathname);
    await Promise.all(work);
    expect([...wrong], "files of the other design").toEqual([]);
    expect([...checked]).toContain("/locales/de.json");
  });

test("a language stays chosen when the page is left before its words are there", async ({ page }) => {
  await page.goto("/");
  await shows(page, "classic");
  await page.route(/\/locales\/de\.json/, async (route) => {
    await new Promise((resolve) => setTimeout(resolve, 1500));
    await route.continue().catch(() => {});
  });
  await page.locator("header .ld-lang:not(.ld-design) select").first().selectOption("de");
  await press(page, "classic");
  await expect(page.locator("html")).toHaveAttribute("lang", "de", { timeout: 10_000 });
});

test("a shared link opens the new design for one visit", async ({ page, context }) => {
  await page.goto(`${tool}?look=new`);
  await shows(page, "new");
  await expect(page).toHaveURL((address) => !address.searchParams.has("look"));
  const [kept] = await cookie(context);
  expect(kept).toMatchObject({ value: "new-visit", expires: -1 });
  await page.goto("/");
  await shows(page, "new");
  await page.goto(beside);
  await shows(page, "classic");
  await page.goto("/");
  await press(page, "new");
  expect(await cookie(context)).toEqual([]);
});

test("a page that one design does not have gives way to the one above it", async ({ page }) => {
  for (const here of ["classic", "new"] as const) {
    const route = onlyIn(here).at(-1);
    if (!route) continue;
    await page.goto(here === "new" ? `${route}?look=new-kept` : route);
    await press(page, here);
    expect(route.startsWith(new URL(page.url()).pathname)).toBe(true);
    if (here === "classic") await press(page, "new");
  }
});

test("a picture or a word file sets no cookie, whatever its address says", async ({ page, context }) => {
  await page.goto("/");
  await shows(page, "classic");
  // With cookies allowed, as for a picture on a page.
  const answers = await page.evaluate(async () => Promise.all(["/icon.svg?look=new", "/locales/de.json?look=new"].map(async (address) => (await fetch(address)).status)));
  expect(answers).toEqual([200, 200]);
  expect(await cookie(context)).toEqual([]);
  await page.reload();
  await shows(page, "classic");
});

test("every page answers in the design that was asked for", async ({ request }) => {
  test.setTimeout(180_000);
  const wrong: string[] = [];
  const looks = async (route: string, design: Design) => {
    const response = await request.get(route, { headers: design === "new" ? { cookie: "loadout-look=new" } : {} });
    const found = /data-design="(new|classic)"/.exec(await response.text())?.[1];
    if (response.status() !== 200) wrong.push(`${route} ${design}: ${response.status()}`);
    else if (found && found !== other(design)) wrong.push(`${route} ${design}: shows the ${design === "new" ? "classic" : "new"} one`);
    if (!/cookie/i.test(response.headers().vary ?? "")) wrong.push(`${route}: no Vary`);
  };
  for (const design of ["classic", "new"] as const) for (const route of pages[design]) await looks(route, design);
  // What only one design has is there for everybody, and nobody sees the inner folder.
  for (const route of onlyIn("new")) if ((await request.get(route)).status() !== 200) wrong.push(`${route} is missing without the cookie`);
  for (const route of onlyIn("classic")) if ((await request.get(route, { headers: { cookie: "loadout-look=new" } })).status() !== 200) wrong.push(`${route} is missing with the cookie`);
  const inner = await request.get("/_new/", { maxRedirects: 0 });
  expect([inner.status(), inner.headers().location]).toEqual([302, "/?look=new"]);
  expect((await request.get("/no-such-page/")).status()).toBe(404);
  expect(wrong).toEqual([]);
});

test("the classic design clears away what the new one kept for working offline", async ({ browser }) => {
  const context = await browser.newContext({ serviceWorkers: "allow", baseURL: home, ignoreHTTPSErrors: true });
  const page = await context.newPage();
  const kept = () => page.evaluate(async () => [(await navigator.serviceWorker.getRegistrations()).length, (await caches.keys()).filter((name) => name.startsWith("loadout-")).length]);
  await page.goto(`${tool}?look=new-kept`);
  await expect.poll(kept, { timeout: 40_000 }).toEqual([1, 1]);
  await page.reload();
  await press(page, "new");
  await expect.poll(kept).toEqual([0, 0]);
  await page.reload();
  await shows(page, "classic");
  await expect.poll(kept).toEqual([0, 0]);
  await context.close();
});

test("it also does when the worker of the new design takes the page over a moment later", async ({ browser }) => {
  const context = await browser.newContext({ serviceWorkers: "allow", baseURL: home, ignoreHTTPSErrors: true });
  const page = await context.newPage();
  const kept = () => page.evaluate(async () => [(await navigator.serviceWorker.getRegistrations()).length, (await caches.keys()).filter((name) => name.startsWith("loadout-")).length]);
  await page.goto(tool);
  await shows(page, "classic");
  await page.waitForLoadState("load");
  // As when somebody goes back while the worker is still being installed: it is ready only after the page has cleared up.
  await page.evaluate(() => navigator.serviceWorker.register("/sw.js?look=new"));
  await expect.poll(kept, { intervals: [50] }).toEqual([1, 1]);
  await expect.poll(kept, { timeout: 15_000 }).toEqual([0, 0]);
  await context.close();
});

test("whoever installs the new design as an app keeps it", async ({ page, context }) => {
  await page.goto(`${tool}?look=new`);
  await shows(page, "new");
  expect((await cookie(context)).map((one) => one.value)).toEqual(["new-visit"]);
  await page.evaluate(() => dispatchEvent(new Event("appinstalled")));
  await expect.poll(async () => (await cookie(context)).some((one) => one.value === "new" && one.expires > Date.now() / 1000 + 300 * 86_400)).toBe(true);
});

/** What the button does to the header at one width: it may take room, but not from anything else. */
function squeezed(): string[] {
  const buttons = [...document.querySelectorAll<HTMLElement>("[data-design]")].filter((one) => one.getClientRects().length);
  const shown = buttons[0];
  if (!shown) return [];
  const bar = shown.closest("header, [role=toolbar], [class*=head], [class*=bar]") ?? shown.parentElement?.parentElement ?? document.body;
  const things = [...bar.querySelectorAll<HTMLElement>("a, button, label, select, input, h1, p, strong")].filter((one) => !one.closest("[data-design], [popover], dialog") && one.getClientRects().length);
  const measure = () => ({
    wide: document.documentElement.scrollWidth - document.documentElement.clientWidth,
    bar: Math.round(bar.getBoundingClientRect().height),
    high: things.map((one) => Math.round(one.getBoundingClientRect().height)),
    wider: things.map((one) => one.scrollWidth - one.clientWidth),
    out: things.map((one) => Math.max(0, -one.getBoundingClientRect().left, one.getBoundingClientRect().right - innerWidth)),
  });
  const now = measure();
  const mine = shown.getBoundingClientRect();
  const name = (one: Element) => (one.getAttribute("aria-label") ?? one.textContent ?? "").trim().slice(0, 24) || one.tagName;
  const faults: string[] = [];
  if (mine.left < 0 || mine.right > innerWidth + 0.5) faults.push("the button leaves the window");
  if (mine.width < 24 || mine.height < 24) faults.push(`the button is only ${Math.round(mine.width)} x ${Math.round(mine.height)}`);
  for (const one of things) {
    const box = one.getBoundingClientRect();
    if (box.width && box.height && Math.min(box.right, mine.right) - Math.max(box.left, mine.left) > 1 && Math.min(box.bottom, mine.bottom) - Math.max(box.top, mine.top) > 1 && !one.contains(shown)) faults.push(`it lies on "${name(one)}"`);
  }
  // Taken out for a moment, because styles may look for it with :has().
  const gap = document.createComment("");
  shown.replaceWith(gap);
  const without = measure();
  gap.replaceWith(shown);
  if (now.wide > Math.max(0, without.wide) + 1) faults.push(`it makes the page ${now.wide} px too wide`);
  if (now.bar > without.bar + 1) faults.push(`the bar grows from ${without.bar} to ${now.bar}`);
  things.forEach((one, index) => {
    if (now.high[index] > without.high[index] + 1) faults.push(`"${name(one)}" wraps`);
    if (now.wider[index] > Math.max(0, without.wider[index]) + 1) faults.push(`"${name(one)}" is cut off`);
    if (now.out[index] > without.out[index] + 1) faults.push(`"${name(one)}" leaves the window by ${Math.round(now.out[index])}`);
  });
  return faults;
}

const widths = [1440, 1280, 1180, 1100, 1024, 900, 768, 744, 640, 480, 430, 390, 360, 320];
async function visit(browser: Browser, design: Design, route: string): Promise<Page> {
  const context = await browser.newContext({ baseURL: home, ignoreHTTPSErrors: true, viewport: { width: 1440, height: 800 } });
  if (design === "new") await context.addCookies([{ name: "loadout-look", value: "new", domain: ".deadlymind.com", path: "/" }]);
  const page = await context.newPage();
  await page.goto(route);
  await shows(page, design);
  return page;
}
/** Words in the header that are torn apart in the middle. Japanese and Chinese may break between signs. */
const torn = () => {
  const words = new Set<string>();
  for (const one of document.querySelectorAll<HTMLElement>("header a, header button")) {
    if (!one.getClientRects().length || one.closest(".ld-lang")) continue;
    const walk = document.createTreeWalker(one, NodeFilter.SHOW_TEXT);
    for (let text = walk.nextNode() as Text | null; text; text = walk.nextNode() as Text | null)
      for (const word of text.data.matchAll(/[\p{L}\p{M}\p{N}]+/gu)) {
        const range = document.createRange();
        range.setStart(text, word.index);
        range.setEnd(text, word.index + word[0].length);
        const lines = new Set([...range.getClientRects()].filter((box) => box.width > 0).map((box) => Math.round(box.top)));
        if (lines.size > 1 && !/[\u3040-\u30ff\u4e00-\u9fff]/.test(word[0])) words.add(word[0]);
      }
  }
  return [...words];
};

/** The heights of the buttons with words in the header. */
const heights = () =>
  [...document.querySelectorAll<HTMLElement>("header a, header button")].filter((one) => one.getClientRects().length && !one.getAttribute("aria-label") && !one.closest("nav, .ld-lang")).map((one) => Math.round(one.getBoundingClientRect().height));

/** Rows of the open menu whose letters are too small for a phone. */
const small = () =>
  [...document.querySelectorAll<HTMLElement>("header nav a")].filter((one) => one.closest("[popover], dialog, details") && one.getClientRects().length && Number.parseFloat(getComputedStyle(one).fontSize) < 14.5).map((one) => `"${(one.textContent ?? "").trim()}" ${getComputedStyle(one).fontSize}`);

async function speak(page: Page, language: string): Promise<void> {
  await page.evaluate((lang) => window.dispatchEvent(new CustomEvent("loadout-select", { detail: lang })), language);
  await expect(page.locator("html")).toHaveAttribute("lang", language);
  await page.waitForTimeout(120);
}

for (const design of ["classic", "new"] as const)
  for (const route of new Set(["/", tool]))
    test(`the button has room in the header: ${design} design, ${route}`, async ({ browser }) => {
      test.setTimeout(240_000);
      const page = await visit(browser, design, route);
      const faults: string[] = [];
      let english: number[] = [];
      for (const language of languages) {
        await page.setViewportSize({ width: 1440, height: 800 });
        await speak(page, language);
        const high = await page.evaluate(heights);
        if (language === "en") english = high;
        english.forEach((one, index) => {
          if (high[index] < one - 2) faults.push(`${language}: a button in the header is ${high[index]} high, in English ${one}`);
        });
        for (const width of widths) {
          await page.setViewportSize({ width, height: 800 });
          await page.waitForTimeout(40);
          for (const fault of await page.evaluate(squeezed)) faults.push(`${language} ${width}: ${fault}`);
          for (const word of await page.evaluate(torn)) faults.push(`${language} ${width}: "${word}" is torn apart`);
          // Somebody with a small phone finds it, too. A full tool bar may leave it to the home page.
          if (language === "en" && (route === "/" || width >= 390) && !(await button(page, design).filter({ visible: true }).count())) {
            await page.getByRole("button", { name: /^menu$|^pages$|open menu/i }).first().click();
            if (!(await button(page, design).filter({ visible: true }).count())) faults.push(`${width}: no button`);
            for (const row of await page.evaluate(small)) faults.push(`${width}: a row of the menu is small: ${row}`);
            await page.keyboard.press("Escape");
          }
        }
      }
      test.info().annotations.push({ type: "faults", description: faults.join("\n") });
      expect(faults).toEqual([]);
      await page.context().close();
    });

for (const design of ["classic", "new"] as const)
  test(`pictures of both designs: ${design}`, async ({ browser }) => {
    test.setTimeout(180_000);
    for (const [name, route] of new Map([["home", "/"], ["tool", tool]])) {
      if (name === "tool" && route === "/") continue;
      const page = await visit(browser, design, route);
      const shot = (file: string, high?: number) => page.screenshot({ path: `../.shots/both-${design}-${name}-${file}.jpg`, type: "jpeg", quality: 82, animations: "disabled", ...(high ? { clip: { x: 0, y: 0, width: page.viewportSize()?.width ?? 390, height: high } } : {}) });
      for (const [width, height, size] of [[1440, 900, "desktop"], [390, 844, "phone"]] as const) {
        await page.setViewportSize({ width, height });
        await page.waitForTimeout(900);
        await shot(size);
      }
      for (const language of ["en", "de", "ru", "ar", "bn", "ja"]) {
        await speak(page, language);
        for (const width of [1440, 1100, 768, 390, 320]) {
          await page.setViewportSize({ width, height: 800 });
          await page.waitForTimeout(150);
          await shot(`bar-${language}-${width}`, 84);
        }
      }
      await page.context().close();
    }
  });
