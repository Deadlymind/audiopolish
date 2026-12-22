// The recording in short: for every 64 samples the lowest and highest value,
// the highest point of the wave and the energy the ear notices. That is enough
// to draw it, to find pauses, and to say within a moment how loud the result of
// any gain, limiter, fade and cut will be, without rendering it.
import { FilterBank, highPass, lowPass } from "./filters";
import { fromLufs, highestIn, integrated, kWeighting, loudnessRange, overshoot, peakAround, taps, toLufs } from "./loudness";
import { type Levels, lengthOfParts, levelStep } from "./edits";
import { clamp, percentile, type Samples, type Stretch, toDecibels, toGain } from "./pcm";
import type { Sound } from "./settings";

export const grain = 64;

export type Grains = {
  rate: number;
  /** Samples measured per channel. */
  length: number;
  low: Samples;
  high: Samples;
  /** Highest point of the wave in any channel, between the samples too. */
  peak: Samples;
  /** K-weighted energy, all channels added up. */
  power: Samples;
  /** Energy between 200 Hz and 4 kHz, where voices are. Empty when it was not asked for. */
  band: Samples;
};

const before = 5;
const after = 6;

/** Fills the list while sound streams through from start to end. */
export class GrainMeter {
  readonly grains: Grains;
  private readonly weighting: FilterBank;
  private readonly voices: FilterBank | null;
  private readonly history: Samples[];
  private scratch: Samples[] = [];
  private at = 0;
  private loudest = 0;
  /** Energy of the voices in the left channel, in the right one, and in their mean. */
  private readonly sides = [0, 0, 0];

  constructor(rate: number, channels: number, length: number, withBand = false) {
    const count = Math.ceil(length / grain);
    const list = () => new Float32Array(count);
    this.grains = { rate, length: 0, low: list(), high: list(), peak: list(), power: list(), band: withBand ? list() : new Float32Array(0) };
    this.weighting = new FilterBank(kWeighting(rate), channels);
    this.voices = withBand ? new FilterBank([highPass(rate, 200, 0.7), highPass(rate, 200, 0.7), lowPass(rate, 4000, 0.7)], channels) : null;
    this.history = Array.from({ length: channels }, () => new Float32Array(taps - 1));
  }

  push(block: readonly Samples[], count = block[0].length): void {
    const { low, high, peak, power, band } = this.grains;
    const total = taps - 1 + count;
    if (this.scratch.length !== block.length || this.scratch[0].length < total) this.scratch = block.map(() => new Float32Array(total));
    const start = this.at;
    const last = low.length * grain;
    block.forEach((samples, channel) => {
      const scratch = this.scratch[channel];
      scratch.set(this.history[channel]);
      scratch.set(samples.subarray(0, count), taps - 1);
      for (let index = 0; index < count && start + index < last; ) {
        const cell = Math.floor((start + index) / grain);
        const end = Math.min(count, (cell + 1) * grain - start);
        let least = low[cell];
        let most = high[cell];
        for (; index < end; index += 1) {
          const value = samples[index];
          if (value < least) least = value;
          if (value > most) most = value;
        }
        low[cell] = least;
        high[cell] = most;
      }
      // The points between the samples: only where the wave is high enough to matter.
      for (let index = before; index < total - after; ) {
        const place = start - (taps - 1) + index;
        const cell = Math.floor(place / grain);
        const end = Math.min(total - after, index + (cell + 1) * grain - place);
        const near = highestIn(scratch, index - before, end + after);
        if (near > this.loudest) this.loudest = near;
        if (cell >= 0 && cell < peak.length) {
          let highest = Math.max(peak[cell], highestIn(scratch, index, end));
          if (near * 16 > this.loudest && near * overshoot > highest) for (; index < end; index += 1) highest = Math.max(highest, peakAround(scratch, index));
          peak[cell] = highest;
        }
        index = end;
      }
      this.history[channel].set(scratch.subarray(count, total));
    });
    this.energy(block, count, this.weighting, power);
    if (this.voices) {
      this.energy(block, count, this.voices, band);
      const [left, right] = this.scratch;
      const { sides } = this;
      for (let index = 0; right && index < count; index += 1) {
        sides[0] += left[index] ** 2;
        sides[1] += right[index] ** 2;
        sides[2] += ((left[index] + right[index]) / 2) ** 2;
      }
    }
    this.at += count;
    this.grains.length = Math.min(this.at, last);
  }

