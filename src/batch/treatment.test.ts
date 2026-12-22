import { describe, expect, it } from "vitest";
import { LoudnessMeter } from "@/audio/loudness";
import { type PCM, silence, toDecibels } from "@/audio/pcm";
import { type Facts, noFacts, polished, type Program, type Sound } from "@/audio/settings";
import { readWavHeader, readWavSamples } from "@/audio/wav";
import { concat } from "@/audio/bytes";
import { finish } from "@/engine/steps";
import { Studio } from "@/engine/studio";
import { editFor, firstTreatment, mixedTo, ofProgram, setsLoudness, soundFor, targetFor, type Treatment, withSound } from "./treatment";

const studio = new Studio();
const most = 20_000_000;
const rate = 44_100;
const facts: Facts = { ...noFacts, loudness: -24, peak: -3, quiet: { from: 1, to: 2 }, noise: -60, noisePeak: -50, restPeak: -52, hum: 60, channels: 1 };

/** Sends a recording through the engine the way the page does, and takes the file apart again. */
function treated(pcm: PCM, treatment: Treatment) {
  const opened = finish(studio.open({ source: { pcm }, most }));
  const written = finish(studio.write({ sound: soundFor(treatment, opened), edit: editFor(treatment, opened), output: treatment.output, summed: true }));
  const bytes = concat(written.parts);
  const header = readWavHeader(bytes, bytes.length);
  if (!header) throw new Error("This is no WAV file.");
  const channels = silence(header.channels, written.seconds * header.rate);
  readWavSamples(bytes.subarray(header.start, header.start + header.size), header, channels, 0);
  return { opened, written, channels };
}

/** The highest value of each of some notes that follow each other evenly, in dBFS. */
function peaksOf(samples: ArrayLike<number>, first: number, apart: number, count: number): number[] {
  return Array.from({ length: count }, (_, note) => {
    let highest = 0;
    const from = Math.round((first + note * apart) * rate);
    for (let at = from; at < Math.min(samples.length, from + Math.round(apart * rate)); at += 1) highest = Math.max(highest, Math.abs(samples[at]));
    return toDecibels(highest);
  });
}

describe("one treatment for many recordings", () => {
  it("brings all of them to the same loudness, however loud they were", () => {
    const results = [-9, 6, 19].map((gain) => {
      const opened = finish(studio.open({ source: { sample: "voice", gain }, most }));
      const written = finish(studio.write({ sound: soundFor(firstTreatment, opened), edit: editFor(firstTreatment, opened), output: firstTreatment.output, summed: true }));
      return { before: opened.facts.loudness, after: written.loudness, peak: written.peak, seconds: written.seconds };
    });
    expect(results[2].before - results[0].before).toBeGreaterThan(20);
    for (const { after, peak, seconds } of results) {
      expect(Math.abs(after + 19)).toBeLessThan(0.15);
      expect(peak).toBeLessThanOrEqual(-1);
      // The silence at both ends is gone.
      expect(seconds).toBeLessThan(6.6);
    }
  }, 30_000);

  it("leaves the first and the last note as loud as the others", () => {
    // Eight equal plucked notes after a second of silence. The first came out at -16.3 dB, the last at -6.7, the others at -3.2.
    const samples = new Float32Array(rate * 6);
    for (let note = 0; note < 8; note += 1) {
      const from = Math.round((1 + note * 0.5) * rate);
      for (let at = 0; at < rate * 0.5; at += 1) samples[from + at] = 0.4 * Math.exp(-at / (0.12 * rate)) * Math.sin((2 * Math.PI * 440 * at) / rate);
    }
    for (const program of ["music", "soft"] as const) {
      const treatment = ofProgram(firstTreatment, program);
      const { channels, opened, written } = treated({ rate, channels: [samples] }, treatment);
      const { start } = editFor(treatment, opened);
      expect(written.seconds).toBeLessThan(5);
      const peaks = peaksOf(channels[0], 1 - start, 0.5, 8);
      expect(Math.max(...peaks) - Math.min(...peaks)).toBeLessThan(0.5);
    }
  }, 30_000);

  it("only sets the loudness while the knob stands at 0", () => {
    const opened = finish(studio.open({ source: { sample: "voice" }, most }));
    const sound = soundFor({ ...firstTreatment, amount: 0, target: -23 }, opened);
    expect(sound.noise.on || sound.cuts.on || sound.gate.on).toBe(false);
    expect(sound.level).toMatchObject({ on: true, mode: "loudness", target: -23 });
    expect(sound.limiter.on).toBe(true);
  });

  it("hands over sound where one side is the other one upside down", () => {
    // "Done", and a file of zeros: the mean of both sides is silence.
    const opened = finish(studio.open({ source: { sample: "voice" }, most }));
    expect(opened.channels).toBe(1);
    const side = Float32Array.from({ length: rate * 4 }, (_, at) => (at % rate < rate / 2 ? 0.2 * Math.sin(at * 0.06) * Math.sin(at * 0.0006) : 0));
    const { written, channels, opened: both } = treated({ rate, channels: [side, side.map((value) => -value)] }, firstTreatment);
    expect(both.facts.side).not.toBeNull();
    expect(channels).toHaveLength(1);
    expect(Math.abs(written.loudness + 19)).toBeLessThan(0.3);
  }, 30_000);
});

