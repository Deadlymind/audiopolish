// The journeys of a visitor: turn the knob, open the sample in the editor, cut,
// undo, export, come back later. Files are taken apart again to see what is in them.
import { readdirSync, readFileSync } from "node:fs";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import path from "node:path";
import { crc32 } from "node:zlib";
import AxeBuilder from "@axe-core/playwright";
import { expect, type Page, test } from "@playwright/test";
import { LoudnessMeter } from "../src/audio/loudness";
import { mp4Aac } from "../src/audio/mp4";
import { type PCM, silence } from "../src/audio/pcm";
import { readWavHeader, readWavSamples } from "../src/audio/wav";
import { type Sample, samples, wav } from "./samples";
import { covered, overflow, settle, shoot, sizes, watch } from "./site";

const knob = (page: Page) => page.getByRole("slider", { name: "Polish", exact: true });
const meter = (page: Page, name: string) => page.getByRole("meter", { name });
const button = (page: Page, name: string) => page.getByRole("button", { name, exact: true });
/** The length of the result, as the editor shows it. */
const length = (page: Page) => page.locator(".cell.sum strong");
/** Seconds on the clock of the editor. */
const heard = async (page: Page) => Number(((await page.locator(".clock .time > span").textContent()) ?? "").split(":")[1]);
/** The recordings of the pile that have been measured, and the results that can be listened to. */
const measured = (page: Page) => page.locator(".pile li[data-state=ready]");
const results = (page: Page) => page.locator(".pile button[data-side=result]");
/** The key that plays one of the two versions. Its name ends with the loudness. */
const listenTo = (page: Page, side: "original" | "result", name: string) => page.getByRole("button", { name: `Listen to the ${side} of ${name}` });

/** The same sound on both sides, one of them upside down. Mixed together nothing is left of it. */
function upsideDown(): Sample {
  const file = wav(2, 2);
  for (let at = 46; at < file.buffer.length; at += 4) file.buffer.writeInt16LE(-file.buffer.readInt16LE(at), at);
  return { ...file, name: "two microphones.wav" };
}

/** Opens the editor and waits until its engine has the sample. It is in sight before that. */
async function openEditor(page: Page): Promise<void> {
  await page.goto("/editor/");
  await expect(page.locator(".modules:not([inert])")).toBeVisible({ timeout: 15_000 });
  await expect(length(page)).toHaveText("0:08.600");
  await expect(meter(page, "Loudness")).toHaveAttribute("aria-valuetext", /^−\d+\.\d LUFS$/);
}
const pickFile = (page: Page, files: Parameters<ReturnType<Page["locator"]>["setInputFiles"]>[0]) => page.locator('input[type="file"]').setInputFiles(files);

/** Clicks something that saves a file, and gives its name and content. */
async function saved(page: Page, click: () => Promise<void>): Promise<{ name: string; bytes: Buffer }> {
  const [download] = await Promise.all([page.waitForEvent("download"), click()]);
  return { name: download.suggestedFilename(), bytes: readFileSync(await download.path()) };
}
function unpack(bytes: Buffer): PCM & { bits: number } {
  const copy = Uint8Array.from(bytes);
  const header = readWavHeader(copy, copy.length);
  if (!header) throw new Error("This is no WAV file.");
  const channels = silence(header.channels, (header.size * 8) / header.channels / header.bits);
  readWavSamples(copy.subarray(header.start, header.start + header.size), header, channels, 0);
  return { rate: header.rate, channels, bits: header.bits };
}
function loudnessOf({ rate, channels }: PCM): number {
  const meters = new LoudnessMeter(rate, channels.length);
  meters.push(channels);
  return meters.integrated;
}
/** Mean level of a stretch in dBFS. */
function levelOf({ rate, channels: [samples] }: PCM, from: number, to: number): number {
  const part = samples.subarray(Math.round(from * rate), Math.round(to * rate));
  return 10 * Math.log10(part.reduce((sum, value) => sum + value * value, 0) / part.length + 1e-15);
}
/** What the browser itself makes of a file: the proof that other programs can read it. */
const decoded = (page: Page, bytes: Uint8Array) =>
  page.evaluate(async (text) => {
    const buffer = await new OfflineAudioContext(2, 1, 48_000).decodeAudioData(Uint8Array.from(atob(text), (letter) => letter.charCodeAt(0)).buffer);
    const samples = buffer.getChannelData(0);
    let highest = 0;
    for (const value of samples) highest = Math.max(highest, Math.abs(value));
    return { seconds: buffer.duration, channels: buffer.numberOfChannels, highest };
  }, Buffer.from(bytes).toString("base64"));

const serious = async (builder: AxeBuilder) => {
  const { violations } = await builder.withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"]).analyze();
  return violations.filter(({ impact }) => impact === "serious" || impact === "critical").map(({ id, nodes }) => `${id}: ${nodes.slice(0, 3).map((node) => `${node.target.join(" ")} ${node.any[0]?.message ?? ""}`).join(" | ")}`);
};

/** Drags across the window from one part of its width to another. */
async function drag(page: Page, from: number, to: number, height = 0.62): Promise<void> {
  const box = await page.locator(".screen").boundingBox();
  if (!box) throw new Error("There is no window.");
  const y = box.y + box.height * height;
  await page.mouse.move(box.x + box.width * from, y);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width * ((from + to) / 2), y, { steps: 4 });
  await page.mouse.move(box.x + box.width * to, y, { steps: 4 });
  await page.mouse.up();
}