  /** The louder of two channels that nearly cancel each other out in one, or null when they go well together. */
  get lone(): 0 | 1 | null {
    const [left, right, mean] = this.sides;
    const louder = Math.max(left, right);
    return louder > 0 && mean < louder / 10 ? (left >= right ? 0 : 1) : null;
  }

  /** Filters a copy of the block and adds its energy to a list. */
  private energy(block: readonly Samples[], count: number, bank: FilterBank, list: Samples): void {
    const { scratch } = this;
    block.forEach((samples, channel) => {
      scratch[channel].set(samples.subarray(0, count));
    });
    bank.process(scratch, count);
    const last = list.length * grain;
    for (const samples of scratch) {
      for (let index = 0; index < count && this.at + index < last; ) {
        const cell = Math.floor((this.at + index) / grain);
        const end = Math.min(count, (cell + 1) * grain - this.at);
        let sum = 0;
        for (; index < end; index += 1) sum += samples[index] * samples[index];
        list[cell] += sum;
      }
    }
  }
}

/** Mean level in dB of every 10 ms. `list` is one of the two lists of energies. */
export function levelsOf({ rate, length }: Grains, list: Samples): Levels {
  const levels = new Float32Array(Math.max(1, Math.floor(length / rate / levelStep)));
  const perStep = (rate * levelStep) / grain;
  for (let step = 0; step < levels.length; step += 1) {
    const first = Math.floor(step * perStep);
    const last = Math.max(first + 1, Math.floor((step + 1) * perStep));
    let sum = 0;
    for (let cell = first; cell < last; cell += 1) sum += list[cell] ?? 0;
    levels[step] = 10 * Math.log10(sum / ((last - first) * grain) + 1e-13);
  }
  return levels;
}

/** A smooth way up from 0 to 1. */
export const fadeShape = (part: number): number => Math.sin((Math.PI / 2) * clamp(part)) ** 2;

/** Peaks and energies in the order of the result, with its cuts and fades. */
export type Line = { rate: number; peak: Samples; power: Samples };

export function lineUp(grains: Grains, parts: readonly Stretch[], fadeIn = 0, fadeOut = 0, reverse = false): Line {
  const { rate } = grains;
  const seconds = lengthOfParts(parts);
  const count = Math.max(1, Math.round((seconds * rate) / grain));
  const peak = new Float32Array(count);
  const power = new Float32Array(count);
  let part = 0;
  let before = 0;
  for (let index = 0; index < count; index += 1) {
    const time = ((index + 0.5) * grain) / rate;
    while (part + 1 < parts.length && time - before >= parts[part].to - parts[part].from) {
      before += parts[part].to - parts[part].from;
      part += 1;
    }
    const cell = Math.min(grains.peak.length - 1, Math.floor(((parts[part].from + time - before) * rate) / grain));
    const at = reverse ? count - 1 - index : index;
    const moment = ((at + 0.5) * grain) / rate;
    const fade = (fadeIn > 0 ? fadeShape(moment / fadeIn) : 1) * (fadeOut > 0 ? fadeShape((seconds - moment) / fadeOut) : 1);
    peak[at] = grains.peak[cell] * fade;
    power[at] = grains.power[cell] * fade * fade;
  }
  return { rate, peak, power };
}

export type Reading = {
  /** LUFS, dBTP and LU. */
  loudness: number;
  peak: number;
  range: number;
  /** How far the limiter turns down at most, in dB. */
  reduction: number;
  /** Number of places where the wave is higher than a file can hold. */
  clips: number;
};

