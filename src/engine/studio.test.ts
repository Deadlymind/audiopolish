import { crc32 } from "node:zlib";
import { describe, expect, it } from "vitest";
import { type PCM, type Samples, silence, toDecibels, toGain } from "@/audio/pcm";
import { defaultOutput, polished, type Sound, wholeOf } from "@/audio/settings";
import { speak } from "@/audio/voice";
import { readWavHeader, readWavSamples, WavWriter } from "@/audio/wav";
import type { Monitor, Orders, Trouble } from "./orders";
import { finish, type Steps } from "./steps";
import { foldDown, Studio } from "./studio";

const most = 20_000_000;
const studio = new Studio();
const opened = finish(studio.open({ source: { sample: "voice" }, most }));
const { rate, facts, seconds } = opened;
const whole = wholeOf(seconds);
const sound = polished("voice", 100, facts);

/** Runs a job that waits for something, such as a file. */
async function run<T>(steps: Steps<T>): Promise<T> {
  for (;;) {
    const { done, value } = steps.next();
    if (done) return value;
    if (value === "wait") await new Promise((next) => setTimeout(next));
  }
}
const joined = (parts: readonly Uint8Array[]) => new Uint8Array(Buffer.concat(parts));
function samplesOf(parts: readonly Uint8Array[]): PCM {
  const bytes = joined(parts);
  const header = readWavHeader(bytes, bytes.length);
  if (!header) throw new Error("This is no WAV file.");
  const channels = silence(header.channels, (header.size * 8) / header.channels / header.bits);
  readWavSamples(bytes.subarray(header.start, header.start + header.size), header, channels, 0);
  return { rate: header.rate, channels };
}
const file = (channels: Samples[], bits: 16 | 24 = 16, at = 44_100) => {
  const writer = new WavWriter(at, channels.length, bits);
  writer.push(channels, channels[0].length);
  return new Blob(writer.finish());
};
const tone = (length: number, pitch = 440, gain = 0.3) => Float32Array.from({ length }, (_, at) => gain * Math.sin((2 * Math.PI * pitch * at) / 44_100));
const play = (order: Partial<Orders["play"]["order"]>) => ({ turn: 1, sound, edit: whole, monitor: "result" as Monitor, from: 0, to: null, back: 0, loop: false, matched: false, ...order });
/** What a player gets, piece by piece, up to a number of samples. */
function heard(order: Partial<Orders["play"]["order"]>, count = Number.POSITIVE_INFINITY): { samples: Samples; last: boolean } {
  const pieces: Samples[] = [];
  let length = 0;
  let chunk = finish(studio.play(play(order)));
  for (;;) {
    pieces.push(chunk.channels[0]);
    length += chunk.channels[0].length;
    if (chunk.last || length >= count) break;
    chunk = finish(studio.more({ turn: order.turn ?? 1, seconds: 0.25 }));
  }
  const samples = new Float32Array(length);
  let at = 0;
  for (const piece of pieces) {
    samples.set(piece, at);
    at += piece.length;
  }
  return { samples, last: chunk.last };
}
const level = (samples: Samples) => 10 * Math.log10(samples.reduce((sum, value) => sum + value * value, 0) / samples.length + 1e-14);
const highest = (samples: Samples) => toDecibels(samples.reduce((most, value) => Math.max(most, Math.abs(value)), 0));
const furthest = (a: Samples, b: Samples) => a.reduce((worst, value, at) => Math.max(worst, Math.abs(value - b[at])), 0);

