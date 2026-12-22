// The sample at several positions of the knob, each one really computed. For
// positions in between the picture glides from one to the next.
import { clamp, mix, toGain } from "@/audio/pcm";
import { type Look, levelOfByte, rowOf } from "@/audio/picture";
import type { Sound } from "@/audio/settings";
import { clickAt, sampleSeconds } from "@/audio/voice";
import type { Shape, Weighed } from "@/engine/orders";

/** What the window of the unit shows: the whole sample, from 40 Hz to 16 kHz. */
export const look: Look = { from: 0, to: sampleSeconds, width: 720, height: 192, low: 40, high: 16_000 };
/** Part of the window that belongs to the wave. The rest is for the frequencies. */
export const waveShare = 0.33;

/** What is wrong with the sample, and where in the picture it shows: seconds and Hz. */
export const faults = [
  { name: "Hum", gone: "Hum gone", from: 4.7, to: 5.8, low: 90, high: 110, at: 5.25, line: 100 },
  { name: "Hiss", gone: "Hiss gone", from: 4.7, to: 5.8, low: 4000, high: 8000, at: 5.25, line: 5600 },
  { name: "Click", gone: "Click gone", from: clickAt - 0.01, to: clickAt + 0.01, low: 8000, high: 12_000, at: clickAt, line: 9800 },
] as const;

/** How loud one of them is, in dBFS: the loudest row of its place in the picture. */
export function levelOf(picture: Uint8Array, { from, to, low, high }: (typeof faults)[number]): number {
  const left = Math.floor((from / sampleSeconds) * look.width);
  const right = Math.max(left + 1, Math.ceil((to / sampleSeconds) * look.width));
  const top = Math.floor(rowOf(high, look));
  const bottom = Math.max(top + 1, Math.ceil(rowOf(low, look)));
  let highest = 0;
  for (let row = top; row < bottom; row += 1) {
    let sum = 0;
    for (let column = left; column < right; column += 1) sum += picture[row * look.width + column];
    highest = Math.max(highest, sum / (right - left));
  }
  return levelOfByte(highest);
}

export type View = {
  amount: number;
  /** Bytes of the spectrogram before the gain, and the gain in dB. */
  picture: Uint8Array;
  gain: number;
  /** Lowest and highest value per column, after gain and limiter. */
  wave: Float32Array;
  loudness: number;
  noise: number;
  peak: number;
};

/** Lowest and highest value of the recording for each column between two moments. */
export function columnsOf({ low, high }: Shape, rate: number, from: number, to: number, width: number, gain = 0, ceiling = 0): Float32Array {
  const perSecond = rate / 64;
  const factor = toGain(gain);
  const top = toGain(ceiling);
  const out = new Float32Array(width * 2);
  for (let column = 0; column < width; column += 1) {
    const first = Math.max(0, Math.floor((from + ((to - from) * column) / width) * perSecond));
    const last = Math.min(low.length, Math.max(first + 1, Math.floor((from + ((to - from) * (column + 1)) / width) * perSecond)));
    let least = 0;
    let most = 0;
    for (let index = first; index < last; index += 1) {
      if (low[index] < least) least = low[index];
      if (high[index] > most) most = high[index];
    }
    out[column * 2] = Math.max(-top, least * factor);
    out[column * 2 + 1] = Math.min(top, most * factor);
  }
  return out;
}

export function viewOf(amount: number, sound: Sound, weighed: Weighed, picture: Uint8Array, rate: number, look: Look): View {
  const { after, noise } = weighed;
  return { amount, picture, gain: after.gain, wave: columnsOf(weighed.shape, rate, look.from, look.to, look.width, after.gain, sound.limiter.on ? sound.limiter.ceiling : 0), loudness: after.loudness, noise: noise?.after ?? -80, peak: after.peak };
}

/** The two computed positions around an amount, and how far it lies between them. */
export function around(views: readonly View[], amount: number): { from: View; to: View; part: number } | null {
  if (!views.length) return null;
  let from = views[0];
  let to = views[views.length - 1];
  for (const view of views) {
    if (view.amount <= amount) from = view;
    if (view.amount >= amount) {
      to = view;
      break;
    }
  }
  const gap = to.amount - from.amount;
  return { from, to, part: gap > 0 ? clamp((amount - from.amount) / gap) : 0 };
}

export function between(views: readonly View[], amount: number): View | null {
  const near = around(views, amount);
  if (!near) return null;
  const { from, to, part } = near;
  if (!part) return from;
  if (part === 1) return to;
  const blend = (a: Float32Array, b: Float32Array) => a.map((value, index) => mix(value, b[index], part));
  const picture = new Uint8Array(from.picture.length);
  for (let at = 0; at < picture.length; at += 1) picture[at] = from.picture[at] + (to.picture[at] - from.picture[at]) * part;
  return { amount, picture, gain: mix(from.gain, to.gain, part), wave: blend(from.wave, to.wave), loudness: mix(from.loudness, to.loudness, part), noise: mix(from.noise, to.noise, part), peak: mix(from.peak, to.peak, part) };
}
