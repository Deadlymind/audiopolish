// Everything the worker can do with one recording, without knowing about
// threads or messages. Long work comes as steps.
import { learnFrom, listen, type Listened, repairsIn } from "@/audio/analyse";
import { Renderer, type Source, Treated } from "@/audio/chain";
import type { Repair } from "@/audio/clicks";
import { crcZip } from "@/audio/bytes";
import { keptParts, lengthOfParts } from "@/audio/edits";
import { FlacWriter } from "@/audio/flac";
import { histogramBin, histogramSize } from "@/audio/gate";
import { type Grains, GrainMeter, lineUp, metersOf, noiseIn, read, solve, type Solved, withoutNoise } from "@/audio/grains";
import { makeKeys } from "@/audio/keys";
import { LoudnessMeter, PeakMeter } from "@/audio/loudness";
import type { NoiseProfile } from "@/audio/noise";
import { clamp, type PCM, type Samples, silence, toDecibels, toGain } from "@/audio/pcm";
import { spectrogram } from "@/audio/picture";
import { bothSpeakers, type Edit, polished, type Sound } from "@/audio/settings";
import { makeVoice } from "@/audio/voice";
import { readWavHeader, readWavSamples, WavWriter } from "@/audio/wav";
import { Compressor } from "./encode";
import { type Chunk, type Opened, type Orders, Problem, type SampleName, type Shape, type Weighed, type Written } from "./orders";
import { settled, type Steps, within } from "./steps";

/** Longest recording, in seconds, for which playback waits until the result is measured. */
const patience = 20;
/** Shortest recording that can be worked on, in seconds. */
export const shortest = 0.1;

/** Where each channel of a file belongs, by their number: left, right, the middle, or the bass that is left out. */
const places: Record<number, string> = { 3: "LRM", 4: "LRLR", 5: "LRMLR", 6: "LRMBLR", 7: "LRMBMLR", 8: "LRMBLRLR" };

/** Two channels out of many, the way a player folds down surround sound. */
export function foldDown(channels: Samples[]): Samples[] {
  if (channels.length <= 2) return channels;
  const place = places[channels.length] ?? channels.map((_, index) => "LR"[index % 2]).join("");
  return ["L", "R"].map((side) => {
    const used = channels.flatMap((samples, index) => (place[index] === side || place[index] === "M" ? [{ samples, weight: index < 2 ? 1 : Math.SQRT1_2 }] : []));
    const scale = 1 / used.reduce((sum, { weight }) => sum + weight, 0);
    return channels[0].map((_, at) => used.reduce((sum, { samples, weight }) => sum + samples[at] * weight, 0) * scale);
  });
}

/** Keeps the entries used last. */
class Shelf<T> {
  private readonly items = new Map<string, T>();
  private readonly room: () => number;
  constructor(room: () => number) {
    this.room = room;
  }
  get(key: string): T | undefined {
    const item = this.items.get(key);
    if (item !== undefined) {
      this.items.delete(key);
      this.items.set(key, item);
    }
    return item;
  }
  put(key: string, item: T): T {
    this.items.delete(key);
    this.items.set(key, item);
    for (const old of this.items.keys()) {
      if (this.items.size <= this.room()) break;
      this.items.delete(old);
    }
    return item;
  }
}

type Recording = { pcm: PCM; raw: Grains; heard: Listened; seconds: number };
/** The recording as some settings make it. `kind` says which modules are at work, whatever they are set to. */
type Version = { key: string; kind: string; treated: Treated; clicks: readonly Repair[] };
/** What is known about it. `seen` says how often each level arrived at the gate, and is empty without one. */
type Measured = { grains: Grains; seen: Float32Array };
type Tell = (shape: Shape & { from: number }) => void;
/** A run of the playback: what is rendered, and how its gain follows from the result, which may be measured only later. */
type Stream = { turn: number; renderer: Renderer; length: number; at: number; back: number; loop: boolean; key: string; sound: Sound; edit: Edit; gainOf: (result: Solved) => number };