describe("a written file", () => {
  const written = finish(studio.write({ sound, edit: whole, output: defaultOutput, summed: true }));
  const { channels } = samplesOf(written.parts);

  it("is as loud as the meters said before", () => {
    const { after } = finish(studio.weigh({ sound, edit: whole }));
    expect(after.reached).toBe(true);
    // One channel, which plays from both speakers: as loud as -16 LUFS in stereo.
    expect(written.channels).toBe(1);
    expect(written.loudness).toBeCloseTo(-19, 1);
    expect(Math.abs(written.loudness - after.loudness)).toBeLessThan(0.1);
    expect(written.peak).toBeLessThanOrEqual(-1);
    expect(written.clipped).toBe(0);
  });
  it("holds what is played, sample for sample", () => {
    const { samples, last } = heard({});
    expect(last).toBe(true);
    expect(samples).toHaveLength(channels[0].length);
    // The file has 24 bits.
    expect(furthest(samples, channels[0])).toBeLessThan(2 ** -22);
  });
  it("comes with the checksum that a ZIP file needs", () => {
    expect(written.sum).toBe(crc32(joined(written.parts)));
  });
  it("follows the edit", () => {
    const edit = { ...whole, start: 1, end: 7.5, gone: [{ from: 3, to: 3.4 }], pause: 0.4, fadeIn: 0.1, fadeOut: 0.2 };
    const { parts, seconds: length } = finish(studio.weigh({ sound, edit }));
    const result = finish(studio.write({ sound, edit, output: { ...defaultOutput, bits: 16 } }));
    expect(parts.length).toBeGreaterThan(2);
    expect(result.seconds).toBeCloseTo(length, 3);
    expect(length).toBeLessThan(5.6);
    expect(samplesOf(result.parts).channels[0][0]).toBeCloseTo(0, 4);
  });
  it("is smaller as FLAC", () => {
    const flac = finish(studio.write({ sound, edit: whole, output: { ...defaultOutput, kind: "flac" } }));
    expect(new TextDecoder().decode(flac.parts[0].subarray(0, 4))).toBe("fLaC");
    expect(flac.size).toBeLessThan(written.size * 0.75);
    expect(flac.loudness).toBeCloseTo(written.loudness, 3);
  });
});

describe("playback", () => {
  const all = heard({}).samples;

  it("can begin anywhere", () => {
    const from = 3.5;
    const { samples } = heard({ from }, rate);
    const start = Math.round(from * rate);
    expect(furthest(samples, all.subarray(start, start + samples.length))).toBeLessThan(0.002);
  });
  it("ends where the marked part ends", () => {
    const { samples, last } = heard({ from: 1, to: 2 });
    expect(last).toBe(true);
    expect(samples).toHaveLength(rate);
  });
  it("goes back to the start of the part in a loop", () => {
    const { samples, last } = heard({ from: 1, to: 1.5, back: 1, loop: true }, rate * 1.2);
    expect(last).toBe(false);
    const half = Math.round(rate / 2);
    expect(furthest(samples.subarray(0, half - 1), samples.subarray(half, 2 * half - 1))).toBeLessThan(0.002);
  });
  it("gives the recording as it was, and as loud as the result if wanted", () => {
    const plain = heard({ monitor: "original" }).samples;
    const matched = heard({ monitor: "original", matched: true }).samples;
    const at = Math.round(1.3 * rate);
    const { after, before } = finish(studio.weigh({ sound, edit: whole }));
    expect(matched[at] / plain[at]).toBeCloseTo(toGain(after.loudness - before.loudness), 1);
  });
  it("compares stereo and mono the way two speakers play them", () => {
    const own = new Studio();
    const both = makeStereo();
    const { facts, seconds } = finish(own.open({ source: { pcm: both }, most }));
    const voice = polished("voice", 80, facts);
    const order = play({ sound: voice, edit: wholeOf(seconds), from: 1.2 });
    const loud = (monitor: Monitor) => {
      const { channels } = finish(own.play({ ...order, monitor, matched: true }));
      // The energy that both speakers give off together.
      return 10 * Math.log10([channels[0], channels[1] ?? channels[0]].reduce((sum, samples) => sum + 10 ** (level(samples) / 10), 0));
    };
    expect(finish(own.play(order)).channels).toHaveLength(1);
    expect(Math.abs(loud("original") - loud("result"))).toBeLessThan(1);
  });
  it("gives only the noise when asked for what is removed", () => {
    const removed = heard({ monitor: "removed" }).samples;
    const between = (samples: Samples, from: number, to: number) => level(samples.subarray(Math.round(from * rate), Math.round(to * rate)));
    // Hum and hiss run through the pauses as well as the words.
    expect(Math.abs(between(removed, 1.2, 1.5) - between(removed, 4.8, 5.6))).toBeLessThan(6);
    expect(between(removed, 4.8, 5.6)).toBeGreaterThan(between(all, 4.8, 5.6) + 10);
    // The click is in there too.
    expect(highest(removed.subarray(Math.round(2.71 * rate), Math.round(2.73 * rate)))).toBeGreaterThan(-1.5);
  });
  it("comes to the right level when the result of a long recording has been measured", () => {
    // Hum at -23 dBFS. The level used to stay 8 dB too low until playback was started anew.
    const own = new Studio();
    const voice = speak();
    const long = Float32Array.from({ length: 3 * voice.length }, (_, at) => voice[at % voice.length] * 0.4 + 0.1 * Math.sin((2 * Math.PI * 50 * at) / rate) + 0.04 * Math.sin((2 * Math.PI * 100 * at) / rate) + 0.0005 * Math.sin(at * at));
    const { facts, seconds } = finish(own.open({ source: { pcm: { rate, channels: [long] } }, most }));
    expect(seconds).toBeGreaterThan(20);
    expect(facts.hum).toBe(50);
    const order = play({ sound: polished("voice", 80, facts), edit: wholeOf(seconds), from: 9.6 });
    const next = (turn: number, length: number) => finish(own.more({ turn, seconds: length })).channels[0];
    finish(own.play(order));
    // The guess at the beginning is close already.
    const guessed = next(1, 1);
    finish(own.weigh({ sound: order.sound, edit: order.edit }));
    next(1, 0.5);
    const measured = next(1, 1);
    finish(own.play({ ...order, turn: 2 }));
    const right = [next(2, 1), next(2, 0.5), next(2, 1)];
    expect(Math.abs(level(guessed) - level(right[0]))).toBeLessThan(2.5);
    expect(Math.abs(level(measured) - level(right[2]))).toBeLessThan(0.05);
  });
  it("has nothing more to say about a run that is over", () => {
    finish(studio.play(play({ turn: 8 })));
    expect(finish(studio.more({ turn: 7, seconds: 1 }))).toEqual({ at: 0, channels: [], last: true });
  });
});

