// A first listen: how loud the recording is, where it pauses, where nothing but
// noise is heard, and whether the mains hums along.
import { type Click, findClicks, mend } from "./clicks";
import { findPauses, type Levels, levelStep, pauseLevel } from "./edits";
import type { Repair } from "./chain";
import { cutsFor, FilterBank, type Hum, notchesFor, swingIn } from "./filters";
import { frameSizeFor } from "./fft";
import { type Grains, levelsOf, lineUp, read } from "./grains";
import { highestIn } from "./loudness";
import { learnNoise, type NoiseProfile } from "./noise";
import { type PCM, type Samples, type Stretch, toDecibels } from "./pcm";
import type { Facts } from "./settings";

/** Below this there is no noise, only the zeros of a digital silence. */
const nothing = -100;

/** The quietest stretch of the recording, or null when it has none. */
export function quietest(levels: Levels): Stretch | null {
  const level = pauseLevel(levels);
  if (level === null) return null;
  for (const seconds of [0.6, 0.3, 0.15]) {
    const size = Math.round(seconds / levelStep);
    let best = -1;
    let lowest = Number.POSITIVE_INFINITY;
    let sum = 0;
    let silent = 0;
    for (let at = 0; at < levels.length; at += 1) {
      sum += 10 ** (levels[at] / 10);
      if (levels[at] <= nothing) silent += 1;
      if (at >= size) {
        sum -= 10 ** (levels[at - size] / 10);
        if (levels[at - size] <= nothing) silent -= 1;
      }
      if (at >= size - 1 && silent === 0 && sum < lowest) {
        lowest = sum;
        best = at - size + 1;
      }
    }
    const mean = 10 * Math.log10(Math.max(lowest, 1e-14) / size);
    if (best < 0 || mean > level) continue;
    // Longer teaches better: grow while it stays as quiet.
    let from = best;
    let to = best + size;
    const calm = (at: number) => at >= 0 && at < levels.length && levels[at] < mean + 4 && levels[at] > nothing;
    while (to - from < 2 / levelStep && (calm(from - 1) || calm(to))) {
      if (calm(from - 1)) from -= 1;
      if (calm(to)) to += 1;
    }
    // The last breath of a word is not noise: keep away from both ends.
    const margin = Math.min(6, Math.floor((to - from) / 6));
    if (from > 0) from += margin;
    if (to < levels.length) to -= margin;
    return { from: from * levelStep, to: to * levelStep };
  }
  return null;
}

/** Strength of one frequency in dB. */
function strength(samples: Samples, rate: number, frequency: number): number {
  const turn = (2 * Math.PI * frequency) / rate;
  let re = 0;
  let im = 0;
  for (let at = 0; at < samples.length; at += 1) {
    const value = samples[at] * (0.5 - 0.5 * Math.cos((2 * Math.PI * at) / samples.length));
    re += value * Math.cos(turn * at);
    im += value * Math.sin(turn * at);
  }
  return 10 * Math.log10((re * re + im * im) / samples.length ** 2 + 1e-16);
}

/** 50 or 60 when that hum and its harmonics stand out of a stretch of noise, otherwise 0. */
export function findHum(samples: Samples, rate: number): Hum {
  const part = samples.subarray(0, Math.round(rate * 1.2));
  if (part.length < rate * 0.14) return 0;
  const aside = 2 + (2.2 * rate) / part.length;
  const found = ([50, 60] as const).map((hum) => {
    let clear = 0;
    let sum = 0;
    for (const step of [1, 2, 3, 4, 5]) {
      const frequency = hum * step;
      const above = strength(part, rate, frequency) - Math.max(strength(part, rate, frequency - aside), strength(part, rate, frequency + aside));
      if (above > 9) {
        clear += 1;
        sum += above;
      }
    }
    return { hum, score: clear >= 2 ? sum : 0 };
  });
  const [best] = found.sort((a, b) => b.score - a.score);
  return best.score > 0 ? best.hum : 0;
}

/** The side that stands for a recording whose channels cancel each other out in one, null for their mean. */
type Side = Facts["side"];