export class Studio {
  private recording: Recording | null = null;
  private repairs = new Shelf<Repair[]>(() => 3);
  private profiles = new Shelf<NoiseProfile>(() => 6);
  private treated = new Shelf<Treated>(() => this.versions);
  private measured = new Shelf<Measured>(() => (this.big ? 3 : 40));
  private stream: Stream | null = null;
  /** The version measured last. The next one of its kind will be much like it. */
  private newest: { kind: string; grains: Grains } | null = null;

  /** More than about two minutes: then every pass counts. */
  private get big(): boolean {
    return (this.recording?.seconds ?? 0) > 120;
  }

  /** How many treated versions of the recording are kept in memory. */
  private get versions(): number {
    const { pcm, raw } = this.now;
    return clamp(Math.floor(40_000_000 / (raw.length * pcm.channels.length)), 2, 6);
  }

  private get now(): Recording {
    if (!this.recording) throw new Problem("internal");
    return this.recording;
  }

  *open({ source, most }: Orders["open"]["order"]): Steps<Opened> {
    let pcm: PCM;
    if ("sample" in source) pcm = this.sample(source.sample, source.gain);
    else if ("pcm" in source) pcm = source.pcm;
    else pcm = yield* within(this.wav(source.file, most), 0, 0.6);
    const had = pcm.channels.length;
    pcm = { rate: pcm.rate, channels: foldDown(pcm.channels) };
    const length = pcm.channels[0].length;
    if (length * pcm.channels.length > most) throw new Problem("long");
    if (length < pcm.rate * shortest) throw new Problem("short");
    const meter = new GrainMeter(pcm.rate, pcm.channels.length, length, true);
    const portion = 1 << 15;
    for (let at = 0; at < length; at += portion) {
      meter.push(pcm.channels.map((samples) => samples.subarray(at, at + portion)), Math.min(portion, length - at));
      yield 0.6 + (0.4 * at) / length;
    }
    const raw = meter.grains;
    const heard = listen(pcm, raw, meter.lone);
    const seconds = length / pcm.rate;
    this.recording = { pcm, raw, heard, seconds };
    this.repairs = new Shelf(() => 3);
    this.profiles = new Shelf(() => 6);
    this.treated = new Shelf(() => this.versions);
    this.measured = new Shelf(() => (this.big ? 3 : 40));
    this.stream = null;
    this.newest = null;
    return { rate: pcm.rate, channels: pcm.channels.length, had, seconds, facts: heard.facts, pauses: heard.pauses, levels: heard.levels, low: raw.low, high: raw.high };
  }

  private sample(name: SampleName, gain = 0): PCM {
    const pcm = name === "voice" ? makeVoice() : makeKeys();
    if (gain) for (const samples of pcm.channels) for (let at = 0; at < samples.length; at += 1) samples[at] *= toGain(gain);
    return pcm;
  }

  /** Reads a WAV file piece by piece, so that only its samples take up memory. */
  private *wav(file: Blob, most: number): Steps<PCM> {
    const start = new Uint8Array(yield* settled(file.slice(0, 1 << 18).arrayBuffer()));
    const header = readWavHeader(start, file.size);
    if (!header) throw new Problem("unreadable");
    const step = (header.channels * header.bits) / 8;
    const frames = header.size / step;
    if (frames * Math.min(2, header.channels) > most) throw new Problem("long");
    const channels = silence(header.channels, frames);
    const portion = Math.floor((1 << 22) / step);
    for (let at = 0; at < frames; at += portion) {
      const from = header.start + at * step;
      const bytes = yield* settled(file.slice(from, Math.min(header.start + header.size, from + portion * step)).arrayBuffer());
      readWavSamples(new Uint8Array(bytes), header, channels, at);
      yield at / frames;
    }
    return { rate: header.rate, channels };
  }

