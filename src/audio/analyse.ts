// A first listen: how loud the recording is, where it pauses, where nothing but
// noise is heard, and whether the mains hums along.
import { type Click, findClicks, mend } from "./clicks";
import { findPauses, type Levels, levelStep, pauseLevel } from "./edits";
import type { Repair } from "./chain";
import { frameSizeFor } from "./fft";
import { type Grains, levelsOf, lineUp, read } from "./grains";
import { highestIn } from "./loudness";
import { learnNoise, type NoiseProfile } from "./noise";
import { type PCM, type Samples, type Stretch, toDecibels } from "./pcm";
import type { Facts, Hum } from "./settings";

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

/** One channel holding the mean of a stretch of all channels. */
export function excerpt({ rate, channels }: PCM, { from, to }: Stretch): Samples {
  const start = Math.max(0, Math.round(from * rate));
  const part = channels.map((samples) => samples.subarray(start, Math.round(to * rate)));
  return part[0].map((_, at) => part.reduce((sum, samples) => sum + samples[at], 0) / part.length);
}

export type Listened = { facts: Facts; pauses: Stretch[]; levels: Levels };

/** Everything known about a recording after its grains were measured. */
export function listen(pcm: PCM, grains: Grains): Listened {
  const levels = levelsOf(grains, grains.band);
  const reading = read(lineUp(grains, [{ from: 0, to: grains.length / pcm.rate }]), 0, null);
  const quiet = quietest(levels);
  const noise = quiet ? excerpt(pcm, quiet) : null;
  return {
    levels,
    pauses: findPauses(levels),
    facts: {
      loudness: reading.loudness,
      peak: reading.peak,
      quiet,
      noise: noise ? 10 * Math.log10(noise.reduce((sum, value) => sum + value * value, 0) / noise.length + 1e-13) : -100,
      noisePeak: noise ? toDecibels(highestIn(noise, 0, noise.length)) : -100,
      hum: findHum(noise ?? excerpt(pcm, { from: 0, to: 1.2 }), pcm.rate),
    },
  };
}

/** Learns the noise of a stretch, for one mixed channel or for all channels together. */
export function learnFrom(pcm: PCM, { from, to }: Stretch, mono: boolean): NoiseProfile {
  const size = frameSizeFor(pcm.rate);
  const start = Math.round(from * pcm.rate);
  const end = Math.max(Math.round(to * pcm.rate), start + size);
  const sound = mono ? [excerpt(pcm, { from: start / pcm.rate, to: end / pcm.rate })] : pcm.channels.map((samples) => samples.slice(start, end));
  return learnNoise(sound, size);
}

/** Finds clicks in a part of the recording and works out what belongs in their place. */
export function repairsIn({ rate, channels }: PCM, sensitivity: number, start: number, stop: number): Repair[] {
  return channels.flatMap((samples, channel) => findClicks(samples, rate, sensitivity, channel, start, stop).map((click: Click) => ({ ...click, patch: mend(samples, click) })));
}

