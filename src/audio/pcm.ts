// Sound in memory: one array of samples per channel, from -1 to 1.

/** Samples in memory of their own, so they can move between threads without a copy. */
export type Samples = Float32Array<ArrayBuffer>;
export type PCM = { rate: number; channels: Samples[] };
/** A part of a recording, in seconds. */
export type Stretch = { from: number; to: number };

export const clamp = (value: number, low = 0, high = 1): number => Math.min(high, Math.max(low, value));
export const mix = (a: number, b: number, part: number): number => a + (b - a) * part;
export const toGain = (decibels: number): number => 10 ** (decibels / 20);
export const toDecibels = (gain: number): number => (gain > 0 ? 20 * Math.log10(gain) : Number.NEGATIVE_INFINITY);
export const lengthOf = (pcm: PCM): number => pcm.channels[0].length / pcm.rate;
export const silence = (channels: number, frames: number): Samples[] => Array.from({ length: channels }, () => new Float32Array(frames));

/** The value below which the given part of a list lies. Not a number for an empty list. */
export function percentile(values: ArrayLike<number>, part: number): number {
  if (!values.length) return Number.NaN;
  const sorted = Float64Array.from(values).sort();
  return sorted[Math.min(sorted.length - 1, Math.floor(clamp(part) * sorted.length))];
}
