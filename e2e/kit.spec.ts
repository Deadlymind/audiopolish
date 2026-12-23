// Checks what this app shares with the other Loadout apps: the list of apps,
// the command palette, files sent from app to app, and installing it.
import { readFileSync } from "node:fs";
import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";
import { appOf, type Kind } from "../src/kit/apps";
import { samples } from "./samples";
import { settle, shoot, watch } from "./site";

const id = (JSON.parse(readFileSync("package.json", "utf8")).name as string).replace("pdfkit-tools", "pdfkit");
const app = appOf(id);
if (!app) throw new Error(`${id} is not in src/kit/apps.ts`);

const serious = async (builder: AxeBuilder) => {
  const { violations } = await builder.analyze();
  return violations.filter((found) => found.impact === "serious" || found.impact === "critical").map((found) => `${found.id}: ${found.nodes[0]?.target.join(" ")} ${found.nodes[0]?.any[0]?.message ?? ""}`);
};

test("lists all apps and finds one by what it does", async ({ page }) => {
  const problems = watch(page);
  await page.goto("/");
  await settle(page);
  const button = page.getByRole("button", { name: "All Loadout apps" }).first();
  await button.click();
  const sheet = page.getByRole("dialog", { name: "All Loadout apps" });
  await expect(sheet.getByRole("link").filter({ hasText: /\w/ })).toHaveCount(51);
  await settle(page, 400);
  await shoot(page, "kit-apps");
  expect(await serious(new AxeBuilder({ page }).include(".k-sheet-apps"))).toEqual([]);
  await sheet.getByRole("searchbox").fill("invoice");
  await expect(sheet.getByRole("listitem").first()).toContainText("InvoiceCraft");
  await page.keyboard.press("Escape");
  await expect(sheet).toBeHidden();
  await expect(button).toBeFocused();
  expect(problems).toEqual([]);
});

test("runs a command from the palette", async ({ page }) => {
  await page.goto(app.at);
  await settle(page);
  await page.keyboard.press("ControlOrMeta+Shift+P");
  const palette = page.getByRole("dialog", { name: "Commands" });
  await expect(palette.getByRole("combobox")).toBeFocused();
  await settle(page, 400);
  await shoot(page, "kit-palette");
  expect(await serious(new AxeBuilder({ page }).include(".k-sheet-palette"))).toEqual([]);
  const wasDark = await page.evaluate(() => document.documentElement.classList.contains("dark"));
  await palette.getByRole("combobox").fill(wasDark ? "light colours" : "dark colours");
  await page.keyboard.press("Enter");
  await expect(palette).toBeHidden();
  await expect.poll(() => page.evaluate(() => document.documentElement.classList.contains("dark"))).toBe(!wasDark);
});

test("shows its keyboard shortcuts", async ({ page }) => {
  await page.goto(app.at);
  await settle(page);
  await page.locator("body").press("Shift+?");
  const sheet = page.getByRole("dialog", { name: "Keyboard shortcuts" });
  await expect(sheet).toBeVisible();
  await settle(page, 400);
  await shoot(page, "kit-shortcuts");
  // Every row says what its keys do.
  await expect(sheet.locator("dt").filter({ hasNotText: /\S/ })).toHaveCount(0);
  expect(await serious(new AxeBuilder({ page }).include(".k-sheet-keys"))).toEqual([]);
});

test("Escape closes the menu that is open", async ({ page }) => {
  await page.goto(app.at);
  await settle(page);
  // What is chosen in the app stays chosen, and its command for Escape must leave the key to the menu. Any menu will do.
  await page.keyboard.press("ControlOrMeta+a");
  await page.evaluate(() => {
    const menu = Object.assign(document.createElement("div"), { popover: "auto", id: "open-menu", textContent: "Menu" });
    document.body.append(menu);
    menu.showPopover();
  });
  await expect(page.locator("#open-menu")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.locator("#open-menu")).toBeHidden();
});

