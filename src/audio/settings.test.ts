import { describe, expect, it } from "vitest";
import { type Facts, hasOwn, mixed, noFacts, polished, type Program, type Sound, turned } from "./settings";

/** Two sides, a noisy pause and mains hum. */
const facts: Facts = { loudness: -31.2, peak: -4, quiet: { from: 2, to: 2.6 }, noise: -38.7, noisePeak: -18, restPeak: -52, hum: 50, channels: 2, side: null };
const one: Facts = { ...facts, channels: 1 };
const target = (program: Program, amount: number, about: Facts) => polished(program, amount, about).level.target;

describe("the Polish knob", () => {
  it("cleans, and leaves the loudness at its target", () => {
    // Where the guide recommends to stop. It used to be -22.1, -19.0 and -16.0.
    for (const amount of [50, 60, 80, 90, 100]) {
      expect(target("music", amount, facts)).toBe(-14);
      expect(target("voice", amount, one)).toBe(-19);
    }
  });
  it("aims 3 LU lower when the result has one channel, which plays from both speakers", () => {
    expect(target("voice", 80, facts)).toBe(-19);
    expect(polished("voice", 80, facts, { mono: false }).level.target).toBe(-16);
    expect([target("music", 80, one), target("soft", 80, one), target("soft", 80, facts)]).toEqual([-17, -21, -18]);
  });
  it("comes up to the target step by step", () => {
    const way = Array.from({ length: 51 }, (_, amount) => target("voice", amount, one));
    expect(way[0]).toBe(-31.2);
    for (let amount = 1; amount <= 50; amount += 1) {
      expect(way[amount]).toBeGreaterThan(way[amount - 1]);
      expect(way[amount] - way[amount - 1]).toBeLessThan(0.4);
    }
  });
  it("leaves a level alone that was chosen by hand", () => {
    const podcast = (now: Sound): Sound => ({ ...now, byHand: true, level: { ...now.level, target: -16, own: true } });
    const chosen = podcast(polished("voice", 80, facts, { mono: false }));
    for (const amount of [1, 30, 81, 100]) expect(turned(chosen, "voice", amount, facts).level.target).toBe(-16);
    expect(turned(chosen, "music", 80, facts).level.target).toBe(-16);
    // Everything else follows the knob again.
    expect(turned({ ...chosen, noise: { ...chosen.noise, reduction: 3 } }, "voice", 81, facts)).toMatchObject({ byHand: false, noise: { reduction: 21 } });
    const peak: Sound = { ...chosen, level: { ...chosen.level, mode: "peak", peak: -3 } };
    expect(turned(peak, "voice", 60, facts).level).toMatchObject({ on: true, mode: "peak", peak: -3 });
    expect(turned(chosen, "voice", 0, facts).level.on).toBe(false);
  });
  it("puts the gate above the noise that is left behind the filters", () => {
    // Mostly hum: it used to be measured with it, and the gate turned speech down.
    expect(polished("voice", 70, facts).gate.threshold).toBeLessThan(-50);
    expect(polished("voice", 70, { ...facts, hum: 0, noisePeak: -45, restPeak: -46 }).gate.threshold).toBeCloseTo(-51, 0);
  });
  it("keeps the place of the noise and a choice between one channel and two", () => {
    const quiet = { from: 4, to: 5 };
    const now = { ...polished("voice", 70, facts, { quiet }), mono: false };
    expect(hasOwn(now)).toBe(true);
    expect(turned(now, "voice", 90, facts)).toMatchObject({ mono: false, noise: { quiet }, level: { target: -16 } });
    expect(hasOwn(polished("voice", 70, facts))).toBe(false);
  });
});

describe("one channel or two", () => {
  it("sounds as loud either way", () => {
    const stereo = polished("music", 80, facts);
    expect(mixed(stereo, true, facts).level.target).toBe(-17);
    expect(mixed(mixed(stereo, true, facts), false, facts)).toEqual(stereo);
    // A recording that has one channel anyway.
    const single = polished("music", 80, one);
    expect(mixed(single, true, one).level.target).toBe(single.level.target);
  });
  it("counts as two as long as nothing is known", () => {
    expect(target("music", 80, noFacts)).toBe(-14);
  });
});
