// A true-peak limiter: it looks ahead, turns the sound down before a peak
// arrives and lets it up again slowly. The wave between the samples counts too.
import { highestIn, overshoot, peakAround, taps } from "./loudness";
import { type Samples, silence, toGain } from "./pcm";

/** Seconds to turn down before a peak, and to come back after it. */
const attack = 0.004;
const release = 0.09;
/** Turning a wave down quickly bends it a little. This much room keeps the result under the ceiling. */
const margin = toGain(-0.1);

/**
 * Takes blocks of one fixed size and returns them one block later.
 * Every sample comes out multiplied by a gain that never lets a peak through.
 */
export class Limiter {
  readonly latency: number;
  /** The strongest reduction so far, as a factor. 1 means it had nothing to do. */
  lowest = 1;
  /** The strongest reduction in the block that came out last. */
  now = 1;
  private readonly ceiling: number;
  private readonly size: number;
  private readonly reach: number;
  private readonly ease: number;
  /** Per channel: some history for the interpolation, the block that waits, and the block that arrived. */
  private readonly held: Samples[];
  /** The gain each held sample allows on its own. */
  private readonly allowed: Float32Array;
  private readonly gains: Float32Array;
  private level = 1;

  constructor(rate: number, channels: number, size: number, ceiling: number) {
    this.latency = size;
    this.size = size;
    this.ceiling = ceiling * margin;
    this.reach = Math.max(1, Math.min(size - taps, Math.round(rate * attack)));
    this.ease = Math.exp(-1 / (rate * release));
    this.held = silence(channels, taps + 2 * size);
    this.allowed = new Float32Array(taps + 2 * size).fill(1);
    this.gains = new Float32Array(size);
  }

  reset(): void {
    for (const samples of this.held) samples.fill(0);
    this.allowed.fill(1);
    this.level = 1;
  }

  /** Works in place: `block` goes in and holds the sound from one block earlier afterwards. */
  process(block: readonly Samples[]): void {
    const { size, held, allowed, gains, ceiling, reach, ease } = this;
    const total = taps + 2 * size;
    // Everything moves one block to the left.
    allowed.copyWithin(0, size);
    allowed.fill(1, total - size);
    held.forEach((samples, channel) => {
      samples.copyWithin(0, size);
      samples.set(block[channel].subarray(0, size), total - size);
      // The interpolation needs six samples of the future: it runs that far behind.
      for (let start = total - size - 6; start < total - 6; start += 16) {
        const end = Math.min(start + 16, total - 6);
        if (highestIn(samples, start - 5, end + 6) * overshoot <= ceiling) continue;
        for (let at = start; at < end; at += 1) {
          const near = Math.abs(samples[at]);
          const peak = Math.max(near, peakAround(samples, at));
          if (peak <= ceiling) continue;
          const room = ceiling / peak;
          if (room < allowed[at]) allowed[at] = room;
          if (room < allowed[at + 1]) allowed[at + 1] = room;
        }
      }
    });

    // Backwards: a ramp that arrives at each peak in time.
    const out = taps;
    let ahead = 1;
    const slope = 1 / reach;
    let busy = this.level < 1;
    for (let at = out + size + reach - 1; at >= out + size; at -= 1) ahead = Math.min(allowed[at], ahead + slope);
    for (let index = size - 1; index >= 0; index -= 1) {
      ahead = Math.min(allowed[out + index], ahead + slope);
      gains[index] = ahead;
      if (ahead < 1) busy = true;
    }
    // Forwards: back up again, gently.
    this.now = 1;
    if (busy) {
      let { level, now } = this;
      for (let index = 0; index < size; index += 1) {
        level = Math.min(gains[index], 1 - (1 - level) * ease);
        gains[index] = level;
        if (level < now) now = level;
      }
      this.level = level > 0.99999 ? 1 : level;
      this.now = now;
      this.lowest = Math.min(this.lowest, now);
    }
    held.forEach((samples, channel) => {
      const target = block[channel];
      if (busy) for (let index = 0; index < size; index += 1) target[index] = samples[out + index] * gains[index];
      else target.set(samples.subarray(out, out + size));
    });
  }
}

/** What comes out for a level that goes in, both in dB. For the curve on the module. */
export const limited = (level: number, ceiling: number): number => Math.min(level, ceiling);
