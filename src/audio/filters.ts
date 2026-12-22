// Second-order filters, one after the other: cuts at both ends of the spectrum
// and narrow notches for mains hum.
import type { Samples } from "./pcm";

/** y = b0·x + b1·x₋₁ + b2·x₋₂ − a1·y₋₁ − a2·y₋₂ */
export type Biquad = { b0: number; b1: number; b2: number; a1: number; a2: number };

function shape(rate: number, frequency: number, q: number, zeros: (cos: number) => [number, number, number]): Biquad {
  const angle = (2 * Math.PI * Math.min(frequency, rate * 0.499)) / rate;
  const cos = Math.cos(angle);
  const width = Math.sin(angle) / (2 * q);
  const scale = 1 / (1 + width);
  const [b0, b1, b2] = zeros(cos);
  return { b0: b0 * scale, b1: b1 * scale, b2: b2 * scale, a1: -2 * cos * scale, a2: (1 - width) * scale };
}
export const highPass = (rate: number, frequency: number, q: number): Biquad => shape(rate, frequency, q, (cos) => [(1 + cos) / 2, -(1 + cos), (1 + cos) / 2]);
export const lowPass = (rate: number, frequency: number, q: number): Biquad => shape(rate, frequency, q, (cos) => [(1 - cos) / 2, 1 - cos, (1 - cos) / 2]);
export const notch = (rate: number, frequency: number, q: number): Biquad => shape(rate, frequency, q, (cos) => [1, -2 * cos, 1]);

/** The two halves of a fourth-order Butterworth filter: 24 dB per octave, flat before that. */
const halves = [0.541196100146197, 1.306562964876377];

export type Cuts = {
  /** Corner of the low cut in Hz. 0 switches it off. */
  low: number;
  /** Corner of the high cut in Hz. 0 switches it off. */
  high: number;
  /** Mains frequency to take out, with its harmonics. 0 leaves them. */
  hum: 0 | 50 | 60;
};

export const humHarmonics = 6;

export function filtersFor(cuts: Cuts, rate: number): Biquad[] {
  const filters: Biquad[] = [];
  if (cuts.low > 0) for (const q of halves) filters.push(highPass(rate, cuts.low, q));
  if (cuts.hum) {
    // Every notch is about 4 Hz wide, however high it sits.
    for (let step = 1; step <= humHarmonics && cuts.hum * step < rate * 0.45; step += 1) filters.push(notch(rate, cuts.hum * step, (cuts.hum * step) / 4));
  }
  if (cuts.high > 0 && cuts.high < rate * 0.49) for (const q of halves) filters.push(lowPass(rate, cuts.high, q));
  return filters;
}

/** How loud a frequency comes out, as a factor. */
export function responseAt(filters: readonly Biquad[], rate: number, frequency: number): number {
  const angle = (2 * Math.PI * frequency) / rate;
  const c1 = Math.cos(angle);
  const s1 = Math.sin(angle);
  const c2 = Math.cos(2 * angle);
  const s2 = Math.sin(2 * angle);
  let power = 1;
  for (const { b0, b1, b2, a1, a2 } of filters) {
    const top = (b0 + b1 * c1 + b2 * c2) ** 2 + (b1 * s1 + b2 * s2) ** 2;
    const bottom = (1 + a1 * c1 + a2 * c2) ** 2 + (a1 * s1 + a2 * s2) ** 2;
    power *= top / bottom;
  }
  return Math.sqrt(power);
}

/** Runs a chain of filters over blocks of sound and remembers where it was. */
export class FilterBank {
  private readonly filters: readonly Biquad[];
  /** Two memories for every filter and channel. */
  private readonly memory: Float64Array;

  constructor(filters: readonly Biquad[], channels: number) {
    this.filters = filters;
    this.memory = new Float64Array(filters.length * channels * 2);
  }

  reset(): void {
    this.memory.fill(0);
  }

  process(block: readonly Samples[], count = block[0].length): void {
    const { filters, memory } = this;
    for (let channel = 0; channel < block.length; channel += 1) {
      const samples = block[channel];
      for (let index = 0; index < filters.length; index += 1) {
        const { b0, b1, b2, a1, a2 } = filters[index];
        const at = (channel * filters.length + index) * 2;
        let z1 = memory[at];
        let z2 = memory[at + 1];
        for (let i = 0; i < count; i += 1) {
          const x = samples[i];
          const y = b0 * x + z1;
          z1 = b1 * x - a1 * y + z2;
          z2 = b2 * x - a2 * y;
          samples[i] = y;
        }
        // Endlessly small remainders make processors slow. Silence is silence.
        memory[at] = Math.abs(z1) < 1e-18 ? 0 : z1;
        memory[at + 1] = Math.abs(z2) < 1e-18 ? 0 : z2;
      }
    }
  }
}
