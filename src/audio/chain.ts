// The signal path. Everything that depends only on the recording comes first:
// click repair, hum, noise reduction, cuts and gate give the treated recording.
// The result is put together from it: kept parts, fades, gain and limiter.
import type { Click } from "./clicks";
import { lengthOfParts } from "./edits";
import { cutsFor, FilterBank, HumTones, lap, notchesFor, swingIn } from "./filters";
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

/** The recording with its clicks repaired and, if wanted, in one channel. */
class Reader {
  private readonly pcm: PCM;
  private readonly repairs: readonly Repair[];
  private readonly longest: number;
  /** How much of each channel goes into the only one. null: all channels stay as they are. */
  private readonly shares: readonly number[] | null;
  constructor(pcm: PCM, repairs: readonly Repair[], mono: boolean, side: number | null) {
    const { channels } = pcm;
    this.pcm = pcm;
    this.repairs = [...repairs].sort((a, b) => a.from - b.from);
    this.longest = this.repairs.reduce((most, { from, to }) => Math.max(most, to - from), 0);
    this.shares = mono && channels.length > 1 ? channels.map((_, channel) => (side === null ? 1 / channels.length : Number(channel === side))) : null;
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
    const { shares } = this;
    channels.forEach((samples, channel) => {
      const part = samples.subarray(start, end);
      if (!shares) into[channel].set(part, start - from);
      else if (shares[channel]) for (let index = 0; index < part.length; index += 1) into[0][start - from + index] += part[index] * shares[channel];
    });
    for (let index = this.firstFrom(start - this.longest); index < this.repairs.length && this.repairs[index].from < end; index += 1) {
      const repair = this.repairs[index];
      const original = channels[repair.channel];
      const target = into[shares ? 0 : repair.channel];
      const share = shares ? shares[repair.channel] : 1;
      for (let at = Math.max(start, repair.from); at < Math.min(end, repair.to); at += 1) target[at - from] += (repair.patch[at - repair.from] - original[at]) * share;
    }
  }
}

/** What click repair and notches take out of the recording, to be heard by itself. */
class Taken {
  readonly tones: HumTones | null;
  private readonly untouched: Reader;
  private readonly repaired: Reader;
  private readonly before: Samples[];
  private readonly after: Samples[];

  constructor(untouched: Reader, repaired: Reader, tones: HumTones | null, channels: number, size: number) {
    this.untouched = untouched;
    this.repaired = repaired;
    this.tones = tones;
    this.before = silence(channels, size);
    this.after = silence(channels, size);
  }

  /** Adds it to a block that begins at a sample of the recording. */
  addTo(block: readonly Samples[], at: number): void {
    if (at < 0) return;
    const { before, after, tones } = this;
    this.untouched.read(at, before);
    this.repaired.read(at, after);
    block.forEach((samples, channel) => {
      for (let index = 0; index < samples.length; index += 1) samples[index] += before[channel][index] - after[channel][index];
    });
    if (!tones) return;
    tones.process(after);
    block.forEach((samples, channel) => {
      for (let index = 0; index < samples.length; index += 1) samples[index] += after[channel][index];
    });
  }
}

/** Seconds a stage needs to settle after a jump. */
const settling = 0.4;
/** Blocks computed and kept together. */
const perChunk = 32;

