// Steps for tests with both designs of the app: both.spec.ts here, and classic.spec.ts of the app one folder up.
import { type BrowserContext, expect, type Page } from "@playwright/test";

export type Design = "classic" | "new";
export const home = process.env.SITE_URL ?? "";
export const other = (design: Design): Design => (design === "new" ? "classic" : "new");

/** The button that changes the design, as the design `here` shows it. */
export const button = (page: Page, here: Design) => page.locator(`[data-design="${other(here)}"]`);
export const shows = (page: Page, design: Design) => expect(button(page, design).first(), `the ${design} design`).toBeAttached();
export const cookie = async (context: BrowserContext, address = home) => (await context.cookies(address)).filter(({ name }) => name === "loadout-look");

/** Presses the button. In the new design it stands in the menu on a phone. */
export async function press(page: Page, here: Design): Promise<void> {
  await shows(page, here);
  const seen = button(page, here).filter({ visible: true }).first();
  if (!(await seen.isVisible())) await page.getByRole("button", { name: /^menu$|^pages$|open menu/i }).first().click();
  await seen.click();
  await shows(page, other(here));
  // The picture change is over, and nothing of it is left for the next page.
  await expect(page.locator("style[data-design-change]")).toHaveCount(0);
}

/** Opens a page in one of the designs by its address, as a press on the button would. Open work is left behind. */
export async function open(page: Page, route: string, design: Design): Promise<void> {
  await page.goto(`${route}${route.includes("?") ? "&" : "?"}look=${design === "new" ? "new-kept" : "classic"}`);
  await shows(page, design);
}

/** Everything that went wrong on a page, for the end of a test. */
export function listen(page: Page): string[] {
  const faults: string[] = [];
  page.on("pageerror", (error) => faults.push(error.message));
  page.on("console", (message) => {
    if (message.type() === "error") faults.push(message.text());
  });
  page.on("response", (response) => {
    if (response.status() >= 400) faults.push(`${response.status()} ${response.url()}`);
  });
  return faults;
}

/** What the browser keeps for this address, apart from the names that begin with "loadout" and the theme. */
export const stored = (page: Page): Promise<Record<string, string>> =>
  page.evaluate(async () => {
    const mine = (name: string) => !/^loadout/.test(name) && name !== "theme";
    const all: Record<string, string> = {};
    for (const [place, storage] of [["local", localStorage], ["session", sessionStorage]] as const) for (const name of Object.keys(storage).filter(mine)) all[`${place} ${name}`] = storage.getItem(name) ?? "";
    const wait = <T>(request: IDBRequest<T>) =>
      new Promise<T>((resolve, reject) => {
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error);
      });
    for (const { name = "" } of (await indexedDB.databases()).filter(({ name = "" }) => mine(name))) {
      const db = await wait(indexedDB.open(name));
      for (const table of db.objectStoreNames) {
        const entries = await wait(db.transaction(table).objectStore(table).getAll());
        all[`database ${name} ${table}`] = JSON.stringify(entries, (_, value) => (value instanceof Blob ? `${value.type} ${value.size}` : value));
      }
      db.close();
    }
    return all;
  });
