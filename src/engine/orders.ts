// What the page asks the worker for, and what comes back.
import type { Bytes } from "@/audio/bytes";
import type { Levels } from "@/audio/edits";
import type { Meters, Reading, Solved } from "@/audio/grains";
import type { PCM, Samples, Stretch } from "@/audio/pcm";
import type { Look } from "@/audio/picture";
import type { Edit, Facts, FileKind, Output, Sound } from "@/audio/settings";

export type SampleName = "voice" | "keys";
/** What comes out of the speakers: the result, the recording as it was, or only what the noise reduction took away. */
export type Monitor = "result" | "original" | "removed";

/** Lowest and highest value for every 64 samples of the recording. */
export type Shape = { low: Samples; high: Samples };

export type Opened = Shape & {
  rate: number;
  channels: number;
  /** Channels in the file. More than two are mixed down to two. */
  had: number;
  seconds: number;
  facts: Facts;
  pauses: Stretch[];
  levels: Levels;
};

export type Weighed = {
  /** The result, and the same parts of the recording as they were. */
  after: Solved;
  before: Reading;
  /** Loudness of the quiet stretch in LUFS, after and before. null when there is none. */
  noise: { after: number; before: number } | null;
  /** Needles for every 20 ms of the result. */
  meters: { after: Meters; before: Meters };
  /** What was kept, and how long the result is. */
  parts: Stretch[];
  seconds: number;
  /** The treated recording before level, fades and limiter. */
  shape: Shape;
  /** How often each level arrives at the gate, from -90 dBFS in steps of 1 dB. */
  levels: Float32Array;
  /** Moments at which a click was repaired. */
  clicks: number[];
};

/** A few samples of the result, and the moment of the result they begin at. No channels: the run is over. */
export type Chunk = { at: number; channels: Samples[]; /** True when the result ends with this chunk. */ last: boolean };

export type Written = {
  parts: Bytes[];
  type: string;
  ending: string;
  size: number;
  seconds: number;
  rate: number;
  channels: number;
  loudness: number;
  peak: number;
  /** Samples that were higher than the file can hold. */
  clipped: number;
  /** Checksum for a ZIP file, or 0 when it was not asked for. */
  sum: number;
};

export type Orders = {
  open: { order: { source: { sample: SampleName; /** In dB. */ gain?: number } | { file: Blob } | { pcm: PCM }; /** Most samples, all channels together. */ most: number }; answer: Opened };
  weigh: { order: { sound: Sound; edit: Edit }; answer: Weighed };
  picture: { order: { sound: Sound | null; removed?: boolean; look: Look }; answer: Uint8Array<ArrayBuffer> };
  /** Lowest and highest value for each column, one after the other. */
  wave: { order: { sound: Sound | null; from: number; to: number; width: number }; answer: Samples };
  play: { order: { /** Number of the run. "more" goes on with it only while it is the current one. */ turn: number; sound: Sound; edit: Edit; monitor: Monitor; from: number; /** Where it ends, null for the end of the result, and where a loop begins again. */ to: number | null; back: number; loop: boolean; /** True to hear the original as loud as the result. */ matched: boolean }; answer: Chunk };
  more: { order: { turn: number; seconds: number }; answer: Chunk };
  write: { order: { sound: Sound; edit: Edit; output: Output; summed?: boolean }; answer: Written };
  kinds: { order: Record<string, never>; answer: FileKind[] };
};
export type Kind = keyof Orders;

export type Message = { [K in Kind]: { id: number; kind: K; /** A new order replaces older ones in the same lane. */ lane: string | null; /** Higher goes first. */ urgent: number; order: Orders[K]["order"] } }[Kind];
export type Reply =
  | { id: number; answer: Orders[Kind]["answer"] }
  | { id: number; progress: number; shape?: Shape & { from: number } }
  | { id: number; failed: Trouble }
  | { id: number; dropped: true };

/** Reasons for which an order cannot be carried out. The page has a sentence for each. */
export type Trouble = "unreadable" | "short" | "long" | "encoder" | "internal";
export class Problem extends Error {
  readonly reason: Trouble;
  constructor(reason: Trouble, cause?: unknown) {
    super(reason, { cause });
    this.name = "Problem";
    this.reason = reason;
  }
}