test.describe("the unit on the home page", () => {
  test("is turned with the keyboard and hands its settings to the editor", async ({ page }) => {
    const problems = watch(page);
    await page.setViewportSize(sizes.desktop);
    await page.goto("/");
    // It turns by itself once, then it is the visitor's.
    await expect(knob(page)).toHaveValue("70", { timeout: 20_000 });
    await expect(page.getByText("Hum gone")).toBeVisible();
    // The picture at the top of the README.
    await shoot(page, "audiopolish-front");
    await knob(page).focus();
    await page.keyboard.press("End");
    await expect(knob(page)).toHaveValue("100");
    await expect(meter(page, "Loudness")).toHaveAttribute("aria-valuetext", "−19.0 LUFS");
    await expect(page.getByText("Hiss gone")).toBeVisible();
    await expect(page.getByText("Click gone")).toBeVisible();
    await expect(meter(page, "Noise")).toHaveAttribute("aria-valuetext", /^−7\d\.\d LUFS$/);
    await shoot(page, "audiopolish-knob-at-100");
    await page.keyboard.press("Home");
    await expect(meter(page, "Loudness")).toHaveAttribute("aria-valuetext", "−31.2 LUFS");
    await expect(page.locator(".fault").first()).toHaveText("Hum");
    for (let step = 0; step < 4; step += 1) await page.keyboard.press("PageUp");
    const amount = await knob(page).inputValue();
    expect(Number(amount)).toBeGreaterThan(20);
    await page.getByRole("link", { name: "Open it in the editor" }).click();
    await page.waitForURL("**/editor/");
    await expect(knob(page)).toHaveValue(amount);
    expect(problems).toEqual([]);
  });

  test("turns with the finger or the mouse that holds it", async ({ page }) => {
    await page.goto("/");
    await expect(knob(page)).toHaveValue("70", { timeout: 20_000 });
    const box = await page.locator(".hero .knob").boundingBox();
    if (!box) throw new Error("There is no knob.");
    const at = (degrees: number) => {
      const angle = (degrees * Math.PI) / 180;
      return [box.x + box.width / 2 + Math.sin(angle) * box.width * 0.3, box.y + box.height / 2 - Math.cos(angle) * box.width * 0.3] as const;
    };
    await page.mouse.move(...at(0));
    await page.mouse.down();
    for (const degrees of [-20, -40, -60, -81]) await page.mouse.move(...at(degrees));
    await page.mouse.up();
    // A turn of 81 of its 270 degrees is 30 percent.
    await expect(knob(page)).toHaveValue("40");
    // A click on a number goes there.
    const angle = (54 * Math.PI) / 180;
    await page.mouse.click(box.x + box.width * (0.5 + Math.sin(angle) * 0.46), box.y + box.height * (0.5 - Math.cos(angle) * 0.46));
    await expect(knob(page)).toHaveValue(/^(69|70|71)$/);
    // Straight up is more, on the right side as well, and with Shift only a little more.
    await page.mouse.move(box.x + box.width * 0.72, box.y + box.height * 0.5);
    await page.mouse.down();
    await page.mouse.move(box.x + box.width * 0.72, box.y + box.height * 0.4, { steps: 5 });
    await page.mouse.up();
    const more = Number(await knob(page).inputValue());
    expect(more).toBeGreaterThan(76);
    expect(more).toBeLessThan(84);
    await page.keyboard.down("Shift");
    await page.mouse.move(box.x + box.width * 0.5, box.y + box.height * 0.5);
    await page.mouse.down();
    await page.mouse.move(box.x + box.width * 0.5, box.y + box.height * 0.4, { steps: 5 });
    await page.mouse.up();
    await page.keyboard.up("Shift");
    expect(Number(await knob(page).inputValue()) - more).toBeGreaterThan(0);
    expect(Number(await knob(page).inputValue()) - more).toBeLessThan(4);
  });

  test("changes with every module, target and pause below it", async ({ page }) => {
    const problems = watch(page);
    await page.goto("/");
    await expect(knob(page)).toHaveValue("70", { timeout: 20_000 });
    const loudness = meter(page, "Loudness");
    // The sample has one channel: 3 LU less than for a stereo file.
    await button(page, "Broadcast −26 LUFS").click();
    await expect(loudness).toHaveAttribute("aria-valuetext", "−26.0 LUFS");
    await page.getByRole("slider", { name: "Target loudness" }).focus();
    await page.keyboard.press("ArrowUp");
    await expect(loudness).toHaveAttribute("aria-valuetext", "−25.5 LUFS");
    // The knob cleans and leaves the loudness that was chosen.
    await knob(page).press("End");
    await expect(page.getByText("Hiss gone")).toBeVisible();
    await expect(loudness).toHaveAttribute("aria-valuetext", "−25.5 LUFS");
    await page.getByRole("slider", { name: "Low cut" }).focus();
    await page.keyboard.press("PageUp");
    await expect(page.getByRole("spinbutton", { name: "Low cut" })).not.toHaveValue("61");
    await shoot(page, "audiopolish-chain-by-hand");
    const pause = page.getByRole("spinbutton", { name: "Longest pause" });
    await pause.fill("0.3");
    await pause.press("Enter");
    await expect(page.getByText(/^8\.6 s become [45]\.\d s\.$/)).toBeVisible();
    await shoot(page, "audiopolish-pauses");
    expect(problems).toEqual([]);
  });

  test("plays, and can be compared with the recording", async ({ page }) => {
    const problems = watch(page);
    await page.goto("/");
    await expect(knob(page)).toHaveValue("70", { timeout: 20_000 });
    await page.keyboard.press("Space");
    const place = page.getByRole("slider", { name: "Playback position" });
    await expect.poll(async () => Number(await place.inputValue()), { timeout: 15_000 }).toBeGreaterThan(0.4);
    await page.getByRole("switch", { name: "Bypass" }).click();
    await expect(meter(page, "Loudness")).toHaveAttribute("aria-valuetext", "−31.2 LUFS");
    await shoot(page, "audiopolish-playing-bypassed");
    await page.locator(".hero").getByRole("button", { name: "Pause" }).click();
    await page.waitForTimeout(300);
    const stood = Number(await place.inputValue());
    await page.waitForTimeout(400);
    expect(Number(await place.inputValue())).toBeCloseTo(stood, 1);
    expect(problems).toEqual([]);
  });

  test("shows the recorded sample before any script has run", async ({ browser, baseURL }) => {
    const page = await browser.newPage({ baseURL, javaScriptEnabled: false, viewport: sizes.desktop });
    await page.goto("/");
    await expect(page.locator(".recorded img")).toBeVisible();
    await expect(meter(page, "Loudness")).toHaveAttribute("aria-valuetext", "−31.2 LUFS");
    await shoot(page, "audiopolish-without-scripts");
    await page.close();
  });

  test("describes itself to search engines", async ({ page }) => {
    await page.goto("/");
    const data = JSON.parse((await page.locator('script[type="application/ld+json"]').textContent()) ?? "");
    expect(data).toMatchObject({ "@type": "WebApplication", name: "AudioPolish", url: "https://audiopolish.deadlymind.com" });
  });
});

