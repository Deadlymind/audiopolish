// FLAC: the same samples as a WAV file in about half the space. Every block is
// predicted from the samples before it, and only the small differences are kept.
import { ascii, type Bytes, crc16, crc8, pack } from "./bytes";
import type { Samples } from "./pcm";
import { Rounder } from "./whole";

const blockSize = 4096;
const rateCodes: Record<number, number> = { 88_200: 1, 176_400: 2, 192_000: 3, 8000: 4, 16_000: 5, 22_050: 6, 24_000: 7, 32_000: 8, 44_100: 9, 48_000: 10, 96_000: 11 };

/** Writes numbers with any number of bits. */
class Bits {
  private bytes: Bytes = new Uint8Array(blockSize * 4);
  private length = 0;
  private held = 0;
  private free = 8;

  private byte(value: number): void {
    if (this.length === this.bytes.length) {
      const more = new Uint8Array(this.bytes.length * 2);
      more.set(this.bytes);
      this.bytes = more;
    }
    this.bytes[this.length] = value;
    this.length += 1;
  }
  /** Up to 32 bits, negative numbers as two's complement. */
  put(value: number, count: number): void {
    let left = count;
    while (left > 0) {
      const take = Math.min(left, this.free);
      const part = (value >> (left - take)) & ((1 << take) - 1);
      this.held = (this.held << take) | part;
      this.free -= take;
      left -= take;
      if (this.free === 0) {
        this.byte(this.held & 255);
        this.held = 0;
        this.free = 8;
      }
    }
  }
  /** That many zeros and a one. */
  unary(zeros: number): void {
    let left = zeros;
    while (left >= 24) {
      this.put(0, 24);
      left -= 24;
    }
    this.put(1, left + 1);
  }
  align(): void {
    if (this.free < 8) this.put(0, this.free);
  }
  view(): Bytes {
    return this.bytes.subarray(0, this.length);
  }
  take(): Bytes {
    return this.bytes.slice(0, this.length);
  }
}

/** The number of a frame, written like a letter in UTF-8. */
function coded(value: number): number[] {
  if (value < 0x80) return [value];
  const bytes: number[] = [];
  let rest = value;
  let room = 0x3f;
  while (rest > room) {
    bytes.unshift(0x80 | (rest & 0x3f));
    rest = Math.floor(rest / 64);
    room >>= 1;
  }
  return [((0xff << (7 - bytes.length)) & 0xff) | rest, ...bytes];
}

type Plan = { order: number; residual: Int32Array; partitions: number; parameters: number[]; bits: number };

/** Folds signed numbers into positive ones: 0, -1, 1, -2, 2 become 0, 1, 2, 3, 4. */
const fold = (value: number) => (value < 0 ? -2 * value - 1 : 2 * value);

/** Chooses how to write one channel: the predictor and the split with the fewest bits. */
function planFor(values: Int32Array, bits: number): Plan | "constant" | "verbatim" {
  const count = values.length;
  if (values.every((value) => value === values[0])) return "constant";
  if (count < 32) return "verbatim";
  // Differences of differences, up to four times. The smallest wins.
  let best = 0;
  let least = Number.POSITIVE_INFINITY;
  let current = values;
  const all: Int32Array[] = [];
  for (let order = 0; order <= 4; order += 1) {
    if (order > 0) {
      const next = new Int32Array(count);
      for (let at = order; at < count; at += 1) next[at] = current[at] - current[at - 1];
      current = next;
    }
    all.push(current);
    let sum = 0;
    for (let at = 4; at < count; at += 1) sum += Math.abs(current[at]);
    if (sum < least) {
      least = sum;
      best = order;
    }
  }
  const residual = all[best];
  // Sums for the finest split; coarser ones follow by adding up.
  let finest = 0;
  while (finest < 6 && count % 2 ** (finest + 1) === 0 && count / 2 ** (finest + 1) > 16) finest += 1;
  let sums = new Float64Array(2 ** finest);
  const part = count / sums.length;
  for (let at = best; at < count; at += 1) sums[Math.floor(at / part)] += fold(residual[at]);
  let plan: Plan | null = null;
  for (let split = finest; split >= 0; split -= 1) {
    const length = count / 2 ** split;
    let total = 6 + bits * best;
    const parameters = Array.from(sums, (sum, index) => {
      const size = index === 0 ? length - best : length;
      const mean = sum / size;
      let parameter = mean > 0 ? Math.max(0, Math.floor(Math.log2(mean * 0.6931 + 1e-9)) ) : 0;
      const cost = (one: number) => size * (one + 1) + sum / 2 ** one;
      while (parameter < 30 && cost(parameter + 1) < cost(parameter)) parameter += 1;
      total += 5 + cost(parameter);
      return parameter;
    });
    if (!plan || total < plan.bits) plan = { order: best, residual, partitions: split, parameters, bits: total };
    if (split > 0) sums = Float64Array.from({ length: sums.length / 2 }, (_, index) => sums[index * 2] + sums[index * 2 + 1]);
  }
  return plan && plan.bits < count * bits ? plan : "verbatim";
}
const costOf = (plan: Plan | "constant" | "verbatim", count: number, bits: number): number => (plan === "constant" ? bits : plan === "verbatim" ? count * bits : plan.bits);