for (const kind of Object.keys(app.takes ?? {}) as Kind[]) {
  test(`takes a file of the kind "${kind}" from another app`, async ({ page, context, baseURL }) => {
    const sender = id === "seedmill" ? "cleansheet" : "seedmill";
    const target = new URL(app.at, baseURL).href;
    // Any page on the sender's address will do: the receiver only checks where it comes from.
    await page.goto(new URL("/privacy/", baseURL).href.replace(`//${new URL(target).hostname}`, `//${sender}.localhost`));
    const sample = samples[kind]();
    const [opened] = await Promise.all([
      context.waitForEvent("page"),
      page.evaluate(
        ({ address, from, name, type, data }) => {
          const token = crypto.randomUUID();
          const file = new File([Uint8Array.from(atob(data), (letter) => letter.charCodeAt(0))], name, { type });
          const tab = window.open(`${address}?receive=${from}.${token}`, "_blank");
          window.addEventListener("message", (event) => {
            if (event.source !== tab || event.data?.token !== token) return;
            if (event.data.loadout === "ready") tab?.postMessage({ loadout: "files", token, files: [file] }, new URL(address).origin);
            if (event.data.loadout === "done") document.title = "handed over";
          });
        },
        { address: target, from: sender, name: sample.name, type: sample.mimeType, data: sample.buffer.toString("base64") },
      ),
    ]);
    const problems = watch(opened);
    await expect(page).toHaveTitle("handed over", { timeout: 20_000 });
    await settle(opened, 1500);
    expect(new URL(opened.url()).searchParams.has("receive")).toBe(false);
    await shoot(opened, `received-${kind}`);
    expect(problems).toEqual([]);
  });
}

test("takes over the theme of the app the visitor came from", async ({ page }) => {
  for (const theme of ["dark", "light"]) {
    await page.goto(`/?theme=${theme}`);
    await expect.poll(() => page.evaluate(() => document.documentElement.classList.contains("dark"))).toBe(theme === "dark");
    expect(new URL(page.url()).search).toBe("");
  }
});

const picked = () => localStorage.getItem("loadout.language");

test.describe("for somebody whose browser speaks Arabic", () => {
  test.use({ locale: "ar-EG" });

  test("opens in Arabic, and is never seen in English", async ({ page }) => {
    await page.addInitScript(() => {
      // Only the words may bring the page into sight here, not the time that has passed.
      const later = window.setTimeout;
      window.setTimeout = ((work: () => void, wait?: number) => later(work, wait === 800 ? 60_000 : wait)) as typeof window.setTimeout;
      new MutationObserver(() => {
        const { dataset, lang } = document.documentElement;
        if (dataset.arriving === undefined) dataset.seenIn ??= lang;
      }).observe(document, { subtree: true, attributes: true, attributeFilter: ["data-arriving"] });
    });
    await page.goto("/");
    await expect(page.locator("html")).toHaveAttribute("data-seen-in", "ar");
    await expect(page.locator("html")).toHaveAttribute("dir", "rtl");
    await expect(page.locator("body")).toHaveCSS("opacity", "1");
    // Nobody picked this language: whoever gets the address reads the page in their own.
    expect(new URL(page.url()).search).toBe("");
    expect(await page.evaluate(picked)).toBeNull();
    // English is a choice like any other.
    await page.locator(".ld-lang select:visible").first().selectOption("en");
    await expect(page.locator("html")).toHaveAttribute("lang", "en");
    await page.reload();
    await settle(page);
    await expect(page.locator("html")).toHaveAttribute("lang", "en");
    await expect(page.locator("html")).toHaveAttribute("dir", "ltr");
  });

  test("shows itself while its scripts are still on the way", async ({ page }) => {
    let send = () => {};
    const held = new Promise<void>((resolve) => {
      send = resolve;
    });
    await page.route("**/_next/static/**/*.js", async (route) => {
      await held;
      await route.continue();
    });
    const words = page.waitForRequest("**/locales/ar.json*");
    await page.goto("/", { waitUntil: "commit" });
    await words;
    await expect(page.locator("html")).toHaveAttribute("dir", "rtl");
    await expect(page.locator("body")).toHaveCSS("opacity", "1");
    await expect(page.locator("html")).toHaveAttribute("lang", "en");
    send();
    await expect(page.locator("html")).toHaveAttribute("lang", "ar");
  });
});

test("keeps the language somebody picked when its words do not come", async ({ page }) => {
  await page.route("**/locales/de.json*", (route) => route.abort());
  await page.goto("/?lang=de");
  const notice = page.locator("#ld-failure");
  await expect(notice).toBeVisible();
  await expect(page.locator("html")).toHaveAttribute("lang", "en");
  expect(await page.evaluate(picked)).toBe("de");
  await page.unroute("**/locales/de.json*");
  await notice.getByRole("button").first().click();
  await expect(page.locator("html")).toHaveAttribute("lang", "de");
  await expect(notice).toBeHidden();

  // Somebody who leaves before the words are there still reads German on the next page.
  await page.route("**/locales/de.json*", () => {});
  await page.goto("/?lang=de");
  await page.goto("/privacy/");
  expect(await page.evaluate(picked)).toBe("de");
});

