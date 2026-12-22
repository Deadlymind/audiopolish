// The signal path. Everything that depends only on the recording comes first:
// click repair, noise reduction, cuts and gate give the treated recording. The
// result is put together from it: kept parts, fades, gain and limiter.
import type { Click } from "./clicks";
import { lengthOfParts } from "./edits";
import { FilterBank, filtersFor } from "./filters";
import { frameSizeFor } from "./fft";
import { Gate } from "./gate";
import { fadeShape } from "./grains";
import { Limiter } from "./limiter";
import { Denoiser, type NoiseProfile } from "./noise";
import { type PCM, type Samples, silence, type Stretch, toGain } from "./pcm";
import type { Sound } from "./settings";

/** A click and the samples that belong in its place. */
export type Repair = Click & { patch: Samples };

/** Samples per block. The noise reduction moves on by a quarter of its window. */
export const blockFor = (rate: number): number => frameSizeFor(rate) / 4;

/** The recording with its clicks repaired and, if wanted, mixed to one channel. */
class Reader {
  private readonly pcm: PCM;
  private readonly repairs: readonly Repair[];
  private readonly longest: number;
  private readonly mono: boolean;
  constructor(pcm: PCM, repairs: readonly Repair[], mono: boolean) {
    this.pcm = pcm;
    this.repairs = [...repairs].sort((a, b) => a.from - b.from);
    this.longest = this.repairs.reduce((most, { from, to }) => Math.max(most, to - from), 0);
    this.mono = mono && pcm.channels.length > 1;
  }

  /** Position of the first repair that begins at or after a sample. */
  private firstFrom(sample: number): number {
    let low = 0;
    let high = this.repairs.length;
    while (low < high) {
      const middle = (low + high) >> 1;
      if (this.repairs[middle].from < sample) low = middle + 1;
      else high = middle;
    }
    return low;
  }

  read(from: number, into: readonly Samples[]): void {
    const { channels } = this.pcm;
    const count = into[0].length;
    const { length } = channels[0];
    const start = Math.max(0, from);
    const end = Math.min(length, from + count);
    for (const samples of into) samples.fill(0);
    if (end <= start) return;
    channels.forEach((samples, channel) => {
      const part = samples.subarray(start, end);
      if (!this.mono) into[channel].set(part, start - from);
      else {
        const scale = 1 / channels.length;
        for (let index = 0; index < part.length; index += 1) into[0][start - from + index] += part[index] * scale;
      }
    });
    for (let index = this.firstFrom(start - this.longest); index < this.repairs.length && this.repairs[index].from < end; index += 1) {
      const repair = this.repairs[index];
      const original = channels[repair.channel];
      const target = into[this.mono ? 0 : repair.channel];
      for (let at = Math.max(start, repair.from); at < Math.min(end, repair.to); at += 1) {
        const change = repair.patch[at - repair.from] - original[at];
        target[at - from] += this.mono ? change / channels.length : change;
      }
    }
  }
}

/** Seconds a stage needs to settle after a jump. */
const settling = 0.4;
/** Blocks computed and kept together. */
const perChunk = 32;

export type Source = { pcm: PCM; sound: Sound; profile: NoiseProfile | null; repairs: readonly Repair[]; /** True to hear only what the noise reduction takes away. */ removed?: boolean };

/** The treated recording. Any part can be read; what was computed is kept as long as there is room. */
export class Treated {
  readonly rate: number;
  readonly channels: number;
  readonly length: number;
  readonly block: number;
  readonly chunk: number;
  readonly chunks: number;
  /** How often each level arrived at the gate, in steps of 1 dB. */
  readonly seen: Float32Array;
  private readonly reader: Reader;
  private readonly denoiser: Denoiser | null;
  private readonly cuts: FilterBank | null;
  private readonly gate: Gate | null;
  private readonly latency: number;
  private readonly kept = new Map<number, Samples[]>();
  private readonly room: number;
  private readonly work: Samples[];
  /** The chunk that the stages are ready to go on with. */
  private ready = -1;

