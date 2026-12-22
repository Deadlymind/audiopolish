// The spectrogram: which frequencies sound at which moment.
import { FFT, hannWindow } from "./fft";
import type { Samples } from "./pcm";

export type Look = { /** Seconds of the recording. */ from: number; to: number; /** Columns and rows. */ width: number; height: number; /** Lowest and highest frequency in Hz. */ low: number; high: number };

/** Levels are bytes: 0 is -100 dBFS and 255 is 0 dBFS. */
export const levelOfByte = (value: number): number => (value / 255) * 100 - 100;

/** Rows go from high to low, in even steps of pitch. */
export const rowOf = (frequency: number, { low, high, height }: Pick<Look, "low" | "high" | "height">): number => (1 - Math.log(frequency / low) / Math.log(high / low)) * height;

/**
 * Draws a spectrogram column by column and stops after each one, so other work can go on.
 * `read` fills a list with samples from a position on, already mixed to one channel.
 */
export function* spectrogram(read: (from: number, into: Samples) => void, rate: number, look: Look): Generator<number, Uint8Array<ArrayBuffer>> {
  const { from, to, width, height, low } = look;
  const high = Math.min(look.high, rate / 2);
  const second = (to - from) / width;
  // Wide windows tell neighbouring tones apart, short ones tell when something happened.
  const wanted = rate * Math.min(0.1, Math.max(0.018, second * 14));
  const size = 2 ** Math.round(Math.log2(wanted));
  const fft = new FFT(size);
  const window = hannWindow(size);
  const samples = new Float32Array(size);
  const re = new Float32Array(fft.bins);
  const im = new Float32Array(fft.bins);
  const power = new Float32Array(fft.bins);
  const picture = new Uint8Array(width * height);
  const edges = Float32Array.from({ length: height + 1 }, (_, row) => ((low * (high / low) ** (1 - row / height)) / rate) * size);
  const scale = (4 / size) ** 2;
  for (let column = 0; column < width; column += 1) {
    read(Math.round((from + (column + 0.5) * second) * rate) - size / 2, samples);
    for (let at = 0; at < size; at += 1) samples[at] *= window[at];
    fft.forward(samples, re, im);
    for (let bin = 0; bin < fft.bins; bin += 1) power[bin] = (re[bin] * re[bin] + im[bin] * im[bin]) * scale;
    for (let row = 0; row < height; row += 1) {
      const top = edges[row];
      const bottom = edges[row + 1];
      let value = 0;
      if (top - bottom < 1) {
        // Less than one bin per row: glide from one to the next.
        const place = (top + bottom) / 2;
        const bin = Math.floor(place);
        const part = place - bin;
        const shape = part * part * (3 - 2 * part);
        value = power[bin] * (1 - shape) + (power[bin + 1] ?? 0) * shape;
      } else for (let bin = Math.round(bottom); bin < top && bin < fft.bins; bin += 1) if (power[bin] > value) value = power[bin];
      picture[row * width + column] = Math.max(0, Math.min(255, (10 * Math.log10(value + 1e-10) + 100) * 2.55));
    }
    yield (column + 1) / width;
  }
  return picture;
}
