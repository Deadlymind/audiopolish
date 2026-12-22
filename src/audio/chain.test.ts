import { describe, expect, it } from "vitest";
import { learnFrom, listen, repairsIn } from "./analyse";
import { type Assembly, Renderer, type Source, Treated } from "./chain";
import { keptParts } from "./edits";
import { type Grains, GrainMeter, lineUp, read, solve } from "./grains";
import { LoudnessMeter, PeakMeter } from "./loudness";
import { type PCM, type Samples, silence } from "./pcm";
import { type Edit, polished, type Sound, wholeOf } from "./settings";
import { clickAt, makeVoice, speak } from "./voice";

const pcm = makeVoice();
const { rate } = pcm;
const length = pcm.channels[0].length;
const seconds = length / rate;
const grainsOf = ({ channels }: PCM): Grains => {
  const meter = new GrainMeter(rate, channels.length, channels[0].length, true);
  for (let at = 0; at < channels[0].length; at += 5000) meter.push(channels.map((samples) => samples.subarray(at, at + 5000)));
  return meter.grains;
};
const heard = listen(pcm, grainsOf(pcm));
const quiet = heard.facts.quiet ?? { from: 0, to: 1 };
const profile = learnFrom(pcm, quiet, true);
const repairs = repairsIn(pcm, 60, 0, length);
const full = polished("voice", 100, heard.facts);
const plain = polished("voice", 0, heard.facts);
const treat = (sound: Sound, extra: Partial<Source> = {}) => new Treated({ pcm, sound, profile, repairs: sound.noise.clicks ? repairs : [], ...extra });
const assembly = (extra: Partial<Assembly> = {}): Assembly => ({ parts: [{ from: 0, to: seconds }], fadeIn: 0, fadeOut: 0, reverse: false, gain: 0, ceiling: null, ...extra });
function render(treated: Treated, how: Assembly, portion = 7001): Samples[] {
  const renderer = new Renderer(treated, how);
  const out = silence(renderer.channels, renderer.length);
  for (let at = 0; at < renderer.length; at += portion) renderer.read(out.map((samples) => samples.subarray(at, at + portion)));
  return out;
}
const loudness = (sound: Samples[]) => {
  const meter = new LoudnessMeter(rate, sound.length);
  meter.push(sound);
  return meter.integrated;
};
const peak = (sound: Samples[]) => {
  const meter = new PeakMeter(sound.length);
  meter.push(sound);
  return meter.finish();
};
const part = (sound: Samples[], from: number, to: number) => sound.map((samples) => samples.slice(Math.round(from * rate), Math.round(to * rate)));
const furthest = (a: Samples, b: Samples) => a.reduce((most, value, at) => Math.max(most, Math.abs(value - b[at])), 0);

describe("first listen to the sample", () => {
  it("finds its pauses, its noise, its hum and its click", () => {
    const { facts, pauses } = heard;
    expect(pauses).toHaveLength(4);
    expect(quiet.from).toBeGreaterThan(2);
    expect(quiet.to).toBeLessThan(clickAt + 0.01);
    expect(facts.hum).toBe(50);
    expect(facts.noise).toBeCloseTo(-38.6, 0);
    expect(repairs).toHaveLength(1);
    expect(repairs[0].from / rate).toBeCloseTo(clickAt, 2);
  });
  it("says so when there is no quiet stretch", () => {
    const tone: PCM = { rate, channels: [Float32Array.from({ length: rate * 2 }, (_, at) => 0.3 * Math.sin(at / 20))] };
    expect(listen(tone, grainsOf(tone)).facts.quiet).toBeNull();
    expect(polished("voice", 100, listen(tone, grainsOf(tone)).facts).noise.on).toBe(false);
  });
});

