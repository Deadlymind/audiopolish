// Changes the sample rate: every new sample is a weighted mean of 48 old ones,
// with weights that keep all audible frequencies and let no others in.
import { type Samples, silence } from "./pcm";

/** Half the number of old samples that one new sample is made of, at equal rates. */
const reach = 24;

/** Bessel function of the first kind, for the Kaiser window. */
function bessel(x: number): number {
  let sum = 1;
  let term = 1;
  for (let step = 1; step < 40; step += 1) {
    term *= (x / (2 * step)) ** 2;
    sum += term;
  }
  return sum;
}
const divisor = (a: number, b: number): number => (b ? divisor(b, a % b) : a);

export class Resampler {
  private readonly up: number;
  private readonly down: number;
  private readonly half: number;
  /** For every position between two old samples: its weights. */
  private readonly weights: Float32Array[];
  private held: Samples[];
  /** Position of the next new sample, in steps of 1/up after the first held sample. */
  private at: number;

  constructor(from: number, to: number, channels: number) {
    const common = divisor(from, to);
    this.up = to / common;
    this.down = from / common;
    // Going down needs a longer and lower filter.
    const cutoff = Math.min(1, to / from) * 0.95;
    this.half = Math.ceil(reach / Math.min(1, to / from));
    const beta = 9;
    const scale = bessel(beta);
    this.weights = Array.from({ length: this.up }, (_, phase) => {
      const row = Float32Array.from({ length: this.half * 2 }, (__, index) => {
        const distance = index - this.half + 1 - phase / this.up;
        const x = Math.PI * distance * cutoff;
        const edge = Math.max(0, 1 - (distance / this.half) ** 2);
        return (x === 0 ? cutoff : (Math.sin(x) / x) * cutoff) * (bessel(beta * Math.sqrt(edge)) / scale);
      });
      const sum = row.reduce((total, weight) => total + weight, 0);
      return row.map((weight) => weight / sum);
    });
    this.held = silence(channels, this.half - 1);
    this.at = (this.half - 1) * this.up;
  }

  /** Takes the next old samples and returns the new ones that are ready. */
  push(block: readonly Samples[], count = block[0].length): Samples[] {
    const { up, down, half, weights } = this;
    const before = this.held[0].length;
    const input = this.held.map((held, channel) => {
      const joined = new Float32Array(before + count);
      joined.set(held);
      joined.set(block[channel].subarray(0, count), before);
      return joined;
    });
    const last = before + count - half;
    const ready = Math.max(0, Math.ceil((last * up - this.at) / down));
    const out = silence(input.length, ready);
    input.forEach((samples, channel) => {
      const target = out[channel];
      let { at } = this;
      for (let index = 0; index < ready; index += 1, at += down) {
        const place = Math.floor(at / up);
        const row = weights[at - place * up];
        const first = place - half + 1;
        let sum = 0;
        for (let tap = 0; tap < row.length; tap += 1) sum += samples[first + tap] * row[tap];
        target[index] = sum;
      }
    });
    this.at += ready * down;
    const drop = Math.max(0, Math.floor(this.at / up) - half + 1);
    this.held = input.map((samples) => samples.slice(drop));
    this.at -= drop * up;
    return out;
  }

  /** The last samples, that were still waiting for what comes after them. */
  finish(): Samples[] {
    return this.push(silence(this.held.length, this.half));
  }
}
