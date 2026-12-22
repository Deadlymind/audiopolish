// The first sight of the editor, small enough to come with the page: outlines of
// the sample as text, and the numbers that belong to them.
import { type Facts, polished, type Sound } from "@/audio/settings";
import type { Opened, SampleName, Shape, Weighed } from "@/engine/orders";
import type { Project, Source, Take } from "./bench";

type Outline = { /** Both ends of the wave for every 256 samples, a byte each. */ wave: string };
export type First = {
  project: Project;
  opened: Omit<Opened, "low" | "high" | "levels"> & Outline & { /** How many blocks of 64 samples there are. */ blocks: number };
  weighed: Omit<Weighed, "levels" | "meters" | "shape"> & Outline & { levels: number[] };
};

/** Where "Polish it" turns the knob to: clean, and still like the same room. */
export const suggested = 70;
/** How far the knob is turned when a sample is opened. A recording of one's own stays as it is at first. */
const firstTurn: Record<SampleName, number> = { voice: suggested, keys: 60 };
export const firstSound = ({ sample }: Pick<Source, "sample">, facts: Facts): Sound => polished(sample === "keys" ? "music" : "voice", sample ? firstTurn[sample] : 0, facts);

const together = 4;
export function packed({ low, high }: Shape): string {
  const bytes = new Uint8Array(Math.ceil(low.length / together) * 2);
  for (let index = 0; index < low.length; index += 1) {
    const at = Math.floor(index / together) * 2;
    bytes[at] = Math.max(bytes[at], Math.min(255, Math.round(-low[index] * 255)));
    bytes[at + 1] = Math.max(bytes[at + 1], Math.min(255, Math.round(high[index] * 255)));
  }
  return btoa(Array.from(bytes, (byte) => String.fromCharCode(byte)).join(""));
}
export function unpacked(wave: string, blocks: number): Shape {
  const bytes = atob(wave);
  const side = (which: 0 | 1, sign: 1 | -1) => Float32Array.from({ length: blocks }, (_, index) => (sign * bytes.charCodeAt(Math.floor(index / together) * 2 + which)) / 255);
  return { low: side(0, -1), high: side(1, 1) };
}

/** The sample as if it were open. Its number 0 says that the engine does not know it yet. */
export function previewOf({ opened: { wave, blocks, ...opened }, weighed: { wave: treated, levels, ...weighed } }: First): { take: Take; weighed: Weighed } {
  const none = new Float32Array(0);
  const still = { loudness: none, peak: none, reduction: none };
  return {
    take: { id: 0, source: { sample: "voice" }, opened: { ...opened, ...unpacked(wave, blocks), levels: none } },
    weighed: { ...weighed, levels: Float32Array.from(levels), shape: unpacked(treated, blocks), meters: { after: still, before: still } },
  };
}
