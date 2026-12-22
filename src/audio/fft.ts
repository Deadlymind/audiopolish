// The fast Fourier transform for real signals. N samples are folded into N/2
// complex ones, which halves the work, and two rounds of butterflies are done
// in one go, which saves a quarter of the multiplications.

type Round = { reach: number; turns: Float64Array };

export class FFT {
  readonly size: number;
  /** Number of frequency bins, from 0 Hz to half the sample rate. */
  readonly bins: number;
  private readonly order: Uint32Array;
  private readonly rounds: readonly Round[];
  /** True when one plain round has to go first, because the size is no power of four. */
  private readonly odd: boolean;
  private readonly cos: Float64Array;
  private readonly sin: Float64Array;
  private readonly re: Float64Array;
  private readonly im: Float64Array;

  constructor(size: number) {
    if (size < 8 || size & (size - 1)) throw new Error("The size of a transform is a power of two.");
    this.size = size;
    this.bins = size / 2 + 1;
    const half = size / 2;
    const bits = Math.log2(half);
    this.order = Uint32Array.from({ length: half }, (_, index) => {
      let turned = 0;
      for (let bit = 0; bit < bits; bit += 1) turned |= ((index >> bit) & 1) << (bits - 1 - bit);
      return turned;
    });
    this.odd = bits % 2 === 1;
    const rounds: Round[] = [];
    for (let reach = this.odd ? 2 : 1; reach < half; reach *= 4) {
      const turns = new Float64Array(reach * 6);
      for (let turn = 0; turn < reach; turn += 1) {
        const angle = (-Math.PI * turn) / reach;
        turns.set([angle, angle / 2, angle * 1.5].flatMap((one) => [Math.cos(one), Math.sin(one)]), turn * 6);
      }
      rounds.push({ reach, turns });
    }
    this.rounds = rounds;
    this.cos = Float64Array.from({ length: half }, (_, index) => Math.cos((2 * Math.PI * index) / size));
    this.sin = Float64Array.from({ length: half }, (_, index) => Math.sin((2 * Math.PI * index) / size));
    this.re = new Float64Array(half);
    this.im = new Float64Array(half);
  }

  /** A complex transform in place, for input in bit-reversed order. Swapping the parts turns it around. */
  private butterflies(re: Float64Array, im: Float64Array): void {
    const count = re.length;
    if (this.odd) {
      for (let at = 0; at < count; at += 2) {
        const r = re[at + 1];
        const i = im[at + 1];
        re[at + 1] = re[at] - r;
        im[at + 1] = im[at] - i;
        re[at] += r;
        im[at] += i;
      }
    }
    for (const { reach, turns } of this.rounds) {
      const jump = reach * 4;
      for (let block = 0; block < count; block += jump) {
        for (let a = block, end = block + reach, w = 0; a < end; a += 1, w += 6) {
          const b = a + reach;
          const c = b + reach;
          const d = c + reach;
          const r1 = re[b] * turns[w] - im[b] * turns[w + 1];
          const i1 = re[b] * turns[w + 1] + im[b] * turns[w];
          const r2 = re[c] * turns[w + 2] - im[c] * turns[w + 3];
          const i2 = re[c] * turns[w + 3] + im[c] * turns[w + 2];
          const r3 = re[d] * turns[w + 4] - im[d] * turns[w + 5];
          const i3 = re[d] * turns[w + 5] + im[d] * turns[w + 4];
          const sumRe = re[a] + r1;
          const sumIm = im[a] + i1;
          const gapRe = re[a] - r1;
          const gapIm = im[a] - i1;
          const farRe = r2 + r3;
          const farIm = i2 + i3;
          const offRe = r2 - r3;
          const offIm = i2 - i3;
          re[a] = sumRe + farRe;
          im[a] = sumIm + farIm;
          re[c] = sumRe - farRe;
          im[c] = sumIm - farIm;
          re[b] = gapRe + offIm;
          im[b] = gapIm - offRe;
          re[d] = gapRe - offIm;
          im[d] = gapIm + offRe;
        }
      }
    }
  }

  /** From `size` samples to `bins` complex numbers. */
  forward(input: Float32Array | Float64Array, outRe: Float32Array, outIm: Float32Array): void {
    const { re, im, order, cos, sin } = this;
    const half = re.length;
    for (let index = 0; index < half; index += 1) {
      const from = order[index] * 2;
      re[index] = input[from];
      im[index] = input[from + 1];
    }
    this.butterflies(re, im);
    outRe[0] = re[0] + im[0];
    outIm[0] = 0;
    outRe[half] = re[0] - im[0];
    outIm[half] = 0;
    for (let index = 1; index <= half / 2; index += 1) {
      const other = half - index;
      const evenRe = (re[index] + re[other]) / 2;
      const evenIm = (im[index] - im[other]) / 2;
      const oddRe = (im[index] + im[other]) / 2;
      const oddIm = (re[other] - re[index]) / 2;
      const c = cos[index];
      const s = sin[index];
      const r = oddRe * c + oddIm * s;
      const i = oddIm * c - oddRe * s;
      outRe[index] = evenRe + r;
      outIm[index] = evenIm + i;
      outRe[other] = evenRe - r;
      outIm[other] = i - evenIm;
    }
  }

  /** The way back: `bins` complex numbers to `size` samples. */
  inverse(inRe: Float32Array, inIm: Float32Array, output: Float32Array | Float64Array): void {
    const { re, im, order, cos, sin } = this;
    const half = re.length;
    for (let index = 0; index < half; index += 1) {
      const other = half - index;
      const evenRe = inRe[index] + inRe[other];
      const evenIm = inIm[index] - inIm[other];
      const turnedRe = inRe[index] - inRe[other];
      const turnedIm = inIm[index] + inIm[other];
      const c = cos[index];
      const s = sin[index];
      const to = order[index];
      re[to] = evenRe - (turnedRe * s + turnedIm * c);
      im[to] = evenIm + (turnedRe * c - turnedIm * s);
    }
    // The same butterflies run backwards when real and imaginary parts change places.
    this.butterflies(im, re);
    const scale = 1 / this.size;
    for (let index = 0; index < half; index += 1) {
      output[index * 2] = re[index] * scale;
      output[index * 2 + 1] = im[index] * scale;
    }
  }
}

/** Half of a Hann window, applied before and after the transform. Windows a quarter apart add up to 2. */
export const sineWindow = (size: number): Float32Array => Float32Array.from({ length: size }, (_, index) => Math.sin((Math.PI * index) / size));
export const hannWindow = (size: number): Float32Array => Float32Array.from({ length: size }, (_, index) => Math.sin((Math.PI * index) / size) ** 2);

/** Window length for looking at sound: about 46 ms, whatever the sample rate. */
export const frameSizeFor = (rate: number): number => 2 ** Math.round(Math.log2(rate * 0.0464));