describe("one channel or two", () => {
  it("is for the visitor to say", () => {
    const stereo = { ...facts, channels: 2 };
    expect(soundFor(firstTreatment, { facts: stereo })).toMatchObject({ mono: true, level: { target: -19 } });
    const two = mixedTo(firstTreatment, false);
    expect(two.target).toBe(-16);
    expect(soundFor(two, { facts: stereo })).toMatchObject({ mono: false, level: { target: -16 } });
    expect(mixedTo(two, true)).toEqual(firstTreatment);
  });
  it("sounds equally loud where a pile holds both", () => {
    const music = ofProgram(firstTreatment, "music");
    expect(music).toMatchObject({ mono: false, target: -14 });
    expect(targetFor(music, 2)).toBe(-14);
    expect(targetFor(music, 1)).toBe(-17);
    // The real thing, as a listener with two speakers hears it.
    const tone = Float32Array.from({ length: rate * 5 }, (_, at) => 0.05 * Math.sin((2 * Math.PI * 997 * at) / rate));
    const heard = [[tone], [tone, tone]].map((channels) => {
      const { channels: result } = treated({ rate, channels }, { ...music, trim: false });
      const meter = new LoudnessMeter(rate, 2);
      meter.push([result[0], result[1] ?? result[0]], result[0].length);
      return meter.integrated;
    });
    expect(Math.abs(heard[0] - heard[1])).toBeLessThan(0.1);
  }, 30_000);
  it("follows the kind of recording until it is chosen", () => {
    const back = (["music", "soft", "voice"] as Program[]).reduce(ofProgram, firstTreatment);
    expect(back).toEqual(firstTreatment);
    const chosen = { ...firstTreatment, target: -23 };
    expect(ofProgram(chosen, "music")).toMatchObject({ mono: false, target: -20 });
    expect(ofProgram(mixedTo(firstTreatment, false), "soft")).toMatchObject({ mono: false, target: -18 });
  });
});

describe("settings from the editor", () => {
  it("are taken over as they were set by hand, but not the place of the noise", () => {
    const own = polished("voice", 70, { ...facts, hum: 50 }, { quiet: { from: 4, to: 5 } });
    const byHand: Sound = { ...own, byHand: true, level: { ...own.level, target: -14, own: true }, cuts: { ...own.cuts, low: 120 } };
    const treatment = withSound(firstTreatment, byHand, 1);
    expect(treatment.target).toBe(-14);
    const sound = soundFor(treatment, { facts });
    expect(sound.noise.quiet).toBeNull();
    expect(sound.cuts).toMatchObject({ low: 120, hum: 60 });
  });
  it("are worked out anew for every recording where only the knob was turned", () => {
    expect(withSound(firstTreatment, polished("music", 40), 2)).toMatchObject({ exact: null, program: "music", amount: 40, target: -14, mono: false });
    // One channel came out 3 LU lower there. Two of them get the full loudness here.
    expect(withSound(firstTreatment, polished("music", 40, facts), 1)).toMatchObject({ target: -14, mono: false });
  });
  it("keep a loudness and a number of channels that were chosen there", () => {
    const own = polished("voice", 70, { ...facts, channels: 2 }, { mono: false });
    const treatment = withSound(firstTreatment, { ...own, level: { ...own.level, target: -23, own: true } }, 2);
    expect(treatment).toMatchObject({ exact: null, mono: false, target: -23 });
    const single = polished("music", 70, facts);
    expect(targetFor(withSound(firstTreatment, { ...single, level: { ...single.level, target: -20, own: true } }, 1), 1)).toBe(-20);
  });
  it("may ask for a level that is not a loudness", () => {
    const own = polished("voice", 50);
    const treatment = withSound(firstTreatment, { ...own, level: { ...own.level, mode: "peak", peak: -6, own: true } }, 2);
    expect(setsLoudness(treatment)).toBe(false);
    expect(soundFor(treatment, { facts }).level).toMatchObject({ mode: "peak", peak: -6 });
  });
});
