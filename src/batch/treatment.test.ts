import { describe, expect, it } from "vitest";
import { polished } from "@/audio/settings";
import { finish } from "@/engine/steps";
import { Studio } from "@/engine/studio";
import { editFor, firstTreatment, setsLoudness, soundFor, withSound } from "./treatment";

const studio = new Studio();
const most = 20_000_000;

describe("one treatment for many recordings", () => {
  it("brings all of them to the same loudness, however loud they were", () => {
    const results = [-9, 6, 19].map((gain) => {
      const opened = finish(studio.open({ source: { sample: "voice", gain }, most }));
      const written = finish(studio.write({ sound: soundFor(firstTreatment, opened), edit: editFor(firstTreatment, opened), output: firstTreatment.output, summed: true }));
      return { before: opened.facts.loudness, after: written.loudness, peak: written.peak, seconds: written.seconds };
    });
    expect(results[2].before - results[0].before).toBeGreaterThan(20);
    for (const { after, peak, seconds } of results) {
      expect(Math.abs(after + 16)).toBeLessThan(0.15);
      expect(peak).toBeLessThanOrEqual(-1);
      // The silence at both ends is gone.
      expect(seconds).toBeLessThan(6.6);
    }
  }, 30_000);
  it("only sets the loudness while the knob stands at 0", () => {
    const opened = finish(studio.open({ source: { sample: "voice" }, most }));
    const sound = soundFor({ ...firstTreatment, amount: 0, target: -23 }, opened);
    expect(sound.noise.on || sound.cuts.on || sound.gate.on).toBe(false);
    expect(sound.level).toMatchObject({ on: true, mode: "loudness", target: -23 });
    expect(sound.limiter.on).toBe(true);
  });
  it("takes over what was set by hand in the editor, but not the place of the noise", () => {
    const facts = { loudness: -24, peak: -3, quiet: { from: 1, to: 2 }, noise: -60, noisePeak: -50, hum: 60 as const };
    const own = polished("voice", 70, { ...facts, hum: 50 }, { from: 4, to: 5 });
    const byHand = { ...own, byHand: true, level: { ...own.level, target: -14 }, cuts: { ...own.cuts, low: 120 } };
    const treatment = withSound(firstTreatment, byHand);
    expect(treatment.target).toBe(-14);
    const sound = soundFor(treatment, { facts });
    expect(sound.noise.quiet).toBeNull();
    expect(sound.cuts).toMatchObject({ low: 120, hum: 60 });
  });
  it("works the settings of the knob out anew for every recording", () => {
    const treatment = withSound(firstTreatment, polished("music", 40));
    expect(treatment).toMatchObject({ exact: null, program: "music", amount: 40, target: -14 });
  });
  it("respects a level that is not a loudness", () => {
    const own = polished("voice", 50);
    const treatment = withSound(firstTreatment, { ...own, byHand: true, level: { ...own.level, mode: "peak", peak: -6 } });
    expect(setsLoudness(treatment)).toBe(false);
    expect(soundFor(treatment, { facts: { loudness: -24, peak: -3, quiet: null, noise: -60, noisePeak: -50, hum: 0 } }).level).toMatchObject({ mode: "peak", peak: -6 });
  });
});
