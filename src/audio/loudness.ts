// Loudness after ITU-R BS.1770-5: the sound is weighted the way ears hear it,
// cut into blocks of 400 ms, and the quiet blocks are left out before taking
// the average. True peak after annex 2 of the same recommendation.
import { type Biquad, FilterBank } from "./filters";
import { percentile, type Samples, silence, toDecibels } from "./pcm";

/** The two filters of the K weighting. The recommendation lists them for 48 kHz; this derives them for any rate. */
export function kWeighting(rate: number): Biquad[] {
  const head = Math.tan((Math.PI * 1681.974450955533) / rate);
  const headQ = 0.7071752369554196;
  const high = 10 ** (3.999843853973347 / 20);
  const band = high ** 0.4996667741545416;
  const headScale = 1 / (1 + head / headQ + head * head);
  const low = Math.tan((Math.PI * 38.13547087602444) / rate);
  const lowQ = 0.5003270373238773;
  const lowScale = 1 / (1 + low / lowQ + low * low);
  return [
    {
      b0: (high + (band * head) / headQ + head * head) * headScale,
      b1: 2 * (head * head - high) * headScale,
      b2: (high - (band * head) / headQ + head * head) * headScale,
      a1: 2 * (head * head - 1) * headScale,
      a2: (1 - head / headQ + head * head) * headScale,
    },
    { b0: 1, b1: -2, b2: 1, a1: 2 * (low * low - 1) * lowScale, a2: (1 - low / lowQ + low * low) * lowScale },
  ];
}

/** Mean square of weighted sound to LUFS, and back. */
/** The mean energy that belongs to a loudness, and the way back. */
export const fromLufs = (loudness: number): number => 10 ** ((loudness + 0.691) / 10);
export const toLufs = (power: number): number => (power > 0 ? -0.691 + 10 * Math.log10(power) : Number.NEGATIVE_INFINITY);
const toPower = (lufs: number): number => 10 ** ((lufs + 0.691) / 10);

/** Four steps make one block of 400 ms, so neighbouring blocks share three quarters. */
const stepsPerBlock = 4;
const absoluteGate = toPower(-70);

const blocksOf = (steps: ArrayLike<number>, length = stepsPerBlock): number[] => {
  const blocks: number[] = [];
  for (let at = 0; at + length <= steps.length; at += 1) {
    let sum = 0;
    for (let step = 0; step < length; step += 1) sum += steps[at + step];
    blocks.push(sum / length);
  }
  return blocks;
};
const average = (values: readonly number[]): number => values.reduce((sum, value) => sum + value, 0) / values.length;

/** Integrated loudness in LUFS from the power of each step of 100 ms. */
export function integrated(steps: ArrayLike<number>): number {
  // Less than one block: take what there is.
  const blocks = steps.length < stepsPerBlock ? blocksOf(steps, Math.max(1, steps.length)) : blocksOf(steps);
  const audible = blocks.filter((power) => power > absoluteGate);
  if (!audible.length) return Number.NEGATIVE_INFINITY;
  const gate = average(audible) / 10;
  return toLufs(average(audible.filter((power) => power > gate)));
}

/** Loudness range in LU after EBU Tech 3342: how far quiet and loud passages lie apart. */
export function loudnessRange(steps: ArrayLike<number>): number {
  const blocks = blocksOf(steps, 30).filter((power) => power > absoluteGate);
  if (!blocks.length) return 0;
  const gate = average(blocks) / 100;
  const heard = blocks.filter((power) => power > gate).map(toLufs);
  return percentile(heard, 0.95) - percentile(heard, 0.1);
}

/** Collects the power of every step of 100 ms while sound streams through. */
export class LoudnessMeter {
  readonly steps: number[] = [];
  private readonly weighting: FilterBank;
  private readonly stepSize: number;
  private scratch: Samples[] = [];
  private filled = 0;
  private sum = 0;

  constructor(rate: number, channels: number) {
    this.weighting = new FilterBank(kWeighting(rate), channels);
    this.stepSize = Math.round(rate / 10);
  }

