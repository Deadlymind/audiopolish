// Playback. The worker renders the result a quarter of a second at a time; the
// pieces are placed one after the other on the clock of the audio hardware.
// Changed settings start a new run that blends in while the old one fades out.
import { toRecording, toResult } from "@/audio/edits";
import type { Stretch } from "@/audio/pcm";
import type { Edit, Sound } from "@/audio/settings";
import type { Engine } from "./engine";
import type { Chunk, Monitor } from "./orders";
import { passageFrom } from "./passage";

/** What is played: the settings, and what follows from the edit. */
export type Programme = { sound: Sound; edit: Edit; parts: readonly Stretch[]; seconds: number };

export type Playing = {
  state: "stopped" | "starting" | "playing";
  /** Second of the result at which playback stands or will begin. */
  position: number;
  monitor: Monitor;
  loop: boolean;
  matched: boolean;
};

/** Seconds: how much is prepared ahead, one piece, and how long two runs overlap. */
const ahead = 0.7;
const piece = 0.25;
const overlap = 0.03;

type Piece = { time: number; at: number; length: number };
type Run = {
  /** What it plays, and the marked part if it keeps to that. */
  programme: Programme;
  range: Stretch | null;
  volume: GainNode;
  nodes: Set<AudioBufferSourceNode>;
  pieces: Piece[];
  next: number;
  first: number;
  ended: boolean;
};

export class Player {
  private readonly engine: Engine;
  private rate: number;
  private context: AudioContext | null = null;
  private programme: Programme | null = null;
  /** A part of the result that is played by itself, in seconds. */
  private range: Stretch | null = null;
  private run: Run | null = null;
  /** Counts the runs, so that late answers can be told apart. */
  private turn = 0;
  private pending = false;
  private asking = false;
  private again = false;
  private timer = 0;
  private readonly listeners = new Set<() => void>();
  private playing: Playing = { state: "stopped", position: 0, monitor: "result", loop: false, matched: false };

  constructor(engine: Engine, rate: number) {
    this.engine = engine;
    this.rate = rate;
  }

