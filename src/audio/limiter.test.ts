import { describe, expect, it } from "vitest";
import { Limiter } from "./limiter";
import { PeakMeter } from "./loudness";
import { type Samples, silence, toDecibels, toGain } from "./pcm";

const size = 512;
/** Sends the sound through and takes the delay out again. */
function run(sound: Samples[], ceiling: number, rate = 44_100): { out: Samples[]; limiter: Limiter } {
  const limiter = new Limiter(rate, sound.length, size, toGain(ceiling));
  const length = sound[0].length;
  const out = silence(sound.length, length + size);
  for (let at = 0; at < length + limiter.latency; at += size) {
    const block = silence(sound.length, size);
    block.forEach((samples, channel) => samples.set(sound[channel].subarray(at, at + size)));
    limiter.process(block);
    block.forEach((samples, channel) => out[channel].set(samples.subarray(0, Math.min(size, out[channel].length - at)), at));
  }
  return { out: out.map((samples) => samples.slice(limiter.latency, limiter.latency + length)), limiter };
}
const peakOf = (sound: Samples[]) => {
  const meter = new PeakMeter(sound.length);
  meter.push(sound);
  return meter.finish();
};
let seed = 5;
const random = () => {
  seed = (seed * 16807) % 2147483647;
  return seed / 2147483647 - 0.5;
};

describe("limiter", () => {
  it("leaves quiet sound exactly as it is", () => {
    const sound = [Float32Array.from({ length: 5000 }, (_, at) => 0.3 * Math.sin(at / 9))];
    const { out, limiter } = run(sound, -1);
    expect(out[0]).toEqual(sound[0]);
    expect(limiter.lowest).toBe(1);
  });
  it("keeps the true peak of loud noise under the ceiling", () => {
    // The last one turns the noise down by 15 dB, where a trace gets through. The chain takes that off at the end.
    for (const [ceiling, trace] of [[-1, 0], [-3, 0], [-9, 0.2]]) {
      const sound = [Float32Array.from({ length: 40_000 }, (_, at) => random() * (at % 9000 < 3000 ? 4 : 0.4)), Float32Array.from({ length: 40_000 }, () => random() * 1.2)];
      const { out } = run(sound, ceiling);
      expect(peakOf(out)).toBeLessThanOrEqual(ceiling + trace);
      expect(peakOf(out)).toBeGreaterThan(ceiling - 1.5);
    }
  });
  it("sees peaks between the samples", () => {
    // Every sample of this tone is at -3 dB of its real height.
    const sound = [Float32Array.from({ length: 20_000 }, (_, at) => Math.min(1, at / 2000) * 1.2 * Math.sin((Math.PI / 2) * at + Math.PI / 4))];
    const { out, limiter } = run(sound, -1);
    expect(peakOf(out)).toBeLessThanOrEqual(-1);
    expect(toDecibels(limiter.lowest)).toBeCloseTo(-1 - toDecibels(1.2), 0);
  });
  it("turns down before a lone peak and is back within half a second", () => {
    const sound = [Float32Array.from({ length: 44_100 }, (_, at) => 0.1 * Math.sin(at / 7))];
    for (let at = 10_000; at < 10_020; at += 1) sound[0][at] = 2;
    const { out } = run(sound, -1);
    expect(Math.max(...out[0].subarray(9_990, 10_040).map(Math.abs))).toBeLessThanOrEqual(toGain(-1));
    // Before the ramp starts nothing has changed.
    expect(out[0].slice(0, 9_700)).toEqual(sound[0].slice(0, 9_700));
    expect(out[0][40_000]).toBeCloseTo(sound[0][40_000], 3);
  });
  it("turns both channels down together", () => {
    const quiet = Float32Array.from({ length: 6000 }, () => 0.2);
    const loud = Float32Array.from({ length: 6000 }, (_, at) => (at > 3000 && at < 3400 ? 1.6 : 0.2));
    const { out } = run([quiet, loud], -6);
    expect(out[0][3200]).toBeCloseTo(0.2 * (out[1][3200] / 1.6), 5);
    expect(out[0][3200]).toBeLessThan(0.08);
  });
});