describe("treated recording", () => {
  it("is the recording itself when every module is off", () => {
    expect(furthest(render(treat(plain), assembly())[0], pcm.channels[0])).toBe(0);
  });
  it("loses most of its noise and keeps the voice", () => {
    const out = render(treat({ ...full, level: { ...full.level, on: false }, limiter: { ...full.limiter, on: false } }), assembly());
    const before = loudness(part(pcm.channels, 4.6, 5.9));
    expect(loudness(part(out, 4.6, 5.9))).toBeLessThan(before - 28);
    expect(Math.abs(loudness(part(out, 6.1, 7.2)) - loudness(part([speak()], 6.1, 7.2)))).toBeLessThan(1);
    // The click stood 20 dB above everything else.
    expect(peak(part(pcm.channels, 2.7, 2.74))).toBeGreaterThan(-5);
    expect(peak(part(out, 2.7, 2.74))).toBeLessThan(-45);
  });
  it("is the same in one go, in portions and after a jump", () => {
    const treated = treat(full);
    const whole = silence(1, length);
    treated.read(0, whole);
    const again = treat(full);
    const parts = silence(1, length);
    for (let at = 0; at < length; at += 999) again.read(at, parts.map((samples) => samples.subarray(at, at + 999)));
    expect(furthest(parts[0], whole[0])).toBe(0);
    const jump = silence(1, 5000);
    treat(full).read(280_000, jump);
    expect(furthest(jump[0], whole[0].subarray(280_000, 285_000))).toBeLessThan(0.004);
  });
  it("forgets what does not fit into memory and computes it again", () => {
    const small = new Treated({ pcm, sound: full, profile, repairs }, 60_000);
    const a = silence(1, length);
    const b = silence(1, length);
    small.read(0, a);
    small.read(0, b);
    expect(furthest(a[0], b[0])).toBe(0);
  });
  it("lets you hear what was removed: noise, but hardly any voice", () => {
    const removed = render(treat(full, { removed: true }), assembly());
    expect(Math.abs(loudness(part(removed, 4.6, 5.9)) - loudness(part(pcm.channels, 4.6, 5.9)))).toBeLessThan(1);
    expect(loudness(part(removed, 6.1, 7.2))).toBeLessThan(loudness(part(pcm.channels, 6.1, 7.2)) - 8);
    expect(peak(render(treat(plain, { removed: true }), assembly()))).toBe(Number.NEGATIVE_INFINITY);
  });
  it("mixes two channels to one", () => {
    const stereo: PCM = { rate, channels: [pcm.channels[0], pcm.channels[0].map((value) => -value)] };
    const out = render(new Treated({ pcm: stereo, sound: { ...plain, mono: true }, profile: null, repairs: [] }), assembly());
    expect(out).toHaveLength(1);
    expect(peak(out)).toBe(Number.NEGATIVE_INFINITY);
  });
});

