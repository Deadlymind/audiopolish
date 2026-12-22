// Noise reduction. A quiet stretch teaches it what the noise sounds like; after
// that every frequency is turned down for as long as it holds nothing but that
// noise. The estimate of the voice is smoothed over time and looked at twice,
// which is what keeps the rest free of chirping "musical noise".
import { FFT, sineWindow } from "./fft";
import { clamp, type Samples, silence, toGain } from "./pcm";

/** Mean power of the noise in every frequency bin. */
export type NoiseProfile = { size: number; power: Float32Array };

/** Learns the noise from sound that holds nothing else. `sound` may be as short as one window. */
export function learnNoise(sound: readonly Samples[], size: number): NoiseProfile {
  const fft = new FFT(size);
  const window = sineWindow(size);
  const power = new Float32Array(fft.bins);
  const frame = new Float32Array(size);
  const re = new Float32Array(fft.bins);
  const im = new Float32Array(fft.bins);
  const length = sound[0].length;
  const count = Math.max(1, Math.floor((length - size) / (size / 4)) + 1);
  for (const samples of sound) {
    for (let index = 0; index < count; index += 1) {
      const start = (index * size) / 4;
      for (let at = 0; at < size; at += 1) frame[at] = (samples[start + at] ?? 0) * window[at];
      fft.forward(frame, re, im);
      for (let bin = 0; bin < fft.bins; bin += 1) power[bin] += (re[bin] * re[bin] + im[bin] * im[bin]) / count;
    }
  }
  // A little wider than measured, so that a hum that drifts stays inside.
  const wide = power.slice();
  for (let bin = 1; bin + 1 < fft.bins; bin += 1) wide[bin] = Math.max(power[bin], (power[bin - 1] + power[bin + 1]) / 2.5);
  return { size, power: wide };
}

export type NoiseSettings = {
  /** The most a frequency is turned down, in dB. */
  reduction: number;
  /** How far above the learned level sound still counts as noise, in dB. */
  sensitivity: number;
};

/** Noise rises above its own average all the time. This much, as a factor of power, still belongs to it. */
const spread = 1.6;
/** How much of the last estimate of the voice carries over to the next window. */
const memory = 0.965;

export class Denoiser {
  readonly latency: number;
  private readonly profile: NoiseProfile;
  private readonly hop: number;
  private readonly fft: FFT;
  private readonly window: Float32Array;
  private readonly floor: number;
  private readonly factor: number;
  /** True to hear what is taken away instead of what stays. */
  private readonly removed: boolean;
  private readonly input: Samples[];
  private readonly output: Samples[];
  private readonly re: Float32Array[];
  private readonly im: Float32Array[];
  private readonly frame: Float32Array;
  /** Power of the voice in the window before, per bin. */
  private readonly voice: Float32Array;
  private readonly gains: Float32Array;

  constructor(profile: NoiseProfile, channels: number, settings: NoiseSettings, removed = false) {
    const { size } = profile;
    this.profile = profile;
    this.hop = size / 4;
    this.latency = size - this.hop;
    this.fft = new FFT(size);
    this.window = sineWindow(size);
    this.floor = toGain(-Math.max(0, settings.reduction));
    this.factor = spread * 10 ** (settings.sensitivity / 10);
    this.removed = removed;
    this.input = silence(channels, size);
    this.output = silence(channels, size);
    this.re = Array.from({ length: channels }, () => new Float32Array(this.fft.bins));
    this.im = Array.from({ length: channels }, () => new Float32Array(this.fft.bins));
    this.frame = new Float32Array(size);
    this.voice = new Float32Array(this.fft.bins);
    this.gains = new Float32Array(this.fft.bins);
  }

  reset(): void {
    for (const samples of [...this.input, ...this.output]) samples.fill(0);
    this.voice.fill(0);
  }

  /** Works in place on blocks of a quarter window, and returns them three blocks later. */
  process(block: readonly Samples[]): void {
    const { input, output, window, frame, fft, hop, re, im, gains, voice, factor, floor } = this;
    const { size, power } = this.profile;
    const { bins } = fft;
    for (let channel = 0; channel < block.length; channel += 1) {
      const samples = input[channel];
      samples.copyWithin(0, hop);
      samples.set(block[channel].subarray(0, hop), size - hop);
      for (let at = 0; at < size; at += 1) frame[at] = samples[at] * window[at];
      fft.forward(frame, re[channel], im[channel]);
    }
    // One decision for all channels keeps every voice at its place between the speakers.
    for (let bin = 0; bin < bins; bin += 1) {
      let heard = 0;
      for (let channel = 0; channel < block.length; channel += 1) heard += re[channel][bin] * re[channel][bin] + im[channel][bin] * im[channel][bin];
      const noise = power[bin] * factor + 1e-12;
      const now = Math.max(heard / noise - 1, 0);
      const guess = (memory * voice[bin]) / noise + (1 - memory) * now;
      const first = guess / (1 + guess);
      // The second look uses the voice just found: beginnings of words are not blurred.
      const again = (first * first * heard) / noise;
      const gain = again / (1 + again);
      voice[bin] = gain * gain * heard;
      gains[bin] = gain;
    }
    const { removed } = this;
    const scale = 0.5;
    for (let channel = 0; channel < block.length; channel += 1) {
      const partRe = re[channel];
      const partIm = im[channel];
      let before = gains[0];
      let here = gains[0];
      for (let bin = 0; bin < bins; bin += 1) {
        const after = gains[Math.min(bins - 1, bin + 1)];
        // Lifted by its neighbours, never pulled down: a narrow partial of a voice keeps its own level.
        const kept = floor + (1 - floor) * clamp(Math.max(here, 0.25 * before + 0.5 * here + 0.25 * after));
        const gain = (removed ? 1 - kept : kept) * scale;
        partRe[bin] *= gain;
        partIm[bin] *= gain;
        before = here;
        here = after;
      }
      fft.inverse(partRe, partIm, frame);
      const sum = output[channel];
      for (let at = 0; at < size; at += 1) sum[at] += frame[at] * window[at];
      block[channel].set(sum.subarray(0, hop));
      sum.copyWithin(0, hop);
      sum.fill(0, size - hop);
    }
  }
}
