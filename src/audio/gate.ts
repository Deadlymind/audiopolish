// A gentle gate: below the threshold the sound is turned down, by three times
// as much as it falls short, until the chosen reduction is reached.
import { type Samples, silence, toDecibels } from "./pcm";

export type GateSettings = {
  /** Level in dBFS below which sound is turned down. */
  threshold: number;
  /** The most it is turned down, in dB. */
  range: number;
};

/** Seconds: how fast it opens, how long it stays open, how slowly it closes, and how fast the level falls. */
const opens = 0.002;
const holds = 0.08;
const closes = 0.12;
const falls = 0.03;
/** The level is looked at once every 32 samples; the gain glides in between. */
const grain = 32;
const steepness = 2;

/** What comes out for a level that goes in, both in dB. For the curve on the module. */
export const gated = (level: number, { threshold, range }: GateSettings): number => level - Math.min(range, Math.max(0, (threshold - level) * steepness));

/** Levels counted in steps of 1 dB, from -90 dBFS to 0. */
export const histogramSize = 90;
export const histogramBin = (level: number): number => Math.max(0, Math.min(histogramSize - 1, Math.floor(level + histogramSize)));

export class Gate {
  readonly latency: number;
  /** How often each level arrived. */
  readonly seen = new Float32Array(histogramSize);
  private readonly settings: GateSettings;
  private readonly size: number;
  private readonly held: Samples[];
  private readonly fade: { opens: number; closes: number; falls: number };
  private readonly holdFor: number;
  private level = 0;
  private open = 0;
  /** Gain in dB, now and one grain ago. */
  private gain = 0;

  constructor(rate: number, channels: number, size: number, settings: GateSettings) {
    this.settings = settings;
    this.size = size;
    this.latency = size;
    this.held = silence(channels, size);
    const per = (seconds: number) => 1 - Math.exp(-grain / (rate * seconds));
    this.fade = { opens: per(opens), closes: per(closes), falls: Math.exp(-grain / (rate * falls)) };
    this.holdFor = Math.ceil((rate * holds) / grain);
  }

  reset(): void {
    for (const samples of this.held) samples.fill(0);
    this.level = 0;
    this.open = 0;
    this.gain = 0;
  }

  /** Works in place, one block late: that is how it opens before the first word. */
  process(block: readonly Samples[]): void {
    const { size, held, fade, settings } = this;
    for (let start = 0; start < size; start += grain) {
      const end = Math.min(size, start + grain);
      let highest = 0;
      for (const samples of block) {
        for (let at = start; at < end; at += 1) {
          const value = Math.abs(samples[at]);
          if (value > highest) highest = value;
        }
      }
      this.level = Math.max(highest, this.level * fade.falls);
      const level = toDecibels(this.level);
      this.seen[histogramBin(level)] += 1;
      let target = gated(level, settings) - level;
      if (!Number.isFinite(target)) target = -settings.range;
      if (target > -0.5) this.open = this.holdFor;
      else if (this.open > 0) {
        this.open -= 1;
        target = Math.max(target, this.gain);
      }
      const before = this.gain;
      this.gain += (target - before) * (target > before ? fade.opens : fade.closes);
      const from = 10 ** (before / 20);
      const to = 10 ** (this.gain / 20);
      for (let channel = 0; channel < block.length; channel += 1) {
        const samples = block[channel];
        const waiting = held[channel];
        for (let at = start; at < end; at += 1) {
          const value = waiting[at];
          waiting[at] = samples[at];
          samples[at] = value * (from + ((to - from) * (at - start + 1)) / (end - start));
        }
      }
    }
  }
}