  /** The recording after click repair, noise reduction, cuts and gate, or only what the first of them take away. Computed when it is read. */
  private *treat(sound: Sound | null, removed = false): Steps<Version> {
    const { pcm, heard } = this.now;
    const plain = sound ?? { ...polished("voice", 0), mono: false };
    const { noise, cuts, gate, mono } = plain;
    const { side } = heard.facts;
    const quiet = noise.quiet ?? heard.facts.quiet;
    const hum = cuts.on ? cuts.hum : 0;
    const reduces = noise.on && noise.reduction > 0 && quiet !== null;
    const clicks = noise.on && noise.clicks > 0 ? yield* this.clicks(noise.clicks) : [];
    const key = JSON.stringify([reduces && [noise.reduction, noise.sensitivity, quiet], clicks.length > 0 && noise.clicks, hum, cuts.on && !removed && [cuts.low, cuts.high], gate.on && !removed && [gate.threshold, gate.range], mono, removed]);
    const kind = JSON.stringify([reduces, hum, cuts.on, gate.on, mono]);
    const known = this.treated.get(key);
    if (known) return { key, kind, treated: known, clicks };
    let profile: NoiseProfile | null = null;
    if (reduces) {
      const name = JSON.stringify([quiet, mono, hum]);
      profile = this.profiles.get(name) ?? this.profiles.put(name, learnFrom(pcm, quiet, { mono, side, hum }));
      yield 0;
    }
    const source: Source = { pcm, sound: { ...plain, noise: { ...noise, on: reduces } }, profile, repairs: clicks, side, removed };
    return { key, kind, treated: this.treated.put(key, new Treated(source, this.big ? 24_000_000 : 48_000_000)), clicks };
  }

  private *clicks(sensitivity: number): Steps<Repair[]> {
    const { pcm } = this.now;
    const name = String(sensitivity);
    const known = this.repairs.get(name);
    if (known) return known;
    const length = pcm.channels[0].length;
    const portion = pcm.rate * 2;
    const found: Repair[] = [];
    for (let at = 0; at < length; at += portion) {
      found.push(...repairsIn(pcm, sensitivity, at, Math.min(length, at + portion)));
      yield 0;
    }
    return this.repairs.put(name, found);
  }

  private *measure({ key, kind, treated }: Version, tell?: Tell): Steps<Measured> {
    const known = this.measured.get(key);
    if (known) return known;
    const meter = new GrainMeter(treated.rate, treated.channels, treated.length);
    const { low, high } = meter.grains;
    let told = 0;
    let time = Date.now();
    for (let index = 0; index < treated.chunks; index += 1) {
      meter.push(treated.get(index), Math.min(treated.chunk, treated.length - index * treated.chunk));
      // Long recordings show what is done so far.
      if (tell && Date.now() - time > 250) {
        const done = Math.floor(meter.grains.length / 64);
        tell({ from: told, low: low.slice(told, done), high: high.slice(told, done) });
        told = done;
        time = Date.now();
      }
      yield (index + 1) / treated.chunks;
    }
    const { grains } = meter;
    this.newest = { kind, grains };
    const { stream } = this;
    // Playback that had to begin with an estimate goes on at the right level.
    if (stream?.key === key) stream.renderer.glide(stream.gainOf(solve(this.line(grains, stream.edit), stream.sound)));
    // A copy: the gate goes on counting when parts of the recording are computed again.
    return this.measured.put(key, { grains, seen: treated.seen.slice() });
  }

  private line(grains: Grains, edit: Edit, faded = true) {
    const parts = keptParts(edit, this.now.heard.pauses);
    return lineUp(grains, parts, faded ? edit.fadeIn : 0, faded ? edit.fadeOut : 0, edit.reverse);
  }

  *weigh({ sound, edit }: Orders["weigh"]["order"], tell?: Tell): Steps<Weighed> {
    const { raw, heard, pcm } = this.now;
    const version = yield* this.treat(sound);
    const { grains, seen } = yield* this.measure(version, tell);
    const parts = keptParts(edit, heard.pauses);
    const line = this.line(grains, edit);
    const after = solve(line, sound);
    yield 1;
    const plain = this.line(raw, edit, false);
    const quiet = sound.noise.quiet ?? heard.facts.quiet;
    const levels = new Float32Array(histogramSize);
    if (seen.length) levels.set(seen);
    else for (const peak of grains.peak) levels[histogramBin(toDecibels(peak))] += 1;
    // A click in both channels is one click.
    const moments: number[] = [];
    for (const from of version.clicks.map(({ from }) => from / pcm.rate).sort((a, b) => a - b)) if (!moments.length || from - moments[moments.length - 1] > 0.005) moments.push(from);
    return {
      after,
      before: read(plain, 0, null),
      noise: quiet && { after: noiseIn(grains, quiet) + after.gain, before: noiseIn(raw, quiet) },
      meters: { after: metersOf(line, after.gain, sound.limiter.on ? sound.limiter.ceiling : null), before: metersOf(plain, 0, null) },
      parts,
      seconds: lengthOfParts(parts),
      shape: { low: grains.low, high: grains.high },
      levels,
      clicks: moments,
    };
  }