/** One channel holding a stretch of all channels. */
export function excerpt({ rate, channels }: PCM, { from, to }: Stretch, side: Side = null): Samples {
  const start = Math.max(0, Math.round(from * rate));
  const part = channels.map((samples) => samples.subarray(start, Math.round(to * rate)));
  if (side !== null || part.length === 1) return part[side ?? 0].slice();
  return part[0].map((_, at) => part.reduce((sum, samples) => sum + samples[at], 0) / part.length);
}

/** Seconds before a stretch in which filters can swing in. */
const lead = 0.5;
/** Corner of the low cut, in Hz, that the noise is heard through: about where the knob has it when the gate begins to matter. */
const rumble = 48;

/** Notches the hum out of a piece of sound, in place. */
function withoutHum(sound: readonly Samples[], rate: number, hum: Hum): void {
  const notches = new FilterBank(notchesFor(hum, rate), sound.length);
  swingIn(notches, rate, sound);
  notches.process(sound);
}

/** The highest level of a quiet stretch behind the filters for hum and rumble, in dBFS. The gate comes after them. */
function restIn(pcm: PCM, { from, to }: Stretch, side: Side, hum: Hum): number {
  const { rate } = pcm;
  const before = Math.min(from, lead);
  const sound = [excerpt(pcm, { from: from - before, to }, side)];
  withoutHum(sound, rate, hum);
  new FilterBank(cutsFor({ low: rumble, high: 0 }, rate), 1).process(sound);
  const start = Math.min(sound[0].length / 2, Math.round(Math.max(before, 0.1) * rate));
  return toDecibels(highestIn(sound[0], Math.floor(start), sound[0].length));
}

export type Listened = { facts: Facts; pauses: Stretch[]; levels: Levels };

/** Everything known about a recording after its grains were measured. */
export function listen(pcm: PCM, grains: Grains, side: Side = null): Listened {
  const levels = levelsOf(grains, grains.band);
  const reading = read(lineUp(grains, [{ from: 0, to: grains.length / pcm.rate }]), 0, null);
  const quiet = quietest(levels);
  const noise = quiet ? excerpt(pcm, quiet, side) : null;
  const hum = findHum(noise ?? excerpt(pcm, { from: 0, to: 1.2 }, side), pcm.rate);
  return {
    levels,
    pauses: findPauses(levels),
    facts: {
      loudness: reading.loudness,
      peak: reading.peak,
      quiet,
      noise: noise ? 10 * Math.log10(noise.reduce((sum, value) => sum + value * value, 0) / noise.length + 1e-13) : -100,
      noisePeak: noise ? toDecibels(highestIn(noise, 0, noise.length)) : -100,
      restPeak: quiet ? restIn(pcm, quiet, side, hum) : -100,
      hum,
      channels: pcm.channels.length,
      side,
    },
  };
}

/** Learns the noise of a stretch, for one channel or for all channels together, and behind the notches if the hum is taken out. */
export function learnFrom(pcm: PCM, { from, to }: Stretch, { mono, side = null, hum = 0 }: { mono: boolean; side?: Side; hum?: Hum }): NoiseProfile {
  const { rate } = pcm;
  const size = frameSizeFor(rate);
  const start = Math.round(from * rate);
  const end = Math.max(Math.round(to * rate), start + size);
  const before = hum ? Math.min(start, Math.round(lead * rate)) : 0;
  const sound = mono ? [excerpt(pcm, { from: (start - before) / rate, to: end / rate }, side)] : pcm.channels.map((samples) => samples.slice(start - before, end));
  if (hum) withoutHum(sound, rate, hum);
  return learnNoise(sound.map((samples) => samples.subarray(before)), size);
}

/** Finds the clicks that begin in a part of the recording and works out what belongs in their place. */
export function repairsIn({ rate, channels }: PCM, sensitivity: number, start: number, stop: number): Repair[] {
  return channels.flatMap((samples, channel) => findClicks(samples, rate, sensitivity, channel, start, stop).map((click: Click) => ({ ...click, patch: mend(samples, click) })));
}