test.describe("the editor", () => {
  test("shows the sample and its figures before the engine answers", async ({ page }) => {
    const problems = watch(page);
    // A worker that never says a word: whatever is in sight came with the page.
    await page.addInitScript(() => {
      window.Worker = class extends EventTarget {
        postMessage() {}
        terminate() {}
      } as unknown as typeof Worker;
    });
    await page.goto("/editor/");
    await settle(page, 700);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("One, two, with a bad microphone");
    await expect(length(page)).toHaveText("0:08.600");
    await expect(meter(page, "Loudness")).toHaveAttribute("aria-valuetext", "−19.0 LUFS");
    const orange = await page.locator(".screen canvas").evaluate((canvas: HTMLCanvasElement) => {
      const pixels = canvas.getContext("2d")?.getImageData(0, 0, canvas.width, canvas.height).data ?? [];
      let count = 0;
      for (let at = 0; at < pixels.length; at += 4) if (pixels[at] > 220 && pixels[at + 2] < 90) count += 1;
      return count;
    });
    expect(orange).toBeGreaterThan(2000);
    await expect(button(page, "Download WAV")).toBeDisabled();
    await shoot(page, "audiopolish-before-the-engine");
    expect(problems).toEqual([]);
  });

  test("trims, undoes, exports and finds its work again", async ({ page }) => {
    const problems = watch(page);
    await openEditor(page);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("One, two, with a bad microphone");
    await expect(button(page, "Undo")).toBeDisabled();
    await button(page, "Trim silence").click();
    await expect(length(page)).not.toHaveText("0:08.600");
    const trimmed = (await length(page).textContent()) ?? "";
    await button(page, "Undo").click();
    await expect(length(page)).toHaveText("0:08.600");
    await page.keyboard.press("ControlOrMeta+Shift+Z");
    await expect(length(page)).toHaveText(trimmed);

    await knob(page).focus();
    await page.keyboard.press("End");
    await expect(meter(page, "Loudness")).toHaveAttribute("aria-valuetext", "−19.0 LUFS");
    await shoot(page, "audiopolish-editor-trimmed");
    const file = await saved(page, () => button(page, "Download WAV").click());
    expect(file.name).toBe("one-two-polished.wav");
    const sound = unpack(file.bytes);
    expect(sound).toMatchObject({ rate: 44_100, bits: 24 });
    expect(sound.channels).toHaveLength(1);
    expect(sound.channels[0].length / 44_100).toBeCloseTo(Number(trimmed.split(":")[1]), 2);
    expect(Math.abs(loudnessOf(sound) + 19)).toBeLessThan(0.1);
    // Between the second and the third sentence only noise was recorded, at −39 dBFS.
    const start = Number(((await page.locator(".cell input").first().inputValue()) ?? "").split(":")[1]);
    expect(levelOf(sound, 4.8 - start, 5.6 - start)).toBeLessThan(-60);
    await expect(page.getByText(/^Last file written with −19\.0 LUFS, −\d\.\d dBTP$/)).toBeVisible();

    await expect(page.getByText("Kept in this browser")).toBeVisible();
    await page.waitForTimeout(900);
    await page.reload();
    await expect(length(page)).toHaveText(trimmed);
    await expect(knob(page)).toHaveValue("100");
    expect(problems).toEqual([]);
  });

  test("marks a part, cuts it out, puts it back and learns the noise from it", async ({ page }) => {
    const problems = watch(page);
    await openEditor(page);
    // Without a marked part the keys say what they wait for.
    await button(page, "Cut it out").click({ force: true });
    await expect(page.getByText("Mark a part first.")).toBeVisible();
    await expect(length(page)).toHaveText("0:08.600");
    const room = await page.locator(".screen").boundingBox();
    await drag(page, 0.55, 0.65);
    await expect(page.getByRole("group", { name: "Marked part" })).toBeVisible();
    // The advice has been followed, so it goes.
    await expect(page.getByText("Mark a part first.")).toBeHidden();
    // Nothing moves under the hand that marks.
    expect(await page.locator(".screen").boundingBox()).toEqual(room);
    await shoot(page, "audiopolish-marked");
    expect(await serious(new AxeBuilder({ page }).include(".bench"))).toEqual([]);
    await button(page, "Cut it out").click();
    await expect(length(page)).toHaveText(/^0:07\.7/);
    await shoot(page, "audiopolish-cut");
    // A click on the hole marks it again.
    const box = await page.locator(".screen").boundingBox();
    if (!box) throw new Error("There is no window.");
    await page.mouse.click(box.x + box.width * 0.6, box.y + box.height * 0.6);
    await button(page, "Put it back").click();
    await expect(length(page)).toHaveText("0:08.600");

    await drag(page, 0.56, 0.66);
    await button(page, "Learn the noise here").click();
    await expect(page.getByText(/^Learned from 0:04\.[78] to 0:05\.[67]\./)).toBeVisible();
    await drag(page, 0.12, 0.27);
    await button(page, "Keep only this").click();
    await expect(length(page)).toHaveText(/^0:01\.(2|30)/);
    await button(page, "Whole length again").click();
    await expect(length(page)).toHaveText("0:08.600");

    // The same with keys only: mark everything, and the last bit cannot be thrown away.
    await page.locator("body").press("ControlOrMeta+a");
    await expect(page.getByRole("group", { name: "Marked part" })).toBeVisible();
    await page.keyboard.press("Delete");
    await expect(page.getByText("That would be everything.")).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(page.getByRole("group", { name: "Marked part" })).toBeHidden();
    expect(problems).toEqual([]);
  });

  test("is moved by its handles with the arrow keys", async ({ page }) => {
    await openEditor(page);
    const start = page.getByRole("slider", { name: "Start", exact: true });
    await start.focus();
    await page.keyboard.press("PageUp");
    await expect(length(page)).toHaveText("0:07.600");
    await page.keyboard.press("Shift+ArrowLeft");
    await expect(length(page)).toHaveText("0:07.700");
    const fade = page.getByRole("spinbutton", { name: "Fade out" });
    await fade.fill("1,5");
    await fade.press("Enter");
    await expect(fade).toHaveValue("1.50");
    await expect(page.getByRole("slider", { name: "Fade out" })).toHaveAttribute("aria-valuetext", "1.50 s");
    // Nonsense changes nothing, and too much becomes the most there is.
    await fade.fill("much");
    await fade.press("Enter");
    await expect(fade).toHaveValue("1.50");
    await fade.fill("9999");
    await fade.press("Enter");
    await expect(fade).toHaveValue("7.70");
    await page.getByRole("heading", { level: 1 }).click();
    await page.keyboard.press("ControlOrMeta+z");
    await expect(fade).not.toHaveValue("7.70");
    await expect(length(page)).toHaveText("0:07.700");
  });

  test("shows the frequencies, zooms and moves along", async ({ page }) => {
    const problems = watch(page);
    await openEditor(page);
    await button(page, "Spectrogram").click();
    await expect(page.getByRole("img", { name: "The frequencies of the result over time" })).toBeVisible();
    await page.waitForTimeout(500);
    await shoot(page, "audiopolish-spectrogram");
    expect(await serious(new AxeBuilder({ page }).include(".bench"))).toEqual([]);
    await button(page, "Zoom in").click();
    await button(page, "Zoom in").click();
    const visible = page.getByRole("slider", { name: "Visible part" });
    await expect(visible).toBeVisible();
    const before = await visible.getAttribute("aria-valuetext");
    await visible.focus();
    await page.keyboard.press("PageUp");
    expect(await visible.getAttribute("aria-valuetext")).not.toBe(before);
    await page.waitForTimeout(400);
    await shoot(page, "audiopolish-zoomed");
    await button(page, "Waveform").click();
    for (let step = 0; step < 6; step += 1) await button(page, "Zoom in").click();
    await page.waitForTimeout(400);
    await shoot(page, "audiopolish-samples");
    await button(page, "Show the whole recording").click();
    await expect(visible).toBeHidden();
    expect(problems).toEqual([]);
  });

  test("plays the result, the original and what is removed", async ({ page }) => {
    const problems = watch(page);
    await openEditor(page);
    await page.locator("body").press("Space");
    await expect.poll(() => heard(page), { timeout: 15_000 }).toBeGreaterThan(0.5);
    await button(page, "What is removed").click();
    await button(page, "Original").click();
    await expect(page.getByRole("meter", { name: "Loudness" })).toHaveAttribute("aria-valuetext", "−31.2 LUFS");
    await shoot(page, "audiopolish-editor-playing");
    const before = await heard(page);
    await expect.poll(() => heard(page)).toBeGreaterThan(before);
    await button(page, "Stop").click();
    await expect.poll(() => heard(page)).toBe(0);
    expect(problems).toEqual([]);
  });

  test("stays in the marked part while the knob is turned", async ({ page }) => {
    const problems = watch(page);
    await openEditor(page);
    await drag(page, 0.2, 0.35);
    const edge = async (name: string) => Number((await page.getByRole("spinbutton", { name }).inputValue()).split(":")[1]);
    const [from, to] = [await edge("Start of the marked part"), await edge("End of the marked part")];
    expect(to - from).toBeGreaterThan(1);
    const loop = button(page, "Loop");
    const colour = () => loop.evaluate((key) => getComputedStyle(key).backgroundColor);
    const raised = await colour();
    await loop.click();
    await expect(loop).toHaveAttribute("aria-pressed", "true");
    // Held down it looks the same, whether the pointer is still on it or not.
    await page.waitForTimeout(300);
    const held = await colour();
    await page.mouse.move(2, 2);
    await page.waitForTimeout(300);
    expect(await colour()).toBe(held);
    expect(held).not.toBe(raised);
    await button(page, "Play").click();
    await expect.poll(() => heard(page), { timeout: 15_000 }).toBeGreaterThan(from + 0.1);
    await page.evaluate(() => {
      const clock = document.querySelector(".clock .time > span");
      const seen: number[] = [];
      Object.assign(window, { seen });
      const look = () => {
        seen.push(Number((clock?.textContent ?? "").split(":")[1]));
        requestAnimationFrame(look);
      };
      look();
    });
    await knob(page).focus();
    // Three times around, with a new setting every sixth of a second.
    for (let step = 0; step < 26; step += 1) {
      await page.keyboard.press(step % 2 ? "PageUp" : "PageDown");
      await page.waitForTimeout(160);
    }
    const seen = await page.evaluate(() => (window as unknown as { seen: number[] }).seen);
    expect(Math.min(...seen)).toBeGreaterThan(from - 0.11);
    expect(Math.max(...seen)).toBeLessThan(to + 0.11);
    // It went around, and more than once.
    expect(seen.filter((moment, index) => index > 0 && moment < seen[index - 1] - 0.5).length).toBeGreaterThan(1);
    expect(problems).toEqual([]);
  });

  test("keeps a loudness that was chosen, and says only what was done", async ({ page }) => {
    await openEditor(page);
    await expect(page.getByText(/1 click repaired\./)).toBeVisible();
    await button(page, "Streaming −17").click();
    await expect(meter(page, "Loudness")).toHaveAttribute("aria-valuetext", "−17.0 LUFS");
    await knob(page).press("End");
    await expect(page.locator("[data-panel=noise]").getByRole("slider", { name: "Reduction" })).toHaveValue("26");
    await expect(meter(page, "Loudness")).toHaveAttribute("aria-valuetext", "−17.0 LUFS");
    await expect(button(page, "Streaming −17")).toHaveAttribute("aria-pressed", "true");
    await button(page, "Let the knob set it").click();
    await expect(meter(page, "Loudness")).toHaveAttribute("aria-valuetext", "−19.0 LUFS");
    // Switched off, the noise module repairs nothing.
    await page.getByRole("switch", { name: "Noise", exact: true }).click();
    await expect(page.getByText(/click repaired\./)).toBeHidden();
    await shoot(page, "audiopolish-noise-off");
    // Without noise reduction and hum there is nothing to hear of what is removed.
    await page.getByRole("group", { name: "Mains hum" }).getByRole("button", { name: "Off" }).click();
    await button(page, "What is removed").click();
    await expect(page.getByText("Nothing is removed yet. Switch the noise module on.")).toBeVisible();
    await button(page, "Spectrogram").click();
    await expect(page.locator(".screen .empty")).toBeVisible();
    await shoot(page, "audiopolish-nothing-removed");
  });

  test("opens a file, says what is wrong with others, and forgets on request", async ({ page }) => {
    const problems = watch(page);
    await openEditor(page);
    await pickFile(page, { ...wav(3, 2, 48_000), name: "Rehearsal in the kitchen.wav" });
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Rehearsal in the kitchen.wav");
    await expect(page.getByText("Stereo, 48 kHz").first()).toBeVisible();
    // One's own recording stays as it is until the knob is turned.
    await expect(knob(page)).toHaveValue("0");
    await expect(length(page)).toHaveText("0:03.000");
    await shoot(page, "audiopolish-own-file");
    // The first step: a key that turns the knob, and one step back for it.
    await button(page, "Polish it").click();
    await expect(knob(page)).toHaveValue("70");
    await expect(knob(page)).toBeFocused();
    await expect(button(page, "Polish it")).toBeHidden();
    await button(page, "Undo").click();
    await expect(knob(page)).toHaveValue("0");
    await expect(button(page, "Polish it")).toBeVisible();

    await pickFile(page, { name: "notes.mp3", mimeType: "audio/mpeg", buffer: Buffer.from("This is a shopping list and no sound at all. ".repeat(40)) });
    const alert = page.locator(".notice[role=alert]");
    await expect(alert).toContainText("This browser cannot read notes.mp3.");
    await shoot(page, "audiopolish-unreadable");
    await alert.getByRole("button", { name: "Close" }).click();
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Rehearsal in the kitchen.wav");
    await pickFile(page, { ...wav(0.05), name: "blip.wav" });
    await expect(alert).toContainText("blip.wav is too short.");
    await alert.getByRole("button", { name: "Close" }).click();

    await expect(page.getByText("Kept in this browser")).toBeVisible();
    await page.waitForTimeout(900);
    // On the next visit the sample does not flash up first.
    await page.addInitScript(() => {
      const seen = new Set<string>();
      Object.assign(window, { seen });
      const look = () => {
        const title = document.querySelector("h1");
        if (title?.textContent && getComputedStyle(title).visibility === "visible") seen.add(title.textContent);
        requestAnimationFrame(look);
      };
      requestAnimationFrame(look);
    });
    await page.reload();
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Rehearsal in the kitchen.wav");
    await page.waitForTimeout(200);
    const titles = await page.evaluate(() => [...(window as unknown as { seen: Set<string> }).seen]);
    expect(titles).toContain("Rehearsal in the kitchen.wav");
    expect(titles).not.toContain("One, two, with a bad microphone");
    await page.goto("/privacy/");
    await button(page, "Clear saved work").click();
    await expect(page.getByText("Your work is no longer kept here.")).toBeVisible();
    await page.goto("/editor/");
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("One, two, with a bad microphone");
    // The attempts to read a shopping list are no mistakes of the page.
    expect(problems.filter((problem) => !/decod/i.test(problem))).toEqual([]);
  });

  test("uses one side where two would cancel each other out", async ({ page }) => {
    const problems = watch(page);
    await openEditor(page);
    await pickFile(page, upsideDown());
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("two microphones.wav");
    await button(page, "Polish it").click();
    await expect(knob(page)).toHaveValue("70");
    await expect(page.getByText("Only the left side is used: together the two sides cancel each other out.").first()).toBeVisible();
    await expect(meter(page, "Loudness")).toHaveAttribute("aria-valuetext", "−19.0 LUFS");
    await shoot(page, "audiopolish-one-side");
    const file = unpack((await saved(page, () => button(page, "Download WAV").click())).bytes);
    expect(file.channels).toHaveLength(1);
    expect(Math.abs(loudnessOf(file) + 19)).toBeLessThan(0.2);
    // A file without any sound gets a sentence of its own.
    const silent = wav(1);
    silent.buffer.fill(0, 44);
    await pickFile(page, { ...silent, name: "nothing.wav" });
    await expect(page.getByText("There is no sound in this recording.").first()).toBeVisible();
    // What was said about the file before is no longer true for this one.
    await expect(page.getByText(/^Last file written/)).toHaveCount(0);
    await expect(page.getByText("Saved two microphones-polished.wav")).toHaveCount(0);
    await shoot(page, "audiopolish-silence");
    expect(problems).toEqual([]);
  });

  test("goes back to the recording before", async ({ page }) => {
    await openEditor(page);
    await pickFile(page, samples.audio());
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("tone.wav");
    await button(page, "Open the sample with music").click();
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Amber keys");
    // The button is at the end of the page, what it opens is at the top.
    await expect(page.locator(".screen")).toBeInViewport();
    await shoot(page, "audiopolish-music");
    await page.getByRole("button", { name: "Back to tone.wav" }).click();
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("tone.wav");
  });

  test("writes files that other programs can read", async ({ page }) => {
    await openEditor(page);
    await button(page, "Open the sample with music").click();
    await expect(length(page)).toHaveText("0:12.000");
    const kinds = page.getByRole("group", { name: "File type" });
    await kinds.getByRole("button", { name: "FLAC" }).click();
    const flac = await saved(page, () => button(page, "Download FLAC").click());
    expect(flac.bytes.subarray(0, 4).toString()).toBe("fLaC");
    const first = await decoded(page, flac.bytes);
    expect(first).toMatchObject({ channels: 2 });
    expect(first.seconds).toBeCloseTo(12, 2);
    expect(first.highest).toBeGreaterThan(0.2);

    await kinds.getByRole("button", { name: "Opus" }).click();
    const opus = await saved(page, () => button(page, "Download Opus").click());
    expect(opus.name).toBe("amber-keys-polished.opus");
    expect(opus.bytes.length).toBeLessThan(flac.bytes.length / 3);
    const second = await decoded(page, opus.bytes);
    expect(second).toMatchObject({ channels: 2 });
    expect(second.seconds).toBeCloseTo(12, 1);
    expect(second.highest).toBeGreaterThan(0.2);
  });

  test("puts AAC frames into a file that browsers accept", async ({ page }) => {
    // This Chrome cannot encode AAC, but it can decode it: a frame of silence, forty times.
    await page.goto("/privacy/");
    const quiet = Uint8Array.from([0x21, 0x00, 0x49, 0x90, 0x02, 0x19, 0x00, 0x23, 0x80]);
    const parts = mp4Aac(Array.from({ length: 44 }, () => quiet), Uint8Array.from([0x11, 0x90]), 48_000, 2, 43_000, 128_000);
    const result = await decoded(page, Buffer.concat(parts));
    expect(result.channels).toBe(2);
    expect(result.seconds).toBeGreaterThan(0.85);
    expect(result.seconds).toBeLessThan(0.98);
  });
});