  constructor({ pcm, sound, profile, repairs, removed = false }: Source, mostSamples = 48_000_000) {
    this.rate = pcm.rate;
    this.channels = sound.mono ? 1 : pcm.channels.length;
    this.length = pcm.channels[0].length;
    this.block = blockFor(pcm.rate);
    this.chunk = this.block * perChunk;
    this.chunks = Math.ceil(this.length / this.chunk);
    this.room = Math.max(4, Math.floor(mostSamples / (this.chunk * this.channels)));
    this.reader = new Reader(pcm, repairs, sound.mono);
    this.denoiser = sound.noise.on && profile ? new Denoiser(profile, this.channels, sound.noise, removed) : null;
    const filters = sound.cuts.on && !removed ? filtersFor(sound.cuts, pcm.rate) : [];
    this.cuts = filters.length ? new FilterBank(filters, this.channels) : null;
    this.gate = sound.gate.on && sound.gate.range > 0 && !removed ? new Gate(pcm.rate, this.channels, this.block, sound.gate) : null;
    this.seen = this.gate?.seen ?? new Float32Array(0);
    this.latency = (this.denoiser?.latency ?? 0) + (this.gate?.latency ?? 0);
    this.work = silence(this.channels, this.block);
    // Without noise reduction nothing is removed.
    if (removed && !this.denoiser) this.reader = new Reader({ rate: pcm.rate, channels: silence(pcm.channels.length, 1) }, [], sound.mono);
  }

  has(index: number): boolean {
    return this.kept.has(index);
  }

  private run(at: number): void {
    const { work } = this;
    this.reader.read(at, work);
    this.denoiser?.process(work);
    this.cuts?.process(work);
    this.gate?.process(work);
  }

  /** The treated samples of one chunk. Going from chunk to chunk is quick, jumping costs a moment. */
  get(index: number): Samples[] {
    const known = this.kept.get(index);
    if (known) {
      // Put it at the end of the line, so that the chunk nobody asks for goes first.
      this.kept.delete(index);
      this.kept.set(index, known);
      return known;
    }
    const { block, chunk, latency } = this;
    const start = index * chunk;
    if (this.ready !== index) {
      this.denoiser?.reset();
      this.cuts?.reset();
      this.gate?.reset();
      const settle = start > 0 && (this.denoiser || this.cuts || this.gate) ? Math.ceil((settling * this.rate) / block) * block : 0;
      for (let at = start - settle; at < start + latency; at += block) this.run(at);
    }
    const out = silence(this.channels, chunk);
    for (let at = 0; at < chunk; at += block) {
      this.run(start + at + latency);
      out.forEach((samples, channel) => {
        samples.set(this.work[channel], at);
      });
    }
    this.ready = index + 1;
    if (this.kept.size >= this.room) for (const old of this.kept.keys()) {
      this.kept.delete(old);
      break;
    }
    this.kept.set(index, out);
    return out;
  }

  /** Copies samples from anywhere, silence outside the recording. */
  read(from: number, into: readonly Samples[], count = into[0].length): void {
    for (let done = 0; done < count; ) {
      const at = from + done;
      if (at < 0 || at >= this.length) {
        const gap = Math.min(count - done, at < 0 ? -at : count - done);
        for (const samples of into) samples.fill(0, done, done + gap);
        done += gap;
        continue;
      }
      const index = Math.floor(at / this.chunk);
      const inside = at - index * this.chunk;
      const part = Math.min(count - done, this.chunk - inside, this.length - at);
      const chunk = this.get(index);
      into.forEach((samples, channel) => {
        samples.set(chunk[channel].subarray(inside, inside + part), done);
      });
      done += part;
    }
  }
}

/** Seconds over which one kept part blends into the next. */
const blend = 0.01;

export type Assembly = {
  parts: readonly Stretch[];
  fadeIn: number;
  fadeOut: number;
  reverse: boolean;
  /** Gain in dB. */
  gain: number;
  /** Ceiling of the limiter in dBTP, null without one. */
  ceiling: number | null;
};