export type Source = {
  pcm: PCM;
  sound: Sound;
  /** The noise as it is behind the notches for the hum. */
  profile: NoiseProfile | null;
  repairs: readonly Repair[];
  /** The channel to use when one is wanted but the mean of two would cancel out. */
  side?: number | null;
  /** True to hear only what is taken away: noise, hum and clicks. */
  removed?: boolean;
};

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
  private readonly notches: FilterBank | null;
  private readonly denoiser: Denoiser | null;
  private readonly cuts: FilterBank | null;
  private readonly gate: Gate | null;
  private readonly taken: Taken | null;
  private readonly latency: number;
  private readonly kept = new Map<number, Samples[]>();
  private readonly room: number;
  private readonly work: Samples[];
  /** The chunk that the stages are ready to go on with. */
  private ready = -1;

  constructor({ pcm, sound, profile, repairs, side = null, removed = false }: Source, mostSamples = 48_000_000) {
    this.rate = pcm.rate;
    this.channels = sound.mono ? 1 : pcm.channels.length;
    this.length = pcm.channels[0].length;
    this.block = blockFor(pcm.rate);
    this.chunk = this.block * perChunk;
    this.chunks = Math.ceil(this.length / this.chunk);
    this.room = Math.max(4, Math.floor(mostSamples / (this.chunk * this.channels)));
    this.reader = new Reader(pcm, repairs, sound.mono, side);
    // The hum goes first. Its loud, steady tones would teach the noise reduction to turn down the voice around them.
    const hum = sound.cuts.on ? sound.cuts.hum : 0;
    this.notches = hum ? new FilterBank(notchesFor(hum, pcm.rate), this.channels) : null;
    this.denoiser = sound.noise.on && profile ? new Denoiser(profile, this.channels, sound.noise, removed) : null;
    this.taken = removed ? new Taken(new Reader(pcm, [], sound.mono, side), this.reader, hum ? new HumTones(hum, pcm.rate, this.channels) : null, this.channels, this.block) : null;
    const filters = sound.cuts.on && !removed ? cutsFor(sound.cuts, pcm.rate) : [];
    this.cuts = filters.length ? new FilterBank(filters, this.channels) : null;
    this.gate = sound.gate.on && sound.gate.range > 0 && !removed ? new Gate(pcm.rate, this.channels, this.block, sound.gate) : null;
    this.seen = this.gate?.seen ?? new Float32Array(0);
    this.latency = (this.denoiser?.latency ?? 0) + (this.gate?.latency ?? 0);
    this.work = silence(this.channels, this.block);
  }

  private run(at: number): void {
    const { work, denoiser, taken } = this;
    this.reader.read(at, work);
    this.notches?.process(work);
    if (denoiser) denoiser.process(work);
    else if (taken) for (const samples of work) samples.fill(0);
    // Steep filters shift the voice a little. In the difference that would sound like a voice, so cuts and gate stay out of it.
    taken?.addTo(work, at - this.latency);
    this.cuts?.process(work);
    this.gate?.process(work);
  }

  /** Puts a filter for the hum into the state it would have at a sample if everything before had passed it. */
  private swing(filter: Pick<FilterBank, "reset" | "process">, start: number): void {
    const { block, rate, work } = this;
    let at = Math.max(0, start - Math.ceil((settling * rate) / block) * block);
    const opening = silence(this.channels, Math.min(this.length, Math.round(rate * lap)));
    this.reader.read(at, opening);
    swingIn(filter, rate, opening);
    for (; at < start; at += block) {
      this.reader.read(at, work);
      filter.process(work);
    }
  }

  /** Gets all stages ready for a sample. */
  private settle(start: number): void {
    const { block, latency, notches, denoiser, cuts, gate, taken } = this;
    denoiser?.reset();
    cuts?.reset();
    gate?.reset();
    const from = denoiser || cuts || gate ? Math.max(0, start - Math.ceil((settling * this.rate) / block) * block) : start;
    if (notches) this.swing(notches, from);
    if (taken?.tones) this.swing(taken.tones, Math.max(0, from - latency));
    for (let at = from; at < start + latency; at += block) this.run(at);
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
    if (this.ready !== index) this.settle(start);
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
/** Seconds after which a gliding gain has gone two thirds of its way. */
const gliding = 0.06;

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
  /** The gain as a factor, now and where it is going. */
  private factor: number;
  private goal: number;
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
    this.goal = this.factor;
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

  /** Moves on to another gain in dB while the sound goes on, soon enough and without a jump. */
  glide(gain: number): void {
    this.goal = toGain(gain);
  }

  private step(): void {
    const { out, at, block, length, factor, goal } = this;
    const { fadeIn, fadeOut, reverse } = this.assembly;
    if (goal !== factor) {
      const next = goal + (factor - goal) * Math.exp(-block / (this.rate * gliding));
      this.factor = Math.abs(next / goal - 1) < 0.001 ? goal : next;
    }
    const slope = (this.factor - factor) / block;
    if (reverse) {
      this.assemble(length - at - block, out);
      for (const samples of out) samples.reverse();
    } else this.assemble(at, out);
    const into = fadeIn * this.rate;
    const away = fadeOut * this.rate;
    const fading = at < into || at + block > length - away;
    for (const samples of out) {
      if (fading) for (let index = 0; index < block; index += 1) samples[index] *= (factor + slope * index) * (into > 0 ? fadeShape((at + index) / into) : 1) * (away > 0 ? fadeShape((length - at - index) / away) : 1);
      else if (factor !== 1 || slope !== 0) for (let index = 0; index < block; index += 1) samples[index] *= factor + slope * index;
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