/** The window, the two meters and the knob are in sight together, without scrolling, and there is one key for playing. */
async function inSight(page: Page, name: string): Promise<void> {
  await openEditor(page);
  const dock = await page.locator(".dock").boundingBox();
  const room = dock ? dock.y : (page.viewportSize()?.height ?? 0);
  const parts = { window: page.locator(".screen"), loudness: meter(page, "Loudness"), peak: meter(page, "True peak"), knob: page.locator(".front .knob") };
  await shoot(page, `audiopolish-first-screen-${name}`);
  for (const [part, locator] of Object.entries(parts)) {
    const box = await locator.boundingBox();
    expect.soft(box?.y ?? -1, `${part}, ${name}`).toBeGreaterThanOrEqual(0);
    expect.soft((box?.y ?? 0) + (box?.height ?? 0), `${part}, ${name}`).toBeLessThanOrEqual(room);
  }
  await expect(page.locator(".play").filter({ visible: true })).toHaveCount(1);
}

test.describe("the first screen of the editor", () => {
  for (const [name, width, height] of [["desktop", 1440, 900], ["laptop", 1280, 720], ["tablet", 820, 1180]] as const) {
    test(`shows the wave, the meters and the knob at once at ${width} × ${height}`, async ({ page }) => {
      await page.setViewportSize({ width, height });
      await inSight(page, name);
      if (name !== "tablet") {
        const download = await button(page, "Download WAV").boundingBox();
        expect((download?.y ?? 0) + (download?.height ?? 0)).toBeLessThanOrEqual(height);
      }
    });
  }
});

