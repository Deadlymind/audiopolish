// Second-order filters, one after the other: cuts at both ends of the spectrum
// and narrow notches for mains hum.
import type { Samples } from "./pcm";

/** y = b0·x + b1·x₋₁ + b2·x₋₂ − a1·y₋₁ − a2·y₋₂ */
export type Biquad = { b0: number; b1: number; b2: number; a1: number; a2: number };

function shape(rate: number, frequency: number, q: number, zeros: (cos: number, width: number) => [number, number, number]): Biquad {
  const angle = (2 * Math.PI * Math.min(frequency, rate * 0.499)) / rate;
  const cos = Math.cos(angle);
  const width = Math.sin(angle) / (2 * q);
  const scale = 1 / (1 + width);
  const [b0, b1, b2] = zeros(cos, width);
  return { b0: b0 * scale, b1: b1 * scale, b2: b2 * scale, a1: -2 * cos * scale, a2: (1 - width) * scale };
}
export const highPass = (rate: number, frequency: number, q: number): Biquad => shape(rate, frequency, q, (cos) => [(1 + cos) / 2, -(1 + cos), (1 + cos) / 2]);
export const lowPass = (rate: number, frequency: number, q: number): Biquad => shape(rate, frequency, q, (cos) => [(1 - cos) / 2, 1 - cos, (1 - cos) / 2]);
export const notch = (rate: number, frequency: number, q: number): Biquad => shape(rate, frequency, q, (cos) => [1, -2 * cos, 1]);
export const bandPass = (rate: number, frequency: number, q: number): Biquad => shape(rate, frequency, q, (_, width) => [width, 0, -width]);

/** The two halves of a fourth-order Butterworth filter: 24 dB per octave, flat before that. */
const halves = [0.541196100146197, 1.306562964876377];

/** Mains frequency, or 0 for none. */
export type Hum = 0 | 50 | 60;
export type Cuts = {
  /** Corner of the low cut in Hz. 0 switches it off. */
  low: number;
  /** Corner of the high cut in Hz. 0 switches it off. */
  high: number;
  /** Mains frequency to take out, with its harmonics. 0 leaves them. */
  hum: Hum;
};

export const humHarmonics = 6;

/** One filter for the hum and for each of its harmonics. All are about 4 Hz wide, however high they sit. */
function forHum(hum: Hum, rate: number, make: typeof notch): Biquad[] {
  const filters: Biquad[] = [];
  for (let step = 1; hum && step <= humHarmonics && hum * step < rate * 0.45; step += 1) filters.push(make(rate, hum * step, (hum * step) / 4));
  return filters;
}
export const notchesFor = (hum: Hum, rate: number): Biquad[] => forHum(hum, rate, notch);

export function cutsFor({ low, high }: Pick<Cuts, "low" | "high">, rate: number): Biquad[] {
  const filters: Biquad[] = [];
  if (low > 0) for (const q of halves) filters.push(highPass(rate, low, q));
  if (high > 0 && high < rate * 0.49) for (const q of halves) filters.push(lowPass(rate, high, q));
  return filters;
}

export const filtersFor = (cuts: Cuts, rate: number): Biquad[] => [...notchesFor(cuts.hum, rate), ...cutsFor(cuts, rate)];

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

/** Filters as narrow as these need a moment until they follow the hum. */
type Swinging = Pick<FilterBank, "reset" | "process">;
/** Seconds that they are given for it, and the piece of sound that is repeated until then. */
const swinging = 1;
export const lap = 0.2;

/**
 * Gets filters for the hum ready for the very beginning of a sound, where it would be heard until they
 * follow it. The first moments are played to them over and over: a whole number of swings of 50 and of
 * 60 Hz, as if the hum had been there before.
 */
export function swingIn(filters: Swinging, rate: number, opening: readonly Samples[]): void {
  filters.reset();
  const tenth = Math.round(rate * 0.1);
  const size = Math.min(Math.round(rate * lap), Math.floor(opening[0].length / tenth) * tenth);
  for (let done = 0; size > 0 && done < swinging * rate; done += size) filters.process(opening.map((samples) => samples.slice(0, size)));
}

/**
 * The hum by itself, as the notches take it out. Every tone passes its band twice, which leaves the hum
 * as it is and keeps out the voice right next to it.
 */
export class HumTones implements Swinging {
  private readonly bands: readonly FilterBank[];

  constructor(hum: Hum, rate: number, channels: number) {
    this.bands = forHum(hum, rate, bandPass).map((band) => new FilterBank([band, band], channels));
  }

  reset(): void {
    for (const band of this.bands) band.reset();
  }

  process(block: readonly Samples[]): void {
    const heard = block.map((samples) => samples.slice());
    for (const samples of block) samples.fill(0);
    for (const band of this.bands) {
      const tone = heard.map((samples) => samples.slice());
      band.process(tone);
      block.forEach((samples, channel) => {
        for (let at = 0; at < samples.length; at += 1) samples[at] += tone[channel][at];
      });
    }
  }
}