/** What the limiter does to every grain, as factors. null when the ceiling is never touched. */
function limiting({ rate, peak }: Line, factor: number, ceiling: number | null): Float32Array | null {
  if (ceiling === null) return null;
  const top = toGain(ceiling - 0.1);
  const count = peak.length;
  let highest = 0;
  for (let index = 0; index < count; index += 1) if (peak[index] > highest) highest = peak[index];
  if (highest * factor <= top) return null;
  // In steps of one grain: a ramp before each peak, a slow way back after it.
  const turned = new Float32Array(count);
  const slope = grain / (rate * 0.004);
  let ahead = 1;
  for (let index = count - 1; index >= 0; index -= 1) {
    const value = peak[index] * factor;
    ahead = Math.min(value > top ? top / value : 1, ahead + slope);
    turned[index] = ahead;
  }
  // A peak sits somewhere in its grain, so on average half of the grain is already on the way back. That way is a
  // little quicker here than in the limiter, because a whole grain is turned down where a few samples would do.
  const half = Math.exp(-grain / 2 / (rate * 0.085));
  let level = 1;
  for (let index = 0; index < count; index += 1) {
    const back = 1 - (1 - level) * half;
    level = Math.min(turned[index], 1 - (1 - back) * half);
    turned[index] = level < back ? 1 - (1 - level) * half : level;
  }
  return turned;
}

/** Reads off the result for a gain in dB, and a ceiling in dBTP or null without a limiter. */
export function read(line: Line, gain: number, ceiling: number | null): Reading {
  const { rate, peak, power } = line;
  const factor = toGain(gain);
  const count = peak.length;
  const turned = limiting(line, factor, ceiling);
  const stepSize = Math.round(rate / 10);
  const steps = new Float64Array(Math.max(1, Math.floor((count * grain) / stepSize)));
  let highest = 0;
  let lowest = 1;
  let clips = 0;
  let clipped = -100;
  for (let index = 0; index < count; index += 1) {
    const turn = turned ? turned[index] : 1;
    if (turn < lowest) lowest = turn;
    const level = factor * turn;
    const step = Math.floor(((index + 0.5) * grain) / stepSize);
    if (step < steps.length) steps[step] += power[index] * level * level;
    const value = peak[index] * level;
    if (value > highest) highest = value;
    if (!turned && value > 1) {
      if (index - clipped > 8) clips += 1;
      clipped = index;
    }
  }
  // The model puts a peak a little above the ceiling where a ramp begins. The limiter itself does not.
  if (turned && ceiling !== null) highest = Math.min(highest, toGain(ceiling - 0.1));
  const scale = 1 / (steps.length === 1 ? Math.min(count * grain, stepSize) : stepSize);
  for (let step = 0; step < steps.length; step += 1) steps[step] *= scale;
  return { loudness: integrated(steps), peak: toDecibels(highest), range: loudnessRange(steps), reduction: -toDecibels(lowest), clips };
}

/** What the needles show, for every 20 ms of the result. */
export type Meters = {
  /** Loudness of the last 400 ms in LUFS. */
  loudness: Float32Array<ArrayBuffer>;
  /** Highest point in dBTP. */
  peak: Float32Array<ArrayBuffer>;
  /** How far the limiter turns down, in dB. */
  reduction: Float32Array<ArrayBuffer>;
};
export const meterStep = 0.02;
const perWindow = 20;

export function metersOf(line: Line, gain: number, ceiling: number | null): Meters {
  const { rate, peak, power } = line;
  const factor = toGain(gain);
  const turned = limiting(line, factor, ceiling);
  const count = Math.max(1, Math.ceil((peak.length * grain) / rate / meterStep));
  const energy = new Float64Array(count);
  const highest = new Float32Array(count);
  const reduction = new Float32Array(count);
  const top = ceiling === null ? Number.POSITIVE_INFINITY : toGain(ceiling - 0.1);
  for (let index = 0; index < peak.length; index += 1) {
    const step = Math.min(count - 1, Math.floor(((index + 0.5) * grain) / rate / meterStep));
    const turn = turned ? turned[index] : 1;
    const level = factor * turn;
    energy[step] += power[index] * level * level;
    highest[step] = Math.max(highest[step], Math.min(top, peak[index] * level));
    reduction[step] = Math.max(reduction[step], -toDecibels(turn));
  }
  const loudness = new Float32Array(count);
  let sum = 0;
  for (let step = 0; step < count; step += 1) {
    sum += energy[step] - (step >= perWindow ? energy[step - perWindow] : 0);
    loudness[step] = Math.max(-100, toLufs(Math.max(0, sum) / (rate * meterStep * perWindow)));
  }
  return { loudness, peak: highest.map((value) => Math.max(-100, toDecibels(value))), reduction };
}

