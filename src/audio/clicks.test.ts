import { describe, expect, it } from "vitest";
import { findClicks, mend } from "./clicks";

const rate = 44_100;
let seed = 11;
const random = () => {
  seed = (seed * 16807) % 2147483647;
  return seed / 2147483647 - 0.5;
};
/** Something like a voice: a few partials that swell, with a little noise. */
const voice = () => Float32Array.from({ length: rate }, (_, at) => {
  const time = at / rate;
  let value = 0;
  for (let partial = 1; partial <= 14; partial += 1) value += Math.sin(2 * Math.PI * 130 * partial * time + partial) / partial;
  return 0.12 * value * (0.6 + 0.4 * Math.sin(5 * time)) + 0.004 * random();
});

describe("clicks", () => {
  it("finds the clicks and nothing else", () => {
    const sound = voice();
    expect(findClicks(sound, rate, 50)).toEqual([]);
    const places = [6000, 21_000, 33_333];
    for (const place of places) for (let at = 0; at < 14; at += 1) sound[place + at] += 0.5 * (-0.7) ** at;
    const found = findClicks(sound, rate, 50);
    expect(found).toHaveLength(3);
    found.forEach(({ from, to }, index) => {
      expect(from).toBeLessThanOrEqual(places[index]);
      expect(to).toBeGreaterThan(places[index] + 4);
      expect(to - from).toBeLessThan(60);
    });
  });
  it("replaces a click by the wave that was there", () => {
    const clean = voice();
    const sound = clean.slice();
    for (let at = 0; at < 30; at += 1) sound[20_000 + at] += 0.8 * random();
    const [click] = findClicks(sound, rate, 60);
    const patch = mend(sound, click);
    let worst = 0;
    patch.forEach((value, at) => {
      worst = Math.max(worst, Math.abs(value - clean[click.from + at]));
    });
    expect(worst).toBeLessThan(0.02);
  });
  it("leaves longer sounds alone, such as a consonant", () => {
    const sound = new Float32Array(rate).map(() => 0.002 * random());
    for (let at = 20_000; at < 20_900; at += 1) sound[at] += 0.4 * random();
    expect(findClicks(sound, rate, 50)).toEqual([]);
  });
  it("finds a click on the border between two parts once, whichever part is searched first", () => {
    // Three samples, as in a recording where one of them sat exactly at 0:08.
    const border = 20_000;
    for (const shift of [-3, -2, -1, 0, 1, 2]) {
      const sound = voice();
      [0.35, -0.28, 0.12].forEach((value, at) => {
        sound[border + shift + at] += value;
      });
      const whole = findClicks(sound, rate, 60);
      const parts = [findClicks(sound, rate, 60, 0, 0, border), findClicks(sound, rate, 60, 0, border, sound.length)];
      expect(whole).toHaveLength(1);
      expect(parts.flat()).toEqual(whole);
      expect(parts[whole[0].from < border ? 0 : 1]).toHaveLength(1);
    }
  });
  it("can be switched off, and copes with very short sound", () => {
    const sound = voice();
    sound[500] = 1;
    expect(findClicks(sound, rate, 0)).toEqual([]);
    expect(findClicks(new Float32Array(20), rate, 100)).toEqual([]);
  });
});