test.describe("on a phone", () => {
  test.use({ viewport: sizes.phone, hasTouch: true, isMobile: true });

  test("lets everything on the home page be pressed on its own", async ({ page }) => {
    await page.goto("/");
    await expect(knob(page)).toHaveValue("70", { timeout: 20_000 });
    // The same order in every app of the collection, for the eye and for the keyboard.
    const tools = page.locator(".top .tools button").filter({ visible: true });
    expect(await tools.evaluateAll((keys) => keys.map((key) => key.getAttribute("aria-label")))).toEqual(["Toggle theme", "Menu", "All Loadout apps"]);
    for (const [name, loudness] of [["Broadcast", "−26"], ["Podcast", "−19"], ["Music streaming", "−17"]]) {
      const target = button(page, `${name} ${loudness} LUFS`);
      await target.tap();
      await expect(target).toHaveAttribute("aria-pressed", "true");
      await expect(meter(page, "Loudness")).toHaveAttribute("aria-valuetext", `${loudness}.0 LUFS`);
    }
    expect(await covered(page)).toEqual([]);
  });

  test("offers the other design at the end of the menu", async ({ page }) => {
    await page.goto("/");
    await expect(page.locator(".top [data-design]")).toBeHidden();
    await button(page, "Menu").tap();
    await expect(page.locator(".drawer").getByRole("link").last()).toHaveText("Classic design");
    await shoot(page, "audiopolish-phone-menu");
  });

  test("shows the wave, the meters and the knob before anything is scrolled", async ({ page }) => {
    await inSight(page, "phone");
    // All six modules can be chosen without moving the row of names.
    const names = page.getByRole("group", { name: "Modules" }).getByRole("button");
    await expect(names).toHaveCount(6);
    expect(await names.evaluateAll((keys) => keys.filter((key) => key.scrollWidth > key.clientWidth + 1 || key.getBoundingClientRect().right > innerWidth).map((key) => key.textContent))).toEqual([]);
    await pickFile(page, { ...wav(3, 2, 48_000), name: "Rehearsal in the kitchen.wav" });
    await expect(button(page, "Polish it")).toBeVisible();
    await shoot(page, "audiopolish-phone-own-file");
    await button(page, "Polish it").tap();
    await expect(knob(page)).toHaveValue("70");
  });

  test("edits, exports from the sheet and finds its work again", async ({ page }) => {
    const problems = watch(page);
    await openEditor(page);
    const tabs = page.getByRole("group", { name: "Modules" });
    await tabs.getByRole("button", { name: "Noise" }).click();
    await page.getByRole("spinbutton", { name: "Reduction" }).fill("30");
    await page.getByRole("spinbutton", { name: "Reduction" }).press("Enter");
    await expect(page.getByRole("slider", { name: "Reduction" })).toHaveValue("30");
    await shoot(page, "audiopolish-phone-noise");
    await tabs.getByRole("button", { name: "Length" }).click();
    await button(page, "Trim silence").tap();
    await expect(length(page)).not.toHaveText("0:08.600");
    const trimmed = (await length(page).textContent()) ?? "";
    await length(page).scrollIntoViewIfNeeded();
    await shoot(page, "audiopolish-phone-length");
    expect(await overflow(page)).toEqual([]);

    await button(page, "Export").tap();
    const sheet = page.getByRole("region", { name: "Export" });
    await expect(sheet).toBeVisible();
    await shoot(page, "audiopolish-phone-export");
    expect(await serious(new AxeBuilder({ page }).include(".export"))).toEqual([]);
    await sheet.getByRole("button", { name: "FLAC" }).tap();
    const file = await saved(page, () => sheet.getByRole("button", { name: "Download FLAC" }).tap());
    expect(file.bytes.subarray(0, 4).toString()).toBe("fLaC");
    await expect(sheet).toBeHidden();
    await shoot(page, "audiopolish-phone-saved");

    await page.waitForTimeout(900);
    await page.reload();
    await tabs.getByRole("button", { name: "Length" }).click();
    await expect(length(page)).toHaveText(trimmed);
    expect(problems).toEqual([]);
  });

  test("marks a part with a finger", async ({ page }) => {
    await openEditor(page);
    const room = await page.locator(".screen").boundingBox();
    await drag(page, 0.56, 0.7);
    await expect(page.getByRole("group", { name: "Marked part" })).toBeVisible();
    await expect(page.getByText("Kept in this browser")).toBeVisible();
    expect(await page.locator(".screen").boundingBox(), "nothing above the window grew").toEqual(room);
    await shoot(page, "audiopolish-phone-marked");
    expect(await overflow(page)).toEqual([]);
    expect(await serious(new AxeBuilder({ page }).include(".window"))).toEqual([]);
    await button(page, "Learn the noise here").tap();
    await page.getByRole("group", { name: "Modules" }).getByRole("button", { name: "Noise" }).tap();
    await expect(page.getByText(/^Learned from 0:04\.8 to 0:06\.0\./)).toBeVisible();
  });
});