  /** What the level has to do for the result: exact when it is known or quickly found, otherwise a guess that is put right once it is measured. */
  private *solved(version: Version, sound: Sound, edit: Edit): Steps<Solved> {
    const { raw, seconds, heard, pcm } = this.now;
    const { noise, cuts, mono } = sound;
    let grains: Grains;
    if (seconds <= patience || this.measured.get(version.key)) ({ grains } = yield* this.measure(version));
    else if (this.newest?.kind === version.kind) ({ grains } = this.newest);
    else grains = withoutNoise(raw, noise.quiet ?? heard.facts.quiet, cuts.on && cuts.hum ? 1 : noise.on ? 1 - toGain(-noise.reduction) ** 2 : 0, mono ? 1 / pcm.channels.length : 1);
    return solve(this.line(grains, edit), sound);
  }

  *play({ turn, sound, edit, monitor, from, to, back, loop, matched }: Orders["play"]["order"]): Steps<Chunk> {
    const { heard, raw } = this.now;
    const parts = keptParts(edit, heard.pauses);
    const result = yield* this.treat(sound);
    const original = monitor === "original";
    const { treated } = original ? yield* this.treat(null) : monitor === "removed" ? yield* this.treat(sound, true) : result;
    const own = original && matched ? read(this.line(raw, edit, false), 0, null).loudness : 0;
    // One channel comes out of both speakers, which adds to its loudness.
    const twice = (one: Treated) => (one.channels === 1 ? bothSpeakers : 0);
    // The louder one always seems better. At equal loudness only the difference is left.
    const gainOf = ({ gain, loudness }: Solved) => (!original ? gain : matched && Number.isFinite(own) && Number.isFinite(loudness) ? loudness + twice(result.treated) - own - twice(treated) : 0);
    const gain = gainOf(yield* this.solved(result, sound, edit));
    const renderer = new Renderer(
      treated,
      original
        ? { parts, fadeIn: 0, fadeOut: 0, reverse: edit.reverse, gain, ceiling: matched ? 0 : null }
        : { parts, fadeIn: edit.fadeIn, fadeOut: edit.fadeOut, reverse: edit.reverse, gain, ceiling: sound.limiter.on ? sound.limiter.ceiling : null },
    );
    const at = Math.min(renderer.length - 1, Math.max(0, Math.round(from * renderer.rate)));
    if (at > 0) renderer.seek(at);
    const length = to === null ? renderer.length : Math.min(renderer.length, Math.max(at + 1, Math.round(to * renderer.rate)));
    this.stream = { turn, renderer, length, at, back: Math.min(length - 1, Math.max(0, Math.round(back * renderer.rate))), loop, key: result.key, sound, edit, gainOf };
    return yield* this.more({ turn, seconds: 0.2 });
  }

  // biome-ignore lint/correctness/useYield: it is a job like the others
  *more({ turn, seconds }: Orders["more"]["order"]): Steps<Chunk> {
    const { stream } = this;
    if (stream?.turn !== turn) return { at: 0, channels: [], last: true };
    const { renderer, length, at, loop } = stream;
    const count = Math.min(Math.round(seconds * renderer.rate), length - at);
    const channels = silence(renderer.channels, Math.max(1, count));
    if (count > 0) renderer.read(channels);
    stream.at = at + count;
    if (loop && stream.at >= length) {
      renderer.seek(stream.back);
      stream.at = stream.back;
    }
    return { at: at / renderer.rate, channels, last: !loop && stream.at >= length };
  }

