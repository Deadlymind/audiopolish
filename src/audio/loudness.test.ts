import { describe, expect, it } from "vitest";
import { responseAt } from "./filters";
import { integrated, kWeighting, LoudnessMeter, loudnessRange, PeakMeter, toLufs } from "./loudness";
import { type Samples, toDecibels, toGain } from "./pcm";

/** A sine in every channel, `parts` being [dBFS, seconds] one after the other. */
function tone(rate: number, channels: number, frequency: number, parts: readonly (readonly [number, number])[]): Samples[] {
  const levels = parts.flatMap(([decibels, seconds]) => new Array<number>(Math.round(seconds * 10)).fill(toGain(decibels)));
  const step = rate / 10;
  const samples = Float32Array.from({ length: levels.length * step }, (_, at) => levels[Math.floor(at / step)] * Math.sin((2 * Math.PI * frequency * at) / rate));
  return Array.from({ length: channels }, () => samples);
}
function measure(rate: number, sound: Samples[]): LoudnessMeter {
  const meter = new LoudnessMeter(rate, sound.length);
  // Odd portions, as they come in practice.
  for (let at = 0; at < sound[0].length; at += 5003) meter.push(sound.map((samples) => samples.subarray(at, at + 5003)));
  return meter;
}
const loudness = (rate: number, sound: Samples[]) => measure(rate, sound).integrated;

describe("loudness after ITU-R BS.1770", () => {
  it("uses the filters of the recommendation at 48 kHz", () => {
    const [head, low] = kWeighting(48_000);
    expect(head.b0).toBeCloseTo(1.53512485958697, 6);
    expect(head.b1).toBeCloseTo(-2.69169618940638, 6);
    expect(head.b2).toBeCloseTo(1.19839281085285, 6);
    expect(head.a1).toBeCloseTo(-1.69065929318241, 6);
    expect(head.a2).toBeCloseTo(0.73248077421585, 6);
    expect(low.a1).toBeCloseTo(-1.99004745483398, 6);
    expect(low.a2).toBeCloseTo(0.99007225036621, 6);
  });
  it("reads -3.01 LUFS for a full-scale 997 Hz tone in one channel", () => {
    expect(loudness(48_000, tone(48_000, 1, 997, [[0, 5]]))).toBeCloseTo(-3.01, 1);
  });
  it("gives the same answer at every sample rate", () => {
    for (const rate of [8000, 16_000, 22_050, 32_000, 44_100, 96_000]) expect(Math.abs(loudness(rate, tone(rate, 2, 1000, [[-23, 4]])) + 23)).toBeLessThan(0.1);
  });
  it("has a flat answer around 1 kHz, a shelf above and a cut below", () => {
    const at = (frequency: number) => toDecibels(responseAt(kWeighting(48_000), 48_000, frequency));
    expect(at(10_000)).toBeCloseTo(4, 0);
    expect(at(20)).toBeLessThan(-12);
  });

  // The signals of EBU Tech 3341, with a tolerance of 0.1 LU.
  const near = (value: number, wanted: number) => expect(Math.abs(value - wanted)).toBeLessThanOrEqual(0.1);
  it("passes test 1 and 2 of EBU Tech 3341", () => {
    const loud = measure(48_000, tone(48_000, 2, 1000, [[-23, 20]]));
    near(loud.integrated, -23);
    near(loud.momentary, -23);
    near(loudness(48_000, tone(48_000, 2, 1000, [[-33, 20]])), -33);
  });
  it("passes test 3: quiet passages are left out by the relative gate", () => {
    near(loudness(48_000, tone(48_000, 2, 1000, [[-36, 10], [-23, 60], [-36, 10]])), -23);
  });
  it("passes test 4: near silence is left out by the absolute gate", () => {
    near(loudness(48_000, tone(48_000, 2, 1000, [[-72, 10], [-36, 10], [-23, 60], [-36, 10], [-72, 10]])), -23);
  });
  it("passes test 5: a louder passage in the middle", () => {
    near(loudness(48_000, tone(48_000, 2, 1000, [[-26, 20], [-20, 20.1], [-26, 20]])), -23);
  });
  it("passes test 1 and 2 of EBU Tech 3342 for the loudness range", () => {
    expect(Math.abs(loudnessRange(measure(48_000, tone(48_000, 2, 1000, [[-20, 20], [-30, 20]])).steps) - 10)).toBeLessThanOrEqual(1);
    expect(Math.abs(loudnessRange(measure(48_000, tone(48_000, 2, 1000, [[-20, 20], [-15, 20]])).steps) - 5)).toBeLessThanOrEqual(1);
  });
  it("copes with silence and with clips shorter than one block", () => {
    expect(integrated([])).toBe(Number.NEGATIVE_INFINITY);
    expect(loudness(48_000, [new Float32Array(48_000)])).toBe(Number.NEGATIVE_INFINITY);
    expect(loudness(48_000, tone(48_000, 2, 1000, [[-20, 0.2]]))).toBeCloseTo(-20, 0);
    expect(toLufs(0)).toBe(Number.NEGATIVE_INFINITY);
  });
});

describe("true peak", () => {
  const peak = (frequency: number, level: number, degrees: number) => {
    const meter = new PeakMeter(1);
    meter.push([Float32Array.from({ length: 4800 }, (_, at) => {
      // The tone fades in and out, or its start would ring.
      const fade = Math.min(1, at / 1000, (4799 - at) / 1000);
      return fade * level * Math.sin(2 * Math.PI * frequency * at + (degrees * Math.PI) / 180);
    })]);
    return meter.finish();
  };
  // Tests 15 to 19 of EBU Tech 3341: +0.2 / -0.4 dB.
  it.each([
    ["15", 1 / 4, 0.5, 0, -6],
    ["16", 1 / 4, 0.5, 45, -6],
    ["17", 1 / 6, 0.5, 60, -6],
    ["18", 1 / 8, 0.5, 67.5, -6],
    ["19", 1 / 4, 1.41, 45, 3],
  ] as const)("passes test %s of EBU Tech 3341", (_, frequency, level, degrees, wanted) => {
    const found = peak(frequency, level, degrees);
    expect(found).toBeLessThanOrEqual(wanted + 0.2);
    expect(found).toBeGreaterThanOrEqual(wanted - 0.4);
  });
  it("finds a peak that falls between two portions", () => {
    const samples = new Float32Array(64);
    samples[31] = 0.5;
    samples[32] = 0.5;
    const whole = new PeakMeter(1);
    whole.push([samples]);
    const parts = new PeakMeter(1);
    parts.push([samples.subarray(0, 32)]);
    parts.push([samples.subarray(32)]);
    expect(parts.finish()).toBeCloseTo(whole.finish(), 6);
    expect(parts.highest).toBeGreaterThan(0.6);
  });
});