describe("result", () => {
  const measured = (sound: Sound, edit: Edit) => {
    const treated = treat(sound);
    const all = silence(treated.channels, length);
    treated.read(0, all);
    const grains = grainsOf({ rate, channels: all });
    const parts = keptParts(edit, heard.pauses);
    const solved = solve(lineUp(grains, parts, edit.fadeIn, edit.fadeOut, edit.reverse), sound);
    const out = render(treated, { parts, fadeIn: edit.fadeIn, fadeOut: edit.fadeOut, reverse: edit.reverse, gain: solved.gain, ceiling: sound.limiter.on ? sound.limiter.ceiling : null });
    return { solved, out };
  };
  it("reaches every loudness target, and the forecast agrees with the rendered sound", () => {
    for (const [target, ceiling] of [[-23, -1], [-16, -1], [-14, -1], [-14, -3]]) {
      const { solved, out } = measured({ ...full, level: { ...full.level, target }, limiter: { on: true, ceiling } }, wholeOf(seconds));
      expect(Math.abs(loudness(out) - target)).toBeLessThan(0.1);
      expect(Math.abs(solved.loudness - loudness(out))).toBeLessThan(0.1);
      expect(peak(out)).toBeLessThanOrEqual(ceiling + 0.02);
      expect(solved.reached).toBe(true);
    }
  });
  it("does so with cuts, short pauses, fades and backwards", () => {
    const edit: Edit = { start: 0.4, end: 8.1, gone: [{ from: 4, to: 4.2 }], pause: 0.4, fadeIn: 0.5, fadeOut: 1, reverse: true };
    const { solved, out } = measured(full, edit);
    expect(out[0].length / rate).toBeLessThan(5);
    expect(Math.abs(loudness(out) + 16)).toBeLessThan(0.15);
    expect(Math.abs(solved.peak - peak(out))).toBeLessThan(0.4);
  });
  it("says so when the target is out of reach", () => {
    const { solved, out } = measured({ ...full, level: { ...full.level, target: -8 }, limiter: { on: true, ceiling: -12 } }, wholeOf(seconds));
    expect(solved.reached).toBe(false);
    expect(peak(out)).toBeLessThanOrEqual(-11.9);
  });
  it("normalizes the peak, and applies a plain gain", () => {
    const toPeak = measured({ ...plain, level: { on: true, mode: "peak", target: -16, peak: -3, gain: 0 } }, wholeOf(seconds));
    expect(peak(toPeak.out)).toBeCloseTo(-3, 1);
    const gain = measured({ ...plain, level: { on: true, mode: "gain", target: -16, peak: -3, gain: 12 } }, wholeOf(seconds));
    expect(gain.solved.clips).toBe(1);
    expect(peak(gain.out)).toBeCloseTo(peak(pcm.channels) + 12, 1);
  });
  it("goes on seamlessly after a jump", () => {
    const how = assembly({ parts: [{ from: 1, to: 3 }, { from: 5, to: 8 }], gain: 14, ceiling: -1, fadeIn: 0.3 });
    const treated = treat(full);
    const [whole] = render(treated, how);
    const renderer = new Renderer(treated, how);
    for (const at of [0, 77, 50_001, 88_200, 140_000]) {
      renderer.seek(at);
      const piece = silence(1, 3000);
      renderer.read(piece);
      expect(furthest(piece[0], whole.subarray(at, at + 3000))).toBeLessThan(0.002);
    }
  });
  it("plays backwards, sample for sample", () => {
    const [out] = render(treat(plain), assembly({ parts: [{ from: 1, to: 2 }], reverse: true }));
    expect(Array.from(out.slice(0, 50))).toEqual(Array.from(pcm.channels[0].slice(2 * rate - 50, 2 * rate).reverse()));
  });
  it("blends the parts where they meet", () => {
    const tone: PCM = { rate, channels: [new Float32Array(rate).fill(0.5)] };
    const treated = new Treated({ pcm: tone, sound: plain, profile: null, repairs: [] });
    const [out] = render(treated, assembly({ parts: [{ from: 0, to: 0.3 }, { from: 0.6, to: 0.9 }] }));
    expect(out.length).toBe(Math.round(0.6 * rate));
    for (let at = 1; at < out.length; at += 1) expect(Math.abs(out[at] - out[at - 1])).toBeLessThan(0.005);
  });
  it("fades in and out", () => {
    const tone: PCM = { rate, channels: [new Float32Array(rate).fill(1)] };
    const [out] = render(new Treated({ pcm: tone, sound: plain, profile: null, repairs: [] }), assembly({ parts: [{ from: 0, to: 1 }], fadeIn: 0.2, fadeOut: 0.4 }));
    expect(out[0]).toBe(0);
    expect(out[Math.round(0.1 * rate)]).toBeCloseTo(0.5, 2);
    expect(out[Math.round(0.4 * rate)]).toBe(1);
    expect(out[Math.round(0.8 * rate)]).toBeCloseTo(0.5, 2);
  });
  it("counts the places that would clip", () => {
    const loud = Float32Array.from({ length: rate }, (_, at) => ([9000, 9001, 30_000].includes(at) ? 1.4 : 0.1));
    expect(read(lineUp(grainsOf({ rate, channels: [loud] }), [{ from: 0, to: 1 }]), 0, null).clips).toBe(2);
  });
});