function writeChannel(out: Bits, values: Int32Array, bits: number, plan: Plan | "constant" | "verbatim"): void {
  if (plan === "constant") {
    out.put(0, 8);
    out.put(values[0], bits);
    return;
  }
  if (plan === "verbatim") {
    out.put(2, 8);
    for (const value of values) out.put(value, bits);
    return;
  }
  const { order, residual, partitions, parameters } = plan;
  out.put((8 | order) << 1, 8);
  for (let at = 0; at < order; at += 1) out.put(values[at], bits);
  const wide = parameters.some((parameter) => parameter > 14);
  out.put(wide ? 1 : 0, 2);
  out.put(partitions, 4);
  const length = values.length / parameters.length;
  parameters.forEach((parameter, index) => {
    out.put(parameter, wide ? 5 : 4);
    for (let at = Math.max(order, index * length); at < (index + 1) * length; at += 1) {
      const value = fold(residual[at]);
      out.unary(parameter < 31 ? value >>> parameter : 0);
      if (parameter) out.put(value, parameter);
    }
  });
}

/** Takes the sound in portions and gives the parts of a FLAC file. */
export class FlacWriter {
  readonly rounder: Rounder;
  private readonly rate: number;
  private readonly bits: 16 | 24;
  private readonly held: Int32Array[];
  private readonly parts: Bytes[] = [];
  private filled = 0;
  private frames = 0;
  private total = 0;
  private smallest = 0;
  private largest = 0;

  constructor(rate: number, channels: number, bits: 16 | 24) {
    this.rate = rate;
    this.bits = bits;
    this.rounder = new Rounder(bits);
    this.held = Array.from({ length: channels }, () => new Int32Array(blockSize));
  }

  push(block: readonly Samples[], count: number): void {
    for (let done = 0; done < count; ) {
      const part = Math.min(count - done, blockSize - this.filled);
      block.forEach((samples, channel) => {
        this.rounder.round(samples.subarray(done, done + part), part, this.held[channel].subarray(this.filled));
      });
      this.filled += part;
      done += part;
      if (this.filled === blockSize) this.frame();
    }
  }

  private frame(): void {
    const count = this.filled;
    const { bits } = this;
    const channels = this.held.map((values) => values.subarray(0, count));
    let subframes = channels.map((values: Int32Array) => ({ values, bits: bits as number, plan: planFor(values, bits) }));
    let assignment = channels.length - 1;
    if (channels.length === 2) {
      // Two channels are often alike. Then their difference costs less.
      const [left, right] = subframes;
      const side = Int32Array.from(channels[0], (value, at) => value - channels[1][at]);
      const middle = Int32Array.from(channels[0], (value, at) => (value + channels[1][at]) >> 1);
      const apart = { values: side as Int32Array, bits: bits + 1, plan: planFor(side, bits + 1) };
      const mid = { values: middle as Int32Array, bits: bits as number, plan: planFor(middle, bits) };
      const cost = (one: typeof apart) => costOf(one.plan, count, one.bits);
      const ways: [number, (typeof apart)[]][] = [[1, [left, right]], [8, [left, apart]], [9, [apart, right]], [10, [mid, apart]]];
      const [best] = ways.sort((a, b) => cost(a[1][0]) + cost(a[1][1]) - cost(b[1][0]) - cost(b[1][1]));
      [assignment, subframes] = best;
    }
    const whole = count === blockSize;
    const header = [0xff, 0xf8, ((whole ? 12 : 7) << 4) | (rateCodes[this.rate] ?? 0), (assignment << 4) | ((bits === 16 ? 4 : 6) << 1), ...coded(this.frames), ...(whole ? [] : [(count - 1) >> 8, (count - 1) & 255])];
    const out = new Bits();
    for (const byte of header) out.put(byte, 8);
    out.put(crc8(Uint8Array.from(header)), 8);
    for (const { values, bits: size, plan } of subframes) writeChannel(out, values, size, plan);
    out.align();
    out.put(crc16(out.view()), 16);
    const bytes = out.take();
    this.parts.push(bytes);
    this.smallest = this.frames ? Math.min(this.smallest, bytes.length) : bytes.length;
    this.largest = Math.max(this.largest, bytes.length);
    this.frames += 1;
    this.total += count;
    this.filled = 0;
  }

  finish(): Bytes[] {
    if (this.filled) this.frame();
    const { rate, bits, total, held } = this;
    // 20 bits of rate, 3 of channels, 5 of sample size and 36 of length share eight bytes.
    const high = rate * 4096 + (held.length - 1) * 512 + (bits - 1) * 16 + Math.floor(total / 2 ** 32);
    const info = pack(ascii("fLaC"), [0x80, 1], [34, 3], [blockSize, 2], [blockSize, 2], [this.smallest, 3], [this.largest, 3], [high, 4], [total % 2 ** 32, 4], new Uint8Array(16));
    return [info, ...this.parts];
  }
}