/** The voice on both sides, with a little noise of its own on each. */
const makeStereo = (side = 1): PCM => ({ rate, channels: [1, side].map((sign, channel) => speak().map((value, at) => sign * value + 0.0008 * Math.sin(at * at * (channel + 1)))) });

describe("clicks", () => {
  /** Clicks of three samples on the borders between the portions of two seconds in which they are searched. */
  const borders = [2, 4, 6, 8];
  const intact: PCM = { rate, channels: [speak().map((value, at) => value + 0.0005 * Math.sin(at * at))] };
  const broken: PCM = { rate, channels: [intact.channels[0].slice()] };
  for (const second of borders) [0.35, -0.28, 0.12].forEach((value, at) => {
    broken.channels[0][second * rate + at] += value;
  });
  const own = new Studio();
  const about = finish(own.open({ source: { pcm: broken }, most }));
  const edit = wholeOf(about.seconds);
  const { gate, level: loud, ...rest } = polished("voice", 80, about.facts);
  const sound80: Sound = { ...rest, gate: { ...gate, on: false }, level: { ...loud, on: false } };
  /** What comes out around a second. */
  const around = (studio: Studio, sound: Sound, second: number) => samplesOf(finish(studio.write({ sound, edit, output: defaultOutput })).parts).channels[0].slice(second * rate - 40, second * rate + 40);

  it("are repaired once, also where two portions meet", () => {
    const { clicks } = finish(own.weigh({ sound: sound80, edit }));
    expect(clicks.map((moment) => Math.round(moment))).toEqual(borders);
    // They used to come out at full height, upside down. Now the wave is there that was there before.
    const clean = new Studio();
    finish(clean.open({ source: { pcm: intact }, most }));
    for (const second of borders) expect(furthest(around(own, sound80, second), around(clean, sound80, second))).toBeLessThan(0.01);
  });
  it("stay when the noise module is off, and nobody says otherwise", () => {
    const off: Sound = { ...sound80, noise: { ...sound80.noise, on: false } };
    expect(finish(own.weigh({ sound: off, edit })).clicks).toEqual([]);
    expect(highest(around(own, off, 8))).toBeGreaterThan(-12);
  });
  it("count once when they are in both channels", () => {
    const both = new Studio();
    const [left] = broken.channels;
    const { facts, seconds } = finish(both.open({ source: { pcm: { rate, channels: [left.slice(), left.map((value) => value * 0.8)] } }, most }));
    expect(finish(both.weigh({ sound: polished("voice", 80, facts), edit: wholeOf(seconds) })).clicks).toHaveLength(borders.length);
  });
});