  *picture({ sound, removed, look }: Orders["picture"]["order"]): Steps<Uint8Array<ArrayBuffer>> {
    const { treated } = yield* this.treat(sound, removed);
    const { channels } = treated;
    const { side } = this.now.heard.facts;
    let piece: Samples[] = [];
    return yield* spectrogram(
      (from, into) => {
        if (channels === 1) return treated.read(from, [into]);
        if (piece[0]?.length !== into.length) piece = silence(channels, into.length);
        treated.read(from, piece);
        if (side !== null) into.set(piece[side]);
        else for (let at = 0; at < into.length; at += 1) into[at] = (piece[0][at] + piece[1][at]) / 2;
      },
      treated.rate,
      look,
    );
  }

  *wave({ sound, from, to, width }: Orders["wave"]["order"]): Steps<Samples> {
    const { treated } = yield* this.treat(sound);
    const start = Math.round(from * treated.rate);
    const count = Math.max(1, Math.round((to - from) * treated.rate));
    const pairs = new Float32Array(width * 2);
    const piece = silence(treated.channels, Math.ceil(count / width) + 1);
    for (let column = 0; column < width; column += 1) {
      const first = Math.floor((column * count) / width);
      const last = Math.max(first + 1, Math.floor(((column + 1) * count) / width));
      treated.read(start + first, piece, last - first);
      let low = Number.POSITIVE_INFINITY;
      let high = Number.NEGATIVE_INFINITY;
      for (const samples of piece) {
        for (let at = 0; at < last - first; at += 1) {
          if (samples[at] < low) low = samples[at];
          if (samples[at] > high) high = samples[at];
        }
      }
      pairs[column * 2] = low;
      pairs[column * 2 + 1] = high;
      if (column % 64 === 63) yield column / width;
    }
    return pairs;
  }

  *write({ sound, edit, output, summed }: Orders["write"]["order"]): Steps<Written> {
    const version = yield* this.treat(sound);
    const { treated } = version;
    const known = this.measured.get(version.key) !== undefined;
    const { grains } = yield* within(this.measure(version), 0, known ? 0 : 0.5);
    const { gain } = solve(this.line(grains, edit), sound);
    const parts = keptParts(edit, this.now.heard.pauses);
    const renderer = new Renderer(treated, { parts, fadeIn: edit.fadeIn, fadeOut: edit.fadeOut, reverse: edit.reverse, gain, ceiling: sound.limiter.on ? sound.limiter.ceiling : null });
    const { rate, channels, length } = renderer;
    const loudness = new LoudnessMeter(rate, channels);
    const peak = new PeakMeter(channels);
    const plain = output.kind === "wav" ? new WavWriter(rate, channels, output.bits) : output.kind === "flac" ? new FlacWriter(rate, channels, output.bits) : null;
    const compressor = plain ? null : new Compressor(output.kind === "aac" ? "aac" : "opus", rate, channels, output.bitrate);
    const block = silence(channels, 8192);
    const begin = known ? 0 : 0.5;
    try {
      for (let at = 0; at < length; at += 8192) {
        const count = Math.min(8192, length - at);
        renderer.read(block, count);
        loudness.push(block, count);
        peak.push(block, count);
        (plain ?? compressor)?.push(block, count);
        yield begin + ((1 - begin) * at) / length;
        while (compressor?.busy) yield "wait";
      }
      const bytes = plain ? plain.finish() : compressor ? yield* compressor.finish(length) : [];
      let sum = 0;
      if (summed) {
        for (const part of bytes) {
          sum = crcZip(part, sum);
          yield 1;
        }
      }
      const [type, ending] = { wav: ["audio/wav", "wav"], flac: ["audio/flac", "flac"], opus: ["audio/ogg", "opus"], aac: ["audio/mp4", "m4a"] }[output.kind];
      return { parts: bytes, type, ending, size: bytes.reduce((sum, part) => sum + part.length, 0), seconds: length / rate, rate: compressor?.rate ?? rate, channels, loudness: loudness.integrated, peak: peak.finish(), clipped: plain?.rounder.clipped ?? 0, sum };
    } finally {
      compressor?.close();
    }
  }
}

