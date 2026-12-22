import { describe, expect, it } from "vitest";
import { findClicks, mend, repairClicks } from "./clicks";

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
/**
 * A low voice that creaks in every third syllable: each pulse of the throat
 * closes within a tenth of a millisecond and rings in three resonances as wide
 * as those of a mouth. Hard consonants begin at once.
 */
function lowVoice(seconds: number) {
  const sound = new Float32Array(rate * seconds);
  const ring = (start: number, tone: number, height: number, width: number) => {
    for (let at = 0; at < 0.05 * rate && start + at < sound.length; at += 1) {
      sound[start + at] += height * (1 - Math.exp(-at / (0.0001 * rate))) * Math.exp((-Math.PI * width * at) / rate) * Math.sin((2 * Math.PI * tone * at) / rate);
    }
  };
  for (let syllable = 0; syllable * 0.5 < seconds - 0.6; syllable += 1) {
    const time = 0.1 + syllable * 0.5;
    const begin = Math.round(time * rate);
    for (let at = 0; at < 0.03 * rate; at += 1) sound[begin + at] += 0.3 * random() * Math.exp(-at / 300);
    for (let pulse = 0.04; pulse < 0.36; pulse += syllable % 3 === 2 ? 0.03 + 0.02 * random() : 1 / 82) {
      const start = Math.round((time + pulse) * rate);
      const height = Math.sin((Math.PI * pulse) / 0.4) * (1 + 0.3 * random());
      ring(start, 620, 0.25 * height, 60);
      ring(start, 1240, 0.12 * height, 90);
      ring(start, 2700, 0.05 * height, 130);
    }
  }
  return sound.map((value) => value + 0.0004 * random());
}
/** Groups of three to five clicks, a few milliseconds apart. */
function crackle(sound: Float32Array) {
  const places: number[] = [];
  for (let start = 9000; start < sound.length - 9000; start += 13_000) {
    const many = 3 + (places.length % 3);
    for (let step = 0; step < many; step += 1) places.push(start + step * 210 + (places.length % 5) * 8);
  }
  for (const place of places) for (let at = 0; at < 6; at += 1) sound[place + at] += 0.1 * (-0.6) ** at;
  return places;
}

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
  it("takes neither the pulses of a low voice nor hard consonants for clicks", () => {
    const sound = lowVoice(6);
    for (const sensitivity of [50, 60]) {
      // They are as sharp as clicks, but not alone.
      expect(findClicks(sound, rate, sensitivity).length).toBeGreaterThan(20);
      expect(repairClicks(sound, rate, sensitivity)).toEqual([]);
    }
    const places = [41_000, 100_300, 171_717];
    for (const place of places) for (let at = 0; at < 8; at += 1) sound[place + at] += 0.4 * (-0.7) ** at;
    const found = repairClicks(sound, rate, 60);
    expect(found).toHaveLength(3);
    found.forEach(({ from, to, patch }, index) => {
      expect(Math.abs(from - places[index])).toBeLessThan(12);
      expect(patch).toHaveLength(to - from);
    });
  });
  it("finds a small tick on a smooth tone, where nothing hides it", () => {
    const sound = Float32Array.from({ length: rate }, (_, at) => 0.3 * Math.sin((2 * Math.PI * 220 * at) / rate) + 0.0004 * random());
    [0.02, -0.014, 0.008, -0.004].forEach((value, at) => {
      sound[20_000 + at] += value;
    });
    expect(repairClicks(sound, rate, 60).map(({ from }) => Math.round(from / 10))).toEqual([2000]);
  });
  it("repairs every click of a crackle, however close together, and whichever part is searched first", () => {
    const clean = voice();
    const sound = clean.slice();
    const places = crackle(sound);
    const found = repairClicks(sound, rate, 50);
    for (const place of places) expect(found.some(({ from, to }) => from <= place && to > place)).toBe(true);
    const mended = sound.slice();
    for (const { from, patch } of found) mended.set(patch, from);
    expect(mended.reduce((worst, value, at) => Math.max(worst, Math.abs(value - clean[at])), 0)).toBeLessThan(0.02);
    // Cut right through a group.
    for (const border of [places[1], places[1] + 100, places[5]]) expect([...repairClicks(sound, rate, 50, 0, 0, border), ...repairClicks(sound, rate, 50, 0, border)]).toEqual(found);
  });
  it("can be switched off, and copes with very short sound", () => {
    const sound = voice();
    sound[500] = 1;
    expect(findClicks(sound, rate, 0)).toEqual([]);
    expect(findClicks(new Float32Array(20), rate, 100)).toEqual([]);
    expect(repairClicks(sound, rate, 0)).toEqual([]);
    expect(repairClicks(new Float32Array(20), rate, 100)).toEqual([]);
  });
});