test.describe("many files", () => {
  test("come from the home page without a glimpse of the samples", async ({ page }) => {
    await page.addInitScript(() => {
      const seen = new Set<string>();
      Object.assign(window, { seen });
      const look = () => {
        for (const name of document.querySelectorAll(".who strong")) if (getComputedStyle(name).visibility === "visible") seen.add(name.textContent ?? "");
        requestAnimationFrame(look);
      };
      requestAnimationFrame(look);
    });
    await page.goto("/");
    await expect(knob(page)).toHaveValue("70", { timeout: 20_000 });
    await pickFile(page, [{ ...wav(1), name: "monday.wav" }, { ...wav(1, 2), name: "tuesday.wav" }]);
    await page.waitForURL("**/batch/");
    await expect(measured(page)).toHaveCount(2, { timeout: 30_000 });
    expect(await page.evaluate(() => [...(window as unknown as { seen: Set<string> }).seen])).toEqual(["monday.wav", "tuesday.wav"]);
    // The next visit begins with the samples again.
    await page.reload();
    await expect(page.locator(".who strong").first()).toHaveText("Take 1, far away");
  });

  test("get one treatment and one loudness", async ({ page }) => {
    test.setTimeout(120_000);
    const problems = watch(page);
    await page.goto("/batch/");
    await expect(measured(page)).toHaveCount(3, { timeout: 30_000 });
    await button(page, "Polish 3 recordings").click();
    await expect(results(page)).toHaveCount(3, { timeout: 60_000 });
    await expect(page.getByText("3 recordings done, −19.0 LUFS")).toBeVisible();
    await shoot(page, "audiopolish-batch-done");
    expect(await covered(page)).toEqual([]);
    expect(await serious(new AxeBuilder({ page }).include(".batch"))).toEqual([]);
    await page.setViewportSize(sizes.phone);
    await shoot(page, "audiopolish-batch-done-phone", true);
    expect(await overflow(page)).toEqual([]);
    expect(await covered(page)).toEqual([]);
    // The knob is below the list, and the bar leads there.
    await expect(knob(page)).not.toBeInViewport();
    await page.getByRole("link", { name: "Treatment" }).click();
    await expect(knob(page)).toBeInViewport({ ratio: 0.95 });
    await shoot(page, "audiopolish-batch-treatment-phone");
    await page.setViewportSize({ width: 1280, height: 720 });
    const archive = await saved(page, () => button(page, "Download all as a ZIP file").click());
    expect(archive.name).toBe("polished-recordings.zip");
    const names: string[] = [];
    // The files lie one after the other, each behind a short head.
    for (let at = 0; archive.bytes.readUInt32LE(at) === 0x04034b50; ) {
      const size = archive.bytes.readUInt32LE(at + 18);
      const named = archive.bytes.readUInt16LE(at + 26);
      names.push(archive.bytes.subarray(at + 30, at + 30 + named).toString());
      const start = at + 30 + named;
      const content = archive.bytes.subarray(start, start + size);
      expect(crc32(content)).toBe(archive.bytes.readUInt32LE(at + 14));
      expect(Math.abs(loudnessOf(unpack(content)) + 19)).toBeLessThan(0.15);
      at = start + size;
    }
    expect(names).toEqual(["take-1.wav", "take-2.wav", "take-3.wav"]);
    expect(problems).toEqual([]);
  });

  test("take the place of the samples, and one that cannot be read stops nothing", async ({ page }) => {
    await page.goto("/batch/");
    await expect(measured(page)).toHaveCount(3, { timeout: 30_000 });
    await pickFile(page, [{ ...wav(2), name: "monday.wav" }, { name: "broken.flac", mimeType: "audio/flac", buffer: Buffer.alloc(4000, 9) }, { ...wav(1, 2), name: "tuesday.wav" }]);
    await expect(page.locator(".pile li")).toHaveCount(3);
    await expect(page.getByText(/This browser cannot read broken\.flac\./)).toBeVisible();
    await button(page, "Polish 2 recordings").click();
    await expect(results(page)).toHaveCount(2, { timeout: 60_000 });
    await shoot(page, "audiopolish-batch-own-files");
    await button(page, "Remove broken.flac").click();
    await expect(page.locator(".pile li")).toHaveCount(2);
    const one = await saved(page, () => button(page, "Download tuesday-polished.wav").click());
    expect(unpack(one.bytes).bits).toBe(16);
    await button(page, "Empty the list").click();
    await expect(page.locator(".pile li")).toHaveCount(0);
    // One message for all that went, and one way back.
    await expect(page.getByText("Removed 3 recordings")).toBeVisible();
    await expect(page.getByText("Removed broken.flac")).toHaveCount(0);
    await shoot(page, "audiopolish-batch-empty");
    await button(page, "Put them back").click();
    await expect(page.locator(".who strong")).toHaveText(["monday.wav", "broken.flac", "tuesday.wav"]);
    await expect(results(page)).toHaveCount(2);
  });

  test("keep the knob and the next step in sight beside a long list", async ({ page }) => {
    await page.setViewportSize(sizes.desktop);
    await page.goto("/batch/");
    await expect(measured(page)).toHaveCount(3, { timeout: 30_000 });
    await pickFile(page, Array.from({ length: 16 }, (_, index) => ({ ...wav(1), name: `Interview ${index + 1}.wav` })));
    await expect(measured(page)).toHaveCount(16, { timeout: 45_000 });
    await page.mouse.move(400, 500);
    await page.mouse.wheel(0, 420);
    await expect.poll(() => page.evaluate(() => scrollY)).toBeGreaterThan(400);
    await expect(knob(page)).toBeInViewport({ ratio: 0.95 });
    await expect(button(page, "24 bits")).toBeInViewport({ ratio: 0.95 });
    await expect(page.locator(".scale")).toBeInViewport({ ratio: 0.95 });
    await expect(button(page, "Polish 16 recordings")).toBeInViewport({ ratio: 0.95 });
    await shoot(page, "audiopolish-batch-long-list");
  });

  test("keep their results when a setting changes, and are heard before they are saved", async ({ page }) => {
    test.setTimeout(120_000);
    const problems = watch(page);
    await page.goto("/batch/");
    await expect(measured(page)).toHaveCount(3, { timeout: 30_000 });
    await pickFile(page, [{ ...wav(4), name: "monday.wav" }, { ...upsideDown(), name: "tuesday.wav" }]);
    await expect(measured(page)).toHaveCount(2, { timeout: 30_000 });
    // Mixed together the two sides of the second one would be silence.
    await expect(page.getByText("Only the left side is used: together the two sides cancel each other out.")).toBeVisible();
    await button(page, "Polish 2 recordings").click();
    await expect(results(page)).toHaveCount(2, { timeout: 60_000 });
    await expect(page.getByText("2 recordings done, −19.0 LUFS")).toBeVisible();

    const target = page.getByRole("spinbutton", { name: "Target loudness" });
    await target.fill("-23");
    await target.press("Enter");
    const former = page.getByText("Made with the former settings");
    await expect(former).toHaveCount(2);
    await expect(results(page)).toHaveCount(2);
    await expect(button(page, "Download monday-polished.wav")).toBeVisible();
    await expect(button(page, "Download all as a ZIP file")).toBeVisible();
    await expect(button(page, "Polish 2 recordings")).toBeEnabled();
    await shoot(page, "audiopolish-batch-former");
    await target.fill("-19");
    await target.press("Enter");
    await expect(former).toHaveCount(0);

    await button(page, "Remove monday.wav").click();
    await expect(page.locator(".pile li")).toHaveCount(1);
    await button(page, "Put it back").click();
    await expect(page.locator(".who strong").first()).toHaveText("monday.wav");
    await expect(results(page)).toHaveCount(2);

    // The same moment in both versions.
    await listenTo(page, "original", "monday.wav").click();
    const place = page.getByRole("slider", { name: "Playback position" });
    await expect.poll(async () => Number(await place.inputValue()), { timeout: 15_000 }).toBeGreaterThan(0.6);
    await listenTo(page, "result", "monday.wav").click();
    await expect(page.locator(".versions [data-side=result][aria-pressed=true]")).toHaveCount(1);
    await expect.poll(async () => Number(await place.inputValue())).toBeGreaterThan(0.6);
    await shoot(page, "audiopolish-batch-listening");
    expect(await serious(new AxeBuilder({ page }).include(".batch"))).toEqual([]);

    // Nobody has downloaded these yet, so the browser asks before the page goes.
    const asked = page.waitForEvent("dialog");
    await page.close({ runBeforeUnload: true });
    const dialog = await asked;
    expect(dialog.type()).toBe("beforeunload");
    await dialog.dismiss();
    await expect(results(page)).toHaveCount(2);
    expect(problems).toEqual([]);
  });

  test("get the settings that were made in the editor", async ({ page }) => {
    await openEditor(page);
    const target = page.getByRole("spinbutton", { name: "Target" });
    await target.fill("-20");
    await target.press("Enter");
    await button(page, "Use these settings for many files").click();
    await page.waitForURL("**/batch/");
    await expect(page.getByText("These are the settings from the editor.")).toBeVisible();
    await expect(page.getByRole("spinbutton", { name: "Target loudness" })).toHaveValue("−20.0");
  });
});