  push(block: readonly Samples[], count = block[0].length, gain = 1): void {
    if (this.scratch.length !== block.length || this.scratch[0].length < count) this.scratch = block.map(() => new Float32Array(count));
    const { scratch } = this;
    for (let channel = 0; channel < block.length; channel += 1) for (let i = 0; i < count; i += 1) scratch[channel][i] = block[channel][i] * gain;
    this.weighting.process(scratch, count);
    for (let i = 0; i < count; ) {
      const part = Math.min(count - i, this.stepSize - this.filled);
      for (const samples of scratch) for (let at = i; at < i + part; at += 1) this.sum += samples[at] * samples[at];
      i += part;
      this.filled += part;
      if (this.filled === this.stepSize) {
        this.steps.push(this.sum / this.stepSize);
        this.sum = 0;
        this.filled = 0;
      }
    }
  }

  /** Loudness of everything so far, in LUFS. */
  get integrated(): number {
    // A clip shorter than one step still has a loudness.
    return integrated(this.steps.length ? this.steps : this.filled ? [this.sum / this.filled] : []);
  }

  /** The last 400 ms, in LUFS. */
  get momentary(): number {
    const last = this.steps.slice(-stepsPerBlock);
    return last.length ? toLufs(average(last)) : Number.NEGATIVE_INFINITY;
  }

  get range(): number {
    return loudnessRange(this.steps);
  }
}

/** Interpolation filter of BS.1770, annex 2: three new samples between each pair, and the sample itself smoothed. */
const phases = [
  [0.001708984375, 0.010986328125, -0.0196533203125, 0.033203125, -0.0594482421875, 0.1373291015625, 0.97216796875, -0.102294921875, 0.047607421875, -0.026611328125, 0.014892578125, -0.00830078125],
  [-0.0291748046875, 0.029296875, -0.0517578125, 0.089111328125, -0.16650390625, 0.465087890625, 0.77978515625, -0.2003173828125, 0.1015625, -0.0582275390625, 0.0330810546875, -0.0189208984375],
];
export const taps = 12;
/** The largest factor by which a value between samples can exceed its neighbours. */
export const overshoot = 2.03;

/**
 * The highest point of the wave around the pair of samples `at` and `at + 1`, wherever it lies.
 * Reads six samples back and six ahead.
 */
export function peakAround(samples: Samples, at: number): number {
  let highest = 0;
  const first = at - 5;
  for (const phase of phases) {
    let forwards = 0;
    let backwards = 0;
    for (let tap = 0; tap < taps; tap += 1) {
      const value = samples[first + tap];
      forwards += phase[tap] * value;
      backwards += phase[taps - 1 - tap] * value;
    }
    highest = Math.max(highest, Math.abs(forwards), Math.abs(backwards));
  }
  return highest;
}

/** Highest absolute sample from `from` up to `to`. */
export function highestIn(samples: Samples, from: number, to: number): number {
  let highest = 0;
  for (let at = from; at < to; at += 1) {
    const value = samples[at];
    if (value > highest) highest = value;
    else if (-value > highest) highest = -value;
  }
  return highest;
}

/** Finds the highest point of a wave that streams through, also between the samples. */
export class PeakMeter {
  /** Highest point so far, as a factor of full scale. */
  highest = 0;
  private readonly history: Samples[];
  private scratch: Samples = new Float32Array(0);

  constructor(channels: number) {
    this.history = Array.from({ length: channels }, () => new Float32Array(taps - 1));
  }

  push(block: readonly Samples[], count = block[0].length): void {
    const length = taps - 1 + count;
    if (this.scratch.length < length) this.scratch = new Float32Array(length);
    const samples = this.scratch;
    let { highest } = this;
    for (let channel = 0; channel < block.length; channel += 1) {
      const history = this.history[channel];
      samples.set(history);
      samples.set(block[channel].subarray(0, count), taps - 1);
      for (let start = 5; start + 6 < length; start += 16) {
        const end = Math.min(start + 16, length - 6);
        // Nothing between these samples can reach the maximum: next.
        if (highestIn(samples, start - 5, end + 6) * overshoot <= highest) continue;
        for (let at = start; at < end; at += 1) highest = Math.max(highest, Math.abs(samples[at]), peakAround(samples, at));
      }
      history.set(samples.subarray(length - (taps - 1), length));
    }
    this.highest = highest;
  }

  /** Lets the last samples through and returns the peak in dBTP. */
  finish(): number {
    this.push(silence(this.history.length, taps));
    return toDecibels(this.highest);
  }
}