  readonly subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };
  readonly snapshot = (): Playing => this.playing;
  private set(change: Partial<Playing>): void {
    this.playing = { ...this.playing, ...change };
    for (const listener of this.listeners) listener();
  }

  /** The second of the result that is heard right now. */
  position(): number {
    const { context, run } = this;
    if (this.playing.state !== "playing" || !context || !run) return this.playing.position;
    const now = context.currentTime - (context.outputLatency || context.baseLatency || 0);
    let current = run.pieces[0];
    for (const one of run.pieces) if (one.time <= now) current = one;
    if (!current) return this.playing.position;
    return Math.min(current.at + Math.max(0, Math.min(current.length, now - current.time)), run.programme.seconds);
  }

  /** A new recording: stops, and forgets the old one. */
  load(rate: number): void {
    this.range = null;
    this.stop();
    this.programme = null;
    if (rate !== this.rate) {
      void this.context?.close();
      this.context = null;
      this.rate = rate;
    }
  }

  /** New settings. While something plays they are heard at once, at the same place of the recording. */
  update(programme: Programme): void {
    const old = this.programme;
    this.programme = programme;
    if (!old) return;
    if (this.playing.state !== "stopped") {
      this.restart();
      return;
    }
    const position = Math.min(this.move(old, this.playing.position), programme.seconds);
    if (position !== this.playing.position) this.set({ position });
  }

  /** From the next start on only this part is played. null plays to the end. */
  select(range: Stretch | null): void {
    this.range = range;
  }

  /** The same place of the recording, as a second of the result as it is now. */
  private move(old: Programme, position: number): number {
    const { programme } = this;
    if (!programme || (old.parts === programme.parts && old.edit.reverse === programme.edit.reverse)) return position;
    return toResult(programme.parts, toRecording(old.parts, position, old.edit.reverse), programme.edit.reverse);
  }

  /** Has to be called by a click or a key: browsers allow sound only then. */
  play(from?: number): void {
    if (!this.programme) return;
    if (!this.context) {
      try {
        this.context = new AudioContext({ sampleRate: this.rate, latencyHint: "interactive" });
      } catch {
        this.context = new AudioContext();
      }
    }
    if (this.context.state !== "running") void this.context.resume();
    const { range } = this;
    const position = from ?? this.playing.position;
    const outside = position < (range?.from ?? 0) || position >= (range?.to ?? this.programme.seconds) - 0.02;
    this.set({ state: "starting", position: outside ? (range?.from ?? 0) : position });
    this.begin(this.playing.position, 0);
  }

  pause(): void {
    const position = this.position();
    this.halt();
    this.set({ state: "stopped", position });
  }

  /** Back to the start, or to the start of the chosen part. */
  stop(): void {
    this.halt();
    this.set({ state: "stopped", position: this.range?.from ?? 0 });
  }

  toggle(): void {
    if (this.playing.state === "stopped") this.play();
    else this.pause();
  }

  seek(position: number): void {
    const to = Math.max(0, Math.min(position, this.programme?.seconds ?? 0));
    if (this.playing.state === "stopped") this.set({ position: to });
    else {
      this.set({ state: "starting", position: to });
      this.begin(to, 0);
    }
  }

  /** What is heard. The place in the recording stays the same. */
  listen(change: Partial<Pick<Playing, "monitor" | "loop" | "matched">>): void {
    this.set(change);
    if (this.playing.state !== "stopped") this.restart();
  }

  close(): void {
    this.halt();
    void this.context?.close();
    this.context = null;
    this.listeners.clear();
  }

  /** Starts a new run at the place that will be heard in a moment. Many changes in a row become one. */
  private restart(): void {
    if (this.pending) {
      this.again = true;
      return;
    }
    const { run } = this;
    if (!run) {
      this.begin(this.playing.position, 0);
      return;
    }
    const lead = 0.1;
    // Where the old run would be by then: a loop may have started over in the meantime.
    const { from } = passageFrom(this.position() + lead, run.programme.seconds, run.range, this.playing.loop, true);
    this.begin(this.move(run.programme, from), lead, run.range !== null);
  }

  /** Asks for a run from a position, to be heard after a lead time. `inside` when it goes on with the marked part. */
  private begin(position: number, lead: number, inside = false): void {
    const { programme, context } = this;
    if (!programme || !context) return;
    this.turn += 1;
    const { turn } = this;
    const { monitor, loop, matched } = this.playing;
    const { sound, edit } = programme;
    const start = context.currentTime + lead;
    const { from, to, back } = passageFrom(position, programme.seconds, this.range, loop, inside);
    const range = to === null ? null : this.range;
    this.pending = true;
    this.engine.ask("play", { turn, sound, edit, monitor, from, to, back, loop, matched }, { lane: "play", urgent: 10 }).then(
      (chunk) => {
        if (turn !== this.turn || !chunk || this.playing.state === "stopped") return;
        this.pending = false;
        const volume = context.createGain();
        volume.connect(context.destination);
        const old = this.run;
        const run: Run = { programme, range, volume, nodes: new Set(), pieces: [], next: lead > 0 ? start : context.currentTime + 0.02, first: 0, ended: false };
        this.run = run;
        this.place(run, chunk);
        if (old) this.fade(old, run.first || context.currentTime);
        this.set({ state: "playing" });
        window.clearInterval(this.timer);
        this.timer = window.setInterval(() => this.feed(), 60);
        this.feed();
        if (this.again) {
          this.again = false;
          this.restart();
        }
      },
      () => {
        this.pending = false;
        if (turn === this.turn) this.pause();
      },
    );
  }

  /** Puts a piece at the end of a run. What comes too late is skipped, so that the place stays right. */
  private place(run: Run, { at, channels, last }: Chunk): void {
    const { context } = this;
    if (!context) return;
    const frames = channels[0].length;
    const buffer = context.createBuffer(channels.length, frames, this.rate);
    channels.forEach((samples, channel) => {
      buffer.copyToChannel(samples, channel);
    });
    const length = frames / this.rate;
    // Pieces meet exactly when they begin on a sample of the hardware.
    const time = Math.round(run.next * context.sampleRate) / context.sampleRate;
    run.next = time + length;
    run.ended = last;
    run.pieces.push({ time, at, length });
    if (run.pieces.length > 40) run.pieces.shift();
    const soonest = context.currentTime + 0.01;
    const late = Math.max(0, soonest - time);
    if (late >= length) return;
    const node = context.createBufferSource();
    node.buffer = buffer;
    node.connect(run.volume);
    if (!run.first) {
      run.first = time + late;
      run.volume.gain.setValueAtTime(0, run.first);
      run.volume.gain.linearRampToValueAtTime(1, run.first + overlap);
    }
    node.start(time + late, late);
    run.nodes.add(node);
    node.onended = () => run.nodes.delete(node);
  }

  private fade(run: Run, from: number): void {
    const { context } = this;
    if (!context) return;
    const start = Math.max(from, context.currentTime);
    run.ended = true;
    const { gain } = run.volume;
    if (gain.cancelAndHoldAtTime) gain.cancelAndHoldAtTime(start);
    else {
      gain.cancelScheduledValues(start);
      gain.setValueAtTime(1, start);
    }
    gain.linearRampToValueAtTime(0, start + overlap);
    for (const node of run.nodes) node.stop(start + overlap + 0.01);
    window.setTimeout(() => run.volume.disconnect(), (start + overlap - context.currentTime) * 1000 + 200);
  }

  /** Keeps enough pieces ahead of the needle. */
  private feed(): void {
    const { run, context, turn } = this;
    if (!run || !context) return;
    if (run.ended) {
      if (context.currentTime >= run.next) this.stop();
      return;
    }
    // A page in the background is called less often, so it prepares more.
    if (this.pending || this.asking || run.next - context.currentTime > (document.hidden ? 4 * ahead : ahead)) return;
    this.asking = true;
    this.engine.ask("more", { turn, seconds: piece }, { urgent: 9 }).then(
      (chunk) => {
        this.asking = false;
        if (chunk?.channels.length && run === this.run) this.place(run, chunk);
        this.feed();
      },
      () => {
        this.asking = false;
      },
    );
  }

  private halt(): void {
    this.turn += 1;
    this.pending = false;
    this.again = false;
    window.clearInterval(this.timer);
    if (this.run) this.fade(this.run, 0);
    this.run = null;
  }
}
