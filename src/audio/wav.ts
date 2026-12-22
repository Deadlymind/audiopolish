// WAV files: reading every common kind, and writing 16 and 24 bits.
import { ascii, type Bytes, pack } from "./bytes";
import type { Samples } from "./pcm";
import { Rounder } from "./whole";

export type WavHeader = {
  rate: number;
  channels: number;
  bits: number;
  /** True for floating-point samples. */
  float: boolean;
  /** Where the samples begin and how many bytes they take. */
  start: number;
  size: number;
};

/** Reads the header from the first bytes of a file. null when it is no WAV file this can read. */
export function readWavHeader(bytes: Uint8Array, fileSize: number): WavHeader | null {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const tag = (at: number) => (at + 4 <= bytes.length ? String.fromCharCode(...bytes.subarray(at, at + 4)) : "");
  if (!["RIFF", "RF64"].includes(tag(0)) || tag(8) !== "WAVE") return null;
  let format: Omit<WavHeader, "start" | "size"> | null = null;
  for (let at = 12; at + 8 <= bytes.length; ) {
    const name = tag(at);
    const size = view.getUint32(at + 4, true);
    if (name === "fmt " && at + 24 <= bytes.length) {
      let kind = view.getUint16(at + 8, true);
      // The extended form keeps the real kind at the start of a long number.
      if (kind === 0xfffe && at + 34 <= bytes.length) kind = view.getUint16(at + 32, true);
      const channels = view.getUint16(at + 10, true);
      const rate = view.getUint32(at + 12, true);
      const bits = view.getUint16(at + 20, true) * 8 / Math.max(1, channels);
      const known = kind === 1 ? [8, 16, 24, 32].includes(bits) : kind === 3 && [32, 64].includes(bits);
      if (!known || !channels || rate < 1000 || rate > 768_000) return null;
      format = { rate, channels, bits, float: kind === 3 };
    }
    if (name === "data") {
      if (!format) return null;
      const start = at + 8;
      const frame = (format.channels * format.bits) / 8;
      // Recorders that were cut off leave a size of 0 or -1: then the file ends where it ends.
      const there = size === 0 || size === 0xffffffff ? fileSize - start : Math.min(size, fileSize - start);
      return { ...format, start, size: Math.floor(there / frame) * frame };
    }
    at += 8 + size + (size % 2);
  }
  return null;
}

/** Turns some bytes of samples into numbers and puts them into the channels from a position on. */
export function readWavSamples(bytes: Bytes, { channels, bits, float }: WavHeader, into: readonly Samples[], position: number): void {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const size = bits / 8;
  const step = size * channels;
  const count = Math.min(Math.floor(bytes.length / step), into[0].length - position);
  for (let channel = 0; channel < channels; channel += 1) {
    const samples = into[channel];
    let at = channel * size;
    for (let index = 0; index < count; index += 1, at += step) {
      let value = 0;
      if (float) value = bits === 32 ? view.getFloat32(at, true) : view.getFloat64(at, true);
      else if (bits === 16) value = view.getInt16(at, true) / 32_768;
      else if (bits === 24) value = (view.getUint16(at, true) + view.getInt8(at + 2) * 65_536) / 8_388_608;
      else if (bits === 8) value = (view.getUint8(at) - 128) / 128;
      else value = view.getInt32(at, true) / 2_147_483_648;
      samples[position + index] = Number.isFinite(value) ? value : 0;
    }
  }
}

export const wavSize = (frames: number, channels: number, bits: 16 | 24): number => {
  const size = (frames * channels * bits) / 8;
  return 44 + size + (size % 2);
};

/** Takes the sound in portions and gives the parts of a WAV file. */
export class WavWriter {
  readonly rounder: Rounder;
  private readonly parts: Bytes[] = [];
  private readonly rate: number;
  private readonly channels: number;
  private readonly bits: 16 | 24;
  private size = 0;

  constructor(rate: number, channels: number, bits: 16 | 24) {
    this.rate = rate;
    this.channels = channels;
    this.bits = bits;
    this.rounder = new Rounder(bits);
  }

  push(block: readonly Samples[], count: number): void {
    const size = this.bits / 8;
    const step = size * this.channels;
    const bytes = new Uint8Array(count * step);
    const whole = new Int32Array(count);
    block.forEach((samples, channel) => {
      this.rounder.round(samples, count, whole);
      let at = channel * size;
      for (let index = 0; index < count; index += 1, at += step) {
        const value = whole[index];
        bytes[at] = value;
        bytes[at + 1] = value >> 8;
        if (size === 3) bytes[at + 2] = value >> 16;
      }
    });
    this.parts.push(bytes);
    this.size += bytes.length;
  }

  finish(): Bytes[] {
    const { rate, channels, bits, size } = this;
    const step = (channels * bits) / 8;
    const pad = size % 2;
    const header = pack(ascii("RIFF"), [36 + size + pad, -4], ascii("WAVEfmt "), [16, -4], [1, -2], [channels, -2], [rate, -4], [rate * step, -4], [step, -2], [bits, -2], ascii("data"), [size, -4]);
    return pad ? [header, ...this.parts, new Uint8Array(1)] : [header, ...this.parts];
  }
}
