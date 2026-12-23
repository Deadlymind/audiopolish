// What people leave in one design and look for in the other. Runs with both designs behind the real web server.
// The classic design stores the language and light or dark, and nothing else. A recording lives there as long as its page.
import { expect, type Page, test } from "@playwright/test";
import { button, listen, open, press, shows, stored } from "./both/steps";
import { wav } from "./samples";

const interview = { ...wav(4), name: "interview.wav" };
const language = (page: Page) => page.locator("header .ld-lang:not(.ld-design) select");
/** Everything in localStorage, also the two names that both designs share. */
const kept = (page: Page): Promise<Record<string, string>> => page.evaluate(() => Object.fromEntries(Object.entries(localStorage)));

/** Opens the recording in the classic editor and leaves its first second out. */
async function workThere(page: Page): Promise<void> {
  await expect(async () => {
    await page.locator('input[type="file"]').setInputFiles(interview);
    await expect(page.locator(".cut-bar")).toContainText("interview.wav", { timeout: 2000 });
  }).toPass();
  await page.getByLabel("Start (s)").fill("1");
  await page.getByLabel("Start (s)").press("Enter");
  await expect(page.locator(".ap-length strong")).toHaveText("3 s");
}
/** The knob, the name and the length of the recording in the new editor, in any language. */
const knob = (page: Page) => page.locator(".front .knob input");
const title = (page: Page) => page.getByRole("heading", { level: 1 });
const length = (page: Page) => page.locator(".cell.sum strong");
/** Opens the recording in the new editor and turns the knob all the way. */
async function workHere(page: Page): Promise<void> {
  await expect(page.locator(".modules:not([inert])")).toBeVisible({ timeout: 15_000 });
  await page.locator('input[type="file"]').setInputFiles(interview);
  await expect(title(page)).toHaveText("interview.wav");
  await expect(length(page)).toHaveText("0:04.000");
  await knob(page).focus();
  await page.keyboard.press("End");
  await expect(knob(page)).toHaveValue("100");
}
async function stillHere(page: Page): Promise<void> {
  await expect(page.locator(".modules:not([inert])")).toBeVisible({ timeout: 15_000 });
  await expect(title(page)).toHaveText("interview.wav");
  await expect(length(page)).toHaveText("0:04.000");
  await expect(knob(page)).toHaveValue("100");
}

test("the classic design finds the language and the theme as it left them, and has stored nothing else", async ({ page }) => {
  const faults = listen(page);
  const html = page.locator("html");
  await open(page, "/editor/", "classic");
  // Work, a preset, a slider, a list, a tick and a name of its own: none of it is stored.
  await workThere(page);
  await page.getByRole("button", { name: "Voice", exact: true }).click();
  await page.getByRole("slider", { name: "Noise gate" }).fill("-40");
  await page.getByLabel("High cut").selectOption("7500");
  await page.getByLabel("Reverse selection").check();
  await page.getByLabel("File name").fill("second take");
  await page.getByRole("button", { name: "Toggle theme" }).click();
  await language(page).selectOption("fr");
  await expect(html).toHaveAttribute("lang", "fr");
  const left = { "loadout.language": "fr", theme: "dark" };
  expect(await kept(page)).toEqual(left);
  expect(await stored(page)).toEqual({});
  expect(await page.evaluate(async () => (await indexedDB.databases()).length)).toBe(0);

  // A whole trip through the new design: open a recording, come back to it, clear it away.
  await open(page, "/editor/", "new");
  await expect(html).toHaveAttribute("lang", "fr");
  await expect(html).toHaveClass(/\bdark\b/);
  // Only the new design has this page, so only its own dictionary has the word.
  await expect(page.locator('.pages a[href="/batch/"]')).toHaveText("Plusieurs fichiers");
  await workHere(page);
  await page.reload();
  await stillHere(page);
  expect(await kept(page)).toMatchObject(left);
  await open(page, "/privacy/", "new");
  await page.locator(".clearing button").click();
  await expect(page.locator(".clearing p")).not.toBeEmpty();
  expect(await kept(page)).toMatchObject(left);

  await open(page, "/editor/", "classic");
  await expect(html).toHaveAttribute("lang", "fr");
  await expect(html).toHaveClass(/\bdark\b/);
  expect(await kept(page)).toMatchObject(left);

  // Both designs mean the same by these two entries: what is chosen in the new one counts here, too.
  await press(page, "classic");
  await page.locator(".top .tools button:has(.moon)").click();
  await language(page).selectOption("de");
  await expect(html).toHaveAttribute("lang", "de");
  await press(page, "new");
  await expect(html).toHaveAttribute("lang", "de");
  await expect(html).not.toHaveClass(/\bdark\b/);
  expect(await kept(page)).toMatchObject({ "loadout.language": "de", theme: "light" });
  expect(faults).toEqual([]);
});

test("a recording in the new design is still there after a visit to the classic one", async ({ page }) => {
  const faults = listen(page);
  await open(page, "/editor/", "new");
  await workHere(page);
  // Straight on to the other design, without waiting until it is saved.
  await press(page, "new");
  await expect(page.getByText("Amber keys · Sample")).toBeVisible();
  await workThere(page);
  // The button would open a second tab now. Whoever uses the address leaves the recording behind.
  await open(page, "/editor/", "new");
  await stillHere(page);
  expect(faults).toEqual([]);
});

test("a recording stays open in the classic design, and the new one opens beside it", async ({ page, context }) => {
  await open(page, "/editor/", "classic");
  // It does not store the recording, so the button must not lead away from the page.
  await workThere(page);
  await page.reload();
  await expect(page.getByText("Amber keys · Sample")).toBeVisible();
  await expect(page.getByText("interview.wav")).toHaveCount(0);

  await workThere(page);
  const opened = context.waitForEvent("page");
  await button(page, "classic").filter({ visible: true }).first().click();
  const beside = await opened;
  await shows(beside, "new");
  expect(new URL(beside.url()).pathname).toBe("/editor/");
  await expect(length(beside)).toHaveText("0:08.600");
  await shows(page, "classic");
  await expect(page.locator(".cut-bar")).toContainText("interview.wav");
  await expect(page.locator(".ap-length strong")).toHaveText("3 s");
});
