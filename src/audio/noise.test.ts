import { describe, expect, it } from "vitest";
import { Denoiser, learnNoise, type NoiseSettings } from "./noise";
import { type Samples, silence, toDecibels } from "./pcm";

const size = 2048;
const hop = size / 4;
const rate = 44_100;
let seed = 3;
const random = () => {
  seed = (seed * 16807) % 2147483647;
  return seed / 2147483647 - 0.5;
};
/** Hum with two harmonics, and hiss. */
const noise = (seconds: number) => Float32Array.from({ length: Math.round(seconds * rate) }, (_, at) => {
  const angle = (2 * Math.PI * 50 * at) / rate;
  return 0.012 * Math.sin(angle) + 0.006 * Math.sin(2 * angle) + 0.004 * Math.sin(3 * angle) + 0.01 * random();
});
function run(sound: Samples[], settings: NoiseSettings, removed = false): Samples[] {
  const denoiser = new Denoiser(learnNoise(sound.map((samples) => samples.subarray(0, rate / 2)), size), sound.length, settings, removed);
  const { latency } = denoiser;
  const length = sound[0].length;
  const out = silence(sound.length, length + latency + hop);
  for (let at = 0; at < length + latency; at += hop) {
    const block = silence(sound.length, hop);
    block.forEach((samples, channel) => samples.set(sound[channel].subarray(at, at + hop)));
    denoiser.process(block);
    block.forEach((samples, channel) => out[channel].set(samples, at));
  }
  return out.map((samples) => samples.slice(latency, latency + length));
}
/** Mean level in dB between two samples. */
const power = (samples: Samples, from: number, to: number) => {
  const part = samples.subarray(Math.round(from), Math.round(to));
  return 10 * Math.log10(part.reduce((sum, value) => sum + value * value, 0) / part.length);
};

describe("noise reduction", () => {
  it("turns learned noise down by the chosen amount", () => {
    const sound = noise(2);
    for (const reduction of [6, 12, 20]) {
      const [out] = run([sound], { reduction, sensitivity: 3 });
      expect(Math.abs(power(out, rate, 1.8 * rate) - power(sound, rate, 1.8 * rate) + reduction)).toBeLessThan(1.2);
    }
  });
  it("leaves a voice above the noise as loud as it was", () => {
    const sound = noise(2);
    const clean = new Float32Array(sound.length);
    for (let at = rate; at < 1.6 * rate; at += 1) for (const partial of [1, 2, 3, 5, 8]) clean[at] += (0.09 / partial) * Math.sin((2 * Math.PI * 220 * partial * at) / rate);
    const [out] = run([sound.map((value, at) => value + clean[at])], { reduction: 20, sensitivity: 3 });
    expect(Math.abs(power(out, 1.1 * rate, 1.5 * rate) - power(clean, 1.1 * rate, 1.5 * rate))).toBeLessThan(0.3);
    // What is left of the noise next to the voice.
    const rest = out.map((value, at) => value - clean[at]);
    expect(power(rest, 1.2 * rate, 1.5 * rate)).toBeLessThan(power(sound, 1.2 * rate, 1.5 * rate) - 4);
  });
  it("splits the sound: what stays and what is removed add up to the original", () => {
    const sound = [noise(0.8), noise(0.8)];
    for (let at = 20_000; at < 30_000; at += 1) sound[0][at] += 0.3 * Math.sin(at / 11);
    const settings = { reduction: 18, sensitivity: 0 };
    const kept = run(sound, settings);
    const gone = run(sound, settings, true);
    let worst = 0;
    sound.forEach((samples, channel) => samples.forEach((value, at) => {
      worst = Math.max(worst, Math.abs(kept[channel][at] + gone[channel][at] - value));
    }));
    expect(worst).toBeLessThan(1e-5);
  });
  it("changes nothing when the reduction is 0", () => {
    const sound = noise(0.6);
    const [out] = run([sound], { reduction: 0, sensitivity: 3 });
    expect(toDecibels(Math.max(...out.map((value, at) => Math.abs(value - sound[at]))))).toBeLessThan(-110);
  });
});