describe("two sides", () => {
  it("that cancel each other out in one channel are not mixed: one of them is used", () => {
    // The left side is the right one upside down. The file used to hold nothing but zeros.
    const own = new Studio();
    const { facts, seconds } = finish(own.open({ source: { pcm: makeStereo(-1) }, most }));
    expect(facts).toMatchObject({ side: 0, channels: 2 });
    const voice = polished("voice", 80, facts);
    const { after } = finish(own.weigh({ sound: voice, edit: wholeOf(seconds) }));
    expect(after).toMatchObject({ reached: true });
    const written = finish(own.write({ sound: voice, edit: wholeOf(seconds), output: defaultOutput }));
    expect(written.channels).toBe(1);
    expect(written.loudness).toBeCloseTo(-19, 1);
  });
  it("that go together are mixed", () => {
    expect(finish(new Studio().open({ source: { pcm: makeStereo() }, most })).facts.side).toBeNull();
  });
});

describe("opening", () => {
  it("reads WAV files piece by piece", async () => {
    const own = new Studio();
    const left = tone(44_100);
    const right = tone(44_100, 660, 0.2);
    const answer = await run(own.open({ source: { file: file([left, right], 24, 48_000) }, most }));
    expect(answer).toMatchObject({ rate: 48_000, channels: 2, had: 2 });
    const back = samplesOf(finish(own.write({ sound: polished("voice", 0), edit: wholeOf(answer.seconds), output: defaultOutput })).parts);
    expect(back.rate).toBe(48_000);
    expect(furthest(back.channels[0], left)).toBeLessThan(2 ** -22);
    expect(furthest(back.channels[1], right)).toBeLessThan(2 ** -22);
  });
  it("leaves a recording alone while the knob stands at 0", () => {
    const { after, before } = finish(studio.weigh({ sound: polished("voice", 0, facts), edit: whole }));
    expect(after.gain).toBe(0);
    expect(after.loudness).toBeCloseTo(before.loudness, 6);
    expect(after.peak).toBeCloseTo(before.peak, 6);
  });
  it("mixes surround sound down to two channels", () => {
    const length = 100;
    const flat = (value: number) => new Float32Array(length).fill(value);
    // Left, right, middle, bass, left behind, right behind.
    const [left, right] = foldDown([flat(0.5), flat(-0.5), flat(0.4), flat(1), flat(0), flat(0)]);
    const share = 1 + 2 * Math.SQRT1_2;
    expect(left[0]).toBeCloseTo((0.5 + 0.4 * Math.SQRT1_2) / share, 6);
    expect(right[0]).toBeCloseTo((-0.5 + 0.4 * Math.SQRT1_2) / share, 6);
  });
  const cases: [Trouble, () => Blob, number][] = [
    ["short", () => file([tone(2000)]), most],
    ["long", () => file([tone(44_100)]), 30_000],
    ["unreadable", () => new Blob([new Uint8Array(5000).fill(7)]), most],
  ];
  it.each(cases)("says when a file is %s", async (reason, make, room) => {
    await expect(run(new Studio().open({ source: { file: make() }, most: room }))).rejects.toMatchObject({ reason });
  });
});

describe("levels", () => {
  const quietly: Sound = { ...polished("voice", 0, facts), level: { on: true, mode: "peak", target: -16, peak: -3, gain: 0 } };
  it("can be set by the peak", () => {
    const { peak, loudness } = finish(studio.write({ sound: quietly, edit: whole, output: defaultOutput }));
    expect(peak).toBeCloseTo(-3, 1);
    expect(loudness).toBeCloseTo(facts.loudness + (-3 - facts.peak), 1);
  });
  it("counts what does not fit into the file", () => {
    const loud: Sound = { ...quietly, level: { ...quietly.level, mode: "gain", gain: 12 } };
    const { after } = finish(studio.weigh({ sound: loud, edit: whole }));
    const { clipped } = finish(studio.write({ sound: loud, edit: whole, output: { ...defaultOutput, bits: 16 } }));
    expect(after.clips).toBeGreaterThan(0);
    expect(clipped).toBeGreaterThan(0);
  });
  it("still knows the levels at the gate when the knob comes back to an earlier place", () => {
    const levels = () => [...finish(studio.weigh({ sound, edit: whole })).levels];
    const first = levels();
    expect(first.some((count) => count > 0)).toBe(true);
    for (const amount of [10, 20, 30, 40, 50, 60, 70, 80]) finish(studio.weigh({ sound: polished("voice", amount, facts), edit: whole }));
    expect(levels()).toEqual(first);
  });
  it("says when the target is out of reach", () => {
    const { after } = finish(studio.weigh({ sound: { ...quietly, limiter: { on: true, ceiling: -12 }, level: { ...quietly.level, mode: "loudness", target: -8 } }, edit: whole }));
    expect(after.reached).toBe(false);
    expect(after.loudness).toBeLessThan(-9);
  });
});