/** Loudness of the noise in a quiet stretch, in LUFS: the middle of all grains, so that a breath or a knock does not count. */
export function noiseIn({ rate, power, length }: Grains, { from, to }: Stretch): number {
  const first = Math.max(0, Math.floor((from * rate) / grain));
  const last = Math.min(Math.floor(length / grain), Math.max(first + 1, Math.ceil((to * rate) / grain)));
  // Eight grains together: single ones swing with every wave of the hum.
  const means: number[] = [];
  for (let start = first; start < last; start += 8) {
    let sum = 0;
    const end = Math.min(last, start + 8);
    for (let index = start; index < end; index += 1) sum += power[index];
    means.push(sum / ((end - start) * grain));
  }
  return means.length ? Math.max(-120, toLufs(percentile(means, 0.5))) : -120;
}

/**
 * What the recording may be like without its noise: what its quiet stretch holds is taken off everywhere.
 * Good enough for a first guess at the loudness, until the treated recording is measured.
 */
export function withoutNoise(grains: Grains, quiet: Stretch | null, share: number, scale: number): Grains {
  const { rate } = grains;
  const highest = quiet ? share * percentile(grains.peak.subarray(Math.floor((quiet.from * rate) / grain), Math.ceil((quiet.to * rate) / grain)), 0.95) : 0;
  const noise = quiet ? fromLufs(noiseIn(grains, quiet)) * grain * share : 0;
  const power = grains.power.map((value) => value * scale);
  // Two swings of the mains at a time: a single grain is shorter than one.
  const size = Math.max(1, Math.round((0.04 * rate) / grain));
  for (let start = 0; noise > 0 && start < power.length; start += size) {
    const some = power.subarray(start, start + size);
    const sum = some.reduce((all, value) => all + value, 0);
    const left = sum > 0 ? Math.max(0, 1 - (noise * scale * some.length) / sum) : 0;
    for (let index = 0; index < some.length; index += 1) some[index] *= left;
  }
  return { ...grains, power, peak: grains.peak.map((value) => Math.max(0, value - highest)) };
}

export type Solved = Reading & {
  /** Gain in dB that the level module applies. */
  gain: number;
  /** False when the limiter would have to work so hard that the target is out of reach. */
  reached: boolean;
};

/** The most a limiter may be driven beyond the plain gain, in dB, before it ruins the sound. */
const mostDrive = 12;

/** Finds the gain for the wanted loudness or peak, with the limiter in mind. */
export function solve(line: Line, { level, limiter }: Pick<Sound, "level" | "limiter">): Solved {
  const ceiling = limiter.on ? limiter.ceiling : null;
  const plain = read(line, 0, null);
  if (!level.on || level.mode === "gain") {
    const gain = level.on ? level.gain : 0;
    return { ...read(line, gain, ceiling), gain, reached: true };
  }
  if (level.mode === "peak") {
    const gain = Number.isFinite(plain.peak) ? clamp(level.peak - plain.peak, -60, 60) : 0;
    return { ...read(line, gain, ceiling), gain, reached: true };
  }
  if (!Number.isFinite(plain.loudness)) return { ...plain, gain: 0, reached: false };
  const start = clamp(level.target - plain.loudness, -60, 60);
  let gain = start;
  let reading = read(line, gain, ceiling);
  for (let round = 0; round < 12 && Math.abs(level.target - reading.loudness) > 0.015 && gain < start + mostDrive; round += 1) {
    gain = Math.min(start + mostDrive, gain + (level.target - reading.loudness) * 1.15);
    reading = read(line, gain, ceiling);
  }
  return { ...reading, gain, reached: Math.abs(level.target - reading.loudness) < 0.15 };
}