/** The result, block by block, from any position. */
export class Renderer {
  readonly length: number;
  readonly channels: number;
  readonly rate: number;
  readonly block: number;
  readonly limiter: Limiter | null;
  private readonly treated: Treated;
  private readonly assembly: Assembly;
  private readonly factor: number;
  /** Kept parts in samples: where they come from and where they go. */
  private readonly parts: { source: number; from: number; to: number }[];
  private readonly half: number;
  private readonly piece: Samples[];
  private readonly out: Samples[];
  /** Next sample to put together, and how much of `out` was handed out. */
  private at = 0;
  private used: number;

  constructor(treated: Treated, assembly: Assembly) {
    this.treated = treated;
    this.assembly = assembly;
    this.rate = treated.rate;
    this.channels = treated.channels;
    this.block = treated.block;
    this.factor = toGain(assembly.gain);
    this.length = Math.max(1, Math.round(lengthOfParts(assembly.parts) * this.rate));
    this.half = Math.round((blend * this.rate) / 2);
    let seconds = 0;
    this.parts = assembly.parts.map(({ from, to }) => {
      const start = Math.round(seconds * this.rate);
      seconds += to - from;
      return { source: Math.round(from * this.rate), from: start, to: Math.round(seconds * this.rate) };
    });
    this.limiter = assembly.ceiling === null ? null : new Limiter(this.rate, this.channels, this.block, toGain(assembly.ceiling));
    this.piece = silence(this.channels, this.block);
    this.out = silence(this.channels, this.block);
    this.used = this.block;
    this.seek(0);
  }

  /** Reads kept parts one after the other and blends them where they meet. */
  private assemble(from: number, into: readonly Samples[]): void {
    const { parts, half, piece, treated } = this;
    const count = into[0].length;
    for (const samples of into) samples.fill(0);
    parts.forEach((part, index) => {
      const first = index === 0;
      const last = index === parts.length - 1;
      const start = Math.max(from, first ? part.from : part.from - half);
      const end = Math.min(from + count, last ? part.to : part.to + half);
      if (end <= start) return;
      treated.read(part.source + start - part.from, piece, end - start);
      into.forEach((samples, channel) => {
        const values = piece[channel];
        for (let at = start; at < end; at += 1) {
          let weight = 1;
          if (!first && at < part.from + half) weight = Math.sin(((Math.PI / 2) * (at - part.from + half)) / (2 * half));
          if (!last && at >= part.to - half) weight *= Math.cos(((Math.PI / 2) * (at - part.to + half)) / (2 * half));
          samples[at - from] += values[at - start] * weight;
        }
      });
    });
  }

  private step(): void {
    const { out, at, block, length, factor } = this;
    const { fadeIn, fadeOut, reverse } = this.assembly;
    if (reverse) {
      this.assemble(length - at - block, out);
      for (const samples of out) samples.reverse();
    } else this.assemble(at, out);
    const into = fadeIn * this.rate;
    const away = fadeOut * this.rate;
    const fading = at < into || at + block > length - away;
    for (const samples of out) {
      if (fading) for (let index = 0; index < block; index += 1) samples[index] *= factor * (into > 0 ? fadeShape((at + index) / into) : 1) * (away > 0 ? fadeShape((length - at - index) / away) : 1);
      else if (factor !== 1) for (let index = 0; index < block; index += 1) samples[index] *= factor;
    }
    this.limiter?.process(out);
    this.at += block;
  }

  seek(frame: number): void {
    const latency = this.limiter?.latency ?? 0;
    this.limiter?.reset();
    const settle = this.limiter && frame > 0 ? Math.ceil((settling * this.rate) / this.block) * this.block : 0;
    this.at = Math.max(frame - settle, 0);
    while (this.at < frame + latency) this.step();
    // A start before the first block leaves some samples over.
    this.used = this.block;
    if (this.at > frame + latency) this.used = this.block - (this.at - frame - latency);
  }

  /** Fills the lists with the next samples of the result, and with silence after its end. */
  read(into: readonly Samples[], count = into[0].length): void {
    for (let done = 0; done < count; ) {
      if (this.used >= this.block) {
        this.step();
        this.used = 0;
      }
      const part = Math.min(count - done, this.block - this.used);
      into.forEach((samples, channel) => {
        samples.set(this.out[channel].subarray(this.used, this.used + part), done);
      });
      this.used += part;
      done += part;
    }
  }
}
