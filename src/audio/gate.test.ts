import { describe, expect, it } from "vitest";
import { Gate, gated } from "./gate";
import { type Samples, silence, toDecibels, toGain } from "./pcm";

const size = 512;
const rate = 44_100;
function run(sound: Samples, threshold: number, range: number): Samples {
  const gate = new Gate(rate, 1, size, { threshold, range });
  const out = new Float32Array(sound.length + size);
  for (let at = 0; at < sound.length + size; at += size) {
    const block = silence(1, size);
    block[0].set(sound.subarray(at, at + size));
    gate.process(block);
    out.set(block[0].subarray(0, Math.min(size, out.length - at)), at);
  }
  return out.slice(size);
}
const tone = (level: number, seconds: number) => Float32Array.from({ length: Math.round(seconds * rate) }, (_, at) => toGain(level) * Math.sin(at / 5));
const highest = (samples: Samples) => toDecibels(Math.max(...samples.subarray(0, 4000).map(Math.abs)));

describe("gate", () => {
  it("draws the curve it follows", () => {
    const settings = { threshold: -40, range: 12 };
    expect(gated(-20, settings)).toBe(-20);
    expect(gated(-42, settings)).toBe(-46);
    expect(gated(-70, settings)).toBe(-82);
  });
  it("turns quiet sound down by the chosen amount and leaves loud sound alone", () => {
    expect(highest(run(tone(-60, 2), -40, 12).slice(60_000))).toBeCloseTo(-72, 0);
    expect(highest(run(tone(-20, 2), -40, 12).slice(60_000))).toBeCloseTo(-20, 1);
  });
  it("is open when a word begins", () => {
    const sound = new Float32Array(2 * rate);
    sound.set(tone(-60, 1));
    sound.set(tone(-15, 1), rate);
    const out = run(sound, -40, 30);
    // The first wave of the word comes out at full height.
    for (let at = rate; at < rate + 40; at += 1) expect(Math.abs(out[at] - sound[at])).toBeLessThan(0.01);
  });
  it("stays open through a short gap", () => {
    const sound = new Float32Array(rate);
    sound.set(tone(-15, 0.4));
    sound.set(tone(-50, 0.05), 0.4 * rate);
    sound.set(tone(-15, 0.4), 0.45 * rate);
    const out = run(sound, -40, 30);
    expect(highest(out.slice(0.41 * rate, 0.44 * rate))).toBeCloseTo(-50, 0);
  });
});