test("a typeface is only stood in for where it has the letters itself", async ({ page }) => {
  // The stand-in is Arial at the width of the typeface. For letters that will never come it is too large: see scripts/offline.mjs.
  await page.goto("/");
  await settle(page);
  const wrong = await page.evaluate(() => {
    const bare = (name: string) => name.replace(/["']/g, "");
    const faces = [...document.fonts];
    return faces
      .filter((face) => bare(face.family).endsWith(" Fallback") && face.unicodeRange === "U+0-10FFFF")
      .map((face) => bare(face.family).replace(/ Fallback$/, ""))
      .filter((name) => faces.some((face) => bare(face.family) === name) && faces.every((face) => bare(face.family) !== name || face.unicodeRange !== "U+0-10FFFF"));
  });
  expect(wrong).toEqual([]);
});

test("can be installed", async ({ page }) => {
  await page.goto("/");
  const address = await page.locator('link[rel="manifest"]').getAttribute("href");
  const found = await page.evaluate(async (href) => {
    const manifest = await (await fetch(href as string)).json();
    const icons = await Promise.all(manifest.icons.map(async (icon: { src: string }) => [icon.src, (await fetch(icon.src)).ok]));
    return { manifest, icons };
  }, address);
  expect(found.manifest.start_url).toBe(app.at);
  expect(found.icons.filter(([, ok]: [string, boolean]) => !ok)).toEqual([]);
  expect(found.manifest.icons.some((icon: { purpose?: string }) => icon.purpose === "maskable")).toBe(true);
});

test.describe("without a connection", () => {
  test.use({ serviceWorkers: "allow" });
  // The bundler writes what a worker has to load behind the "#" of its address.
  test("a worker keeps its whole address", async ({ page }) => {
    test.skip(Boolean(process.env.BASE_URL), "only the test server knows this worker");
    await page.goto(app.at);
    await page.waitForFunction(() => document.documentElement.dataset.offline === "ready", undefined, { timeout: 50_000 });
    const seen = await page.evaluate(async () => {
      const ask = () =>
        new Promise<string>((done) => {
          const worker = new Worker("/_next/static/where-am-i.js#params=1");
          worker.onmessage = (event) => done(new URL(event.data).hash);
          worker.onerror = () => done("did not start");
        });
      // The service worker keeps the app by plain addresses, without anything behind them.
      await fetch("/_next/static/where-am-i.js");
      while (!(await caches.match("/_next/static/where-am-i.js"))) await new Promise((next) => setTimeout(next, 50));
      return { controlled: Boolean(navigator.serviceWorker.controller), kept: await ask() };
    });
    expect(seen).toEqual({ controlled: true, kept: "#params=1" });
  });
  test("opens again", async ({ page, context }) => {
    await page.goto(app.at);
    await page.waitForFunction(() => document.documentElement.dataset.offline === "ready", undefined, { timeout: 50_000 });
    await context.setOffline(true);
    const problems = watch(page);
    for (const address of [app.at, "/", "/privacy/"]) {
      await page.goto(address);
      await expect(page.locator("h1")).toHaveCount(1);
    }
    expect(problems.filter((problem) => problem.startsWith("error:"))).toEqual([]);
  });
  test("goes on to the next page without loading it anew", async ({ page, context }) => {
    test.setTimeout(120_000);
    await page.goto(app.at);
    await page.waitForFunction(() => document.documentElement.dataset.offline === "ready", undefined, { timeout: 50_000 });
    // The worker also keeps what the browser happens to ask for while there is a connection, such as the data of pages
    // whose links have been on the screen. Here it has nothing but what it is told to keep.
    await page.evaluate(async () => {
      const told = await (await fetch("/sw.js")).text();
      for (const name of await caches.keys()) {
        const cache = await caches.open(name);
        for (const { url } of await cache.keys()) if (!told.includes(JSON.stringify(new URL(url).pathname))) await cache.delete(url);
      }
    });
    /** Follows a link of the start page. Is what only this visit knows still there? */
    const stays = async (step: string) => {
      await page.goto("/");
      await settle(page);
      await page.evaluate((href) => {
        Object.assign(window, { stayed: true });
        document.querySelector<HTMLAnchorElement>(`a[href="${href}"]`)?.click();
      }, step);
      await page.waitForURL((url) => url.pathname === step);
      return page.evaluate(() => "stayed" in window);
    };
    await context.setOffline(true);
    await page.goto("/");
    await settle(page);
    const steps = await page.evaluate(() => [...new Set([...document.querySelectorAll("a[href]")].map((link) => link.getAttribute("href") ?? ""))].filter((href) => /^\/[\w/-]+\/$/.test(href)).slice(0, 5));
    const anew: string[] = [];
    for (const step of steps) if (!(await stays(step))) anew.push(step);
    // A plain link loads its page from the start with a connection, too.
    await context.setOffline(false);
    const lost: string[] = [];
    for (const step of anew) if (await stays(step)) lost.push(step);
    expect({ steps: steps.length > 0, lost }).toEqual({ steps: true, lost: [] });
  });
});