test.describe("without a connection", () => {
  test.use({ serviceWorkers: "allow" });
  test("the editor measures and exports from the second visit on", async ({ page, context }) => {
    await page.goto("/editor/");
    await page.waitForFunction(() => document.documentElement.dataset.offline === "ready", undefined, { timeout: 50_000 });
    await context.setOffline(true);
    await openEditor(page);
    await knob(page).focus();
    await page.keyboard.press("End");
    await expect(meter(page, "Loudness")).toHaveAttribute("aria-valuetext", "−19.0 LUFS");
    const file = await saved(page, () => button(page, "Download WAV").click());
    expect(Math.abs(loudnessOf(unpack(file.bytes)) + 19)).toBeLessThan(0.1);
  });
});

/** Every text in the source, with words that are 40 % longer: about what German and Finnish make of English. */
function longWords(): Record<string, string> {
  const words: Record<string, string> = {};
  const add = (text: string) => {
    const key = text.replace(/\s+/g, " ").trim();
    if (/\p{L}{2}/u.test(key) && !/^[a-z0-9-./@:_]+$/.test(key)) words[key] = key.replace(/(\{\w+\})|\p{L}{3,}/gu, (word, slot) => (slot ? word : word + word.slice(0, Math.round(word.length * 0.4)).toLowerCase()));
  };
  const walk = (folder: string) => {
    for (const entry of readdirSync(folder, { withFileTypes: true })) {
      const file = path.join(folder, entry.name);
      if (entry.isDirectory()) walk(file);
      else if (/\.tsx?$/.test(entry.name) && !entry.name.includes(".test.")) {
        const source = readFileSync(file, "utf8");
        for (const [, text] of source.matchAll(/"((?:[^"\\\n]|\\.)+)"/g)) add(text);
        for (const [, text] of source.matchAll(/>([^<>{}]+)</g)) add(text);
      }
    }
  };
  walk("src");
  return words;
}

