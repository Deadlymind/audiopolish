// The recordings of a pile, and what has become of each of them.
import { toRecording, toResult } from "@/audio/edits";
import type { Stretch } from "@/audio/pcm";
import type { Facts } from "@/audio/settings";
import type { Trouble } from "@/engine/orders";
import { t } from "@/i18n";
import type { Treatment } from "./treatment";

export type Result = {
  file: File;
  /** Checksum for a ZIP file. */
  sum: number;
  loudness: number;
  seconds: number;
  /** The parts of the recording that it holds. */
  parts: readonly Stretch[];
  /** The settings it was made with. */
  made: string;
  /** True once it was downloaded. */
  saved: boolean;
};

export type Item = {
  id: number;
  source: { file: File } | { sample: "voice"; /** In dB. */ gain: number };
  /** As the file is called. The English name of a sample. */
  name: string;
  /** What the result of a sample is called, in English and without an ending. */
  stem?: string;
  /** "failed" when it cannot be read at all. */
  state: "waiting" | "reading" | "ready" | "working" | "failed";
  /** From 0 to 1 while something is done with it. */
  part: number;
  seconds: number;
  /** What was found out about the recording. */
  facts: Pick<Facts, "loudness" | "channels" | "side"> | null;
  /** Stays until there is a newer one, also when the settings have changed. */
  result: Result | null;
  /** What went wrong the last time something was done with it. */
  trouble: Trouble | null;
};

let count = 0;
export const itemOf = (source: Item["source"], name: string, stem?: string): Item => {
  count += 1;
  return { id: count, source, name, stem, state: "waiting", part: 0, seconds: 0, facts: null, result: null, trouble: null };
};
export const isSample = ({ source }: Pick<Item, "source">): boolean => "sample" in source;

/** The words for a sample are ours, so they follow the language of the page. */
export const nameOf = (item: Pick<Item, "source" | "name">): string => (isSample(item) ? t(item.name) : item.name);
export const resultName = ({ name, stem }: Pick<Item, "name" | "stem">): string => (stem ? t(stem) : `${name.replace(/\.[^.]+$/, "")}-${t("polished")}`);

/** Everything in a treatment that shows in a file. The same settings give the same mark. */
export function markOf({ output: { kind, bits, bitrate }, ...rest }: Treatment): string {
  return JSON.stringify([rest, kind, kind === "wav" || kind === "flac" ? bits : bitrate]);
}
export const isFresh = ({ result }: Pick<Item, "result">, mark: string): boolean => result?.made === mark;
/** Whether the next run has something to do for it. */
export const isOpen = (item: Pick<Item, "state" | "result">, mark: string): boolean => item.state !== "failed" && !isFresh(item, mark);

/** Whether closing the page would lose work: an unfinished run, or files nobody has downloaded. The samples do not count. */
export const atStake = (items: readonly Pick<Item, "source" | "result">[], running: boolean): boolean => items.some((item) => !isSample(item) && (running || (item.result !== null && !item.result.saved)));

/** Puts items back where they were: behind the nearest one before them that is still there. */
export function putBack<T extends { id: number }>(now: readonly T[], gone: readonly T[], before: readonly T[]): T[] {
  const list = [...now];
  for (const item of gone) {
    if (list.some(({ id }) => id === item.id)) continue;
    const earlier = new Set(before.slice(0, before.findIndex(({ id }) => id === item.id)).map(({ id }) => id));
    let at = list.length;
    while (at > 0 && !earlier.has(list[at - 1].id)) at -= 1;
    list.splice(at, 0, item);
  }
  return list;
}

export type Side = "original" | "result";
/** The same moment in the other one of the two, in seconds. Where there is nothing more to hear, it is the beginning. */
export function across({ parts, seconds }: Pick<Result, "parts" | "seconds">, to: Side, moment: number): number {
  if (to === "original") return toRecording(parts, moment);
  const at = toResult(parts, moment);
  return at < seconds - 0.1 ? at : 0;
}
