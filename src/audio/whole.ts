// From fractions to the whole numbers that files store.
import type { Samples } from "./pcm";

/**
 * Rounds samples to 16 or 24 bits. What was changed on the way gets a whisper of
 * noise (triangular dither), which turns rounding errors into even hiss instead
 * of distortion. Sound that already fits stays exactly as it is.
 */
export class Rounder {
  /** Samples that did not fit and were cut off. */
  clipped = 0;
  private readonly scale: number;
  private state = 1_779_033_703;

  constructor(bits: 16 | 24) {
    this.scale = 2 ** (bits - 1);
  }

  private chance(): number {
    this.state = Math.imul(this.state ^ (this.state >>> 15), 0x2c1b3c6d) + 0x9e3779b9;
    const mixed = this.state ^ (this.state >>> 12);
    return (mixed >>> 0) / 2 ** 32;
  }

  round(samples: Samples, count: number, into: Int32Array): void {
    const { scale } = this;
    let exact = true;
    for (let at = 0; at < count && exact; at += 1) {
      const value = samples[at] * scale;
      exact = value === Math.round(value);
    }
    const most = scale - 1;
    for (let at = 0; at < count; at += 1) {
      const wanted = samples[at] * scale;
      const value = Math.round(exact ? wanted : wanted + this.chance() - this.chance());
      if (value > most) {
        // Full scale itself is one step too much for a whole number. That is no clipping.
        if (wanted > scale) this.clipped += 1;
        into[at] = most;
      } else if (value < -scale) {
        if (wanted < -scale) this.clipped += 1;
        into[at] = -scale;
      } else into[at] = value;
    }
  }
}