/** What moved by itself while a page loaded: how much, by the browser's own measure, and which parts. */
type Jump = { size: number; parts: string[] };
const watchJumps = (page: Page) =>
  page.addInitScript(() => {
    const jumps: Jump[] = [];
    Object.assign(window, { jumps });
    new PerformanceObserver((list) => {
      for (const entry of list.getEntries() as (PerformanceEntry & { value: number; sources?: { node: Node | null }[] })[]) {
        jumps.push({ size: entry.value, parts: (entry.sources ?? []).map(({ node }) => (node instanceof Element ? `${node.tagName} ${node.getAttribute("class") ?? ""}` : (node?.textContent ?? "")).slice(0, 60)) });
      }
    }).observe({ type: "layout-shift", buffered: true });
  });
const jumped = async (page: Page) => (await page.evaluate(() => (window as unknown as { jumps: Jump[] }).jumps)).filter(({ size }) => size > 0.01);

/** Words on the scale of loudness that lie on top of each other. */
const crowded = (page: Page) =>
  page.locator(".flag :is(strong, span)").evaluateAll((words) => {
    const boxes = words.map((word) => {
      const { left, right, top, bottom } = word.getBoundingClientRect();
      return { text: word.textContent, left, right, top, bottom };
    });
    return boxes.flatMap((a, index) => boxes.slice(index + 1).filter((b) => a.left < b.right - 1 && b.left < a.right - 1 && a.top < b.bottom - 1 && b.top < a.bottom - 1).map((b) => `${a.text} and ${b.text}`));
  });

test.describe("holds its shape", () => {
  const widths = { wide: [1920, 1080], laptop: [1280, 720], small: [1024, 768], upright: [768, 1024], narrow: [360, 740] } as const;
  for (const [name, [width, height]] of Object.entries(widths)) {
    test(`at ${width} pixels`, async ({ page }) => {
      await page.setViewportSize({ width, height });
      await watchJumps(page);
      for (const [route, called] of [["/", "home"], ["/editor/", "editor"], ["/batch/", "batch"]] as const) {
        await page.goto(route);
        await settle(page, 2500);
        expect.soft(await jumped(page), `${route} at ${width} stands still while it loads`).toEqual([]);
        await shoot(page, `audiopolish-${called}-${name}`, true);
        expect.soft(await overflow(page), `${route} at ${width}`).toEqual([]);
        expect.soft(await crowded(page), `${route} at ${width}`).toEqual([]);
      }
    });
  }

  // On a slow line a page arrives in pieces, and the browser shows what it has.
  const pieces = {
    "/": ['<div class="needles">', '<div class="polish">', '<div class="unit-keys">', '<div class="lead">'],
    "/editor/": ['<div class="deeds">', '<div class="advice">', '<section class="front"', '<div class="transport">', '<div class="rack">'],
    "/batch/": ["<ul>", '<div class="adding">', '<section class="ship plate"', '<aside id="treatment"'],
  };
  for (const [route, starts] of Object.entries(pieces)) {
    test(`while ${route} arrives in pieces`, async ({ page, baseURL }) => {
      const site = new URL(baseURL ?? "");
      if (site.hostname.endsWith(".localhost")) site.hostname = "127.0.0.1";
      const html = Buffer.from(await (await fetch(new URL(route, site))).arrayBuffer());
      const cuts = starts.map((start) => html.indexOf(start));
      expect(Math.min(...cuts)).toBeGreaterThan(0);
      expect(cuts).toEqual([...cuts].sort((a, b) => a - b));
      const slow = createServer(async (request, response) => {
        if (request.url !== route) {
          const found = await fetch(new URL(request.url ?? "/", site));
          response.writeHead(found.status, { "content-type": found.headers.get("content-type") ?? "application/octet-stream" });
          response.end(Buffer.from(await found.arrayBuffer()));
          return;
        }
        response.writeHead(200, { "content-type": "text/html; charset=utf-8" });
        for (const [index, cut] of [...cuts, html.length].entries()) {
          response.write(html.subarray(cuts[index - 1] ?? 0, cut));
          // The first piece waits for the styles, the others only have to be drawn.
          await new Promise((done) => setTimeout(done, index ? 300 : 1000));
        }
        response.end();
      });
      await new Promise<void>((done) => slow.listen(0, "127.0.0.1", done));
      await watchJumps(page);
      for (const [width, height] of [[360, 740], [820, 1180], [1280, 720]]) {
        await page.setViewportSize({ width, height });
        await page.goto(`http://127.0.0.1:${(slow.address() as AddressInfo).port}${route}`);
        await settle(page, 1000);
        const [shown, complete] = await page.evaluate(() => [performance.getEntriesByName("first-contentful-paint")[0]?.startTime, (performance.getEntriesByType("navigation")[0] as PerformanceNavigationTiming).responseEnd]);
        expect(shown, "something was on the screen before the last piece came").toBeLessThan(complete - 300);
        expect.soft(await jumped(page), `at ${width}`).toEqual([]);
      }
      slow.closeAllConnections();
      slow.close();
    });
  }

  for (const lang of ["de", "ar"]) {
    test(`with long words, ${lang === "ar" ? "from right to left" : "from left to right"}`, async ({ page }) => {
      test.setTimeout(120_000);
      const words = longWords();
      await page.route(`**/locales/${lang}.json*`, (route) => route.fulfill({ json: words }));
      await page.addInitScript((code) => localStorage.setItem("loadout.language", code), lang);
      for (const [size, width, height] of [["desktop", 1440, 900], ["small", 1024, 768], ["phone", 390, 844]] as const) {
        await page.setViewportSize({ width, height });
        for (const [route, called] of [["/", "home"], ["/editor/", "editor"], ["/batch/", "batch"], ["/guide/", "guide"]] as const) {
          await page.goto(route);
          await expect(page.locator("html")).toHaveAttribute("lang", lang);
          await settle(page, 1800);
          await shoot(page, `audiopolish-${called}-long-${lang}-${size}`, true);
          expect.soft(await overflow(page), `${route} at ${width}`).toEqual([]);
          expect.soft(await crowded(page), `${route} at ${width}`).toEqual([]);
          // The samples were there before the words of the language.
          if (called === "batch") await expect(page.locator(".who strong").first()).toHaveText(words["Take 1, far away"]);
        }
      }
    });
  }
});
