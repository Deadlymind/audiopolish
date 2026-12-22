// Which parts of the recording are kept, in which order they play, and where a
// moment of the result lies in the recording. Times are seconds.
import { clamp, percentile, type Stretch } from "./pcm";
import type { Edit } from "./settings";

/** Overlapping and touching stretches become one. */
export function joined(stretches: readonly Stretch[]): Stretch[] {
  const result: Stretch[] = [];
  for (const { from, to } of stretches.filter((one) => one.to > one.from).sort((a, b) => a.from - b.from)) {
    const last = result.at(-1);
    if (last && from <= last.to) last.to = Math.max(last.to, to);
    else result.push({ from, to });
  }
  return result;
}

/** The middle of every pause that is longer than wanted. */
export const shortened = (pauses: readonly Stretch[], longest: number): Stretch[] =>
  longest > 0 ? pauses.filter((pause) => pause.to - pause.from > longest).map((pause) => ({ from: pause.from + longest / 2, to: pause.to - longest / 2 })) : [];

/** Anything shorter than this is not worth a splice. */
const crumb = 0.02;

/** What is kept, in the order of the recording. Never empty: at least a moment stays. */
export function keptParts(edit: Edit, pauses: readonly Stretch[]): Stretch[] {
  const parts: Stretch[] = [];
  let at = edit.start;
  for (const gap of joined([...edit.gone, ...shortened(pauses, edit.pause)])) {
    const from = clamp(gap.from, edit.start, edit.end);
    const to = clamp(gap.to, edit.start, edit.end);
    if (to - from < crumb / 2) continue;
    if (from - at >= crumb) parts.push({ from: at, to: from });
    at = Math.max(at, to);
  }
  if (edit.end - at >= crumb || !parts.length) parts.push({ from: Math.min(at, edit.end), to: edit.end });
  return parts;
}

export const lengthOfParts = (parts: readonly Stretch[]): number => parts.reduce((sum, part) => sum + part.to - part.from, 0);

/** Where a moment of the recording is heard in the result. A moment that was cut moves to the splice. */
export function toResult(parts: readonly Stretch[], moment: number, reverse = false): number {
  let before = 0;
  for (const { from, to } of parts) {
    if (moment < to) {
      before += Math.max(0, moment - from);
      break;
    }
    before += to - from;
  }
  return reverse ? lengthOfParts(parts) - before : before;
}

/** Where a moment of the result comes from. */
export function toRecording(parts: readonly Stretch[], moment: number, reverse = false): number {
  let left = reverse ? lengthOfParts(parts) - moment : moment;
  for (const { from, to } of parts) {
    if (left < to - from) return from + Math.max(0, left);
    left -= to - from;
  }
  return parts.at(-1)?.to ?? 0;
}

/** Takes a stretch out, or puts back every cut that touches it. */
export const without = (gone: readonly Stretch[], stretch: Stretch): Stretch[] => joined([...gone, stretch]);
export const restored = (gone: readonly Stretch[], stretch: Stretch): Stretch[] => gone.filter((one) => one.to <= stretch.from || one.from >= stretch.to);

/** Mean level in dB for every 10 ms, as the list `findPauses` works on. */
export type Levels = Float32Array;
export const levelStep = 0.01;

/** The level that separates the pauses from the sound, or null when the recording has no clear pauses. */
export function pauseLevel(levels: Levels): number | null {
  const heard = levels.filter((level) => level > -100);
  if (heard.length < 20) return null;
  const floor = percentile(heard, 0.08);
  const loud = percentile(heard, 0.92);
  if (loud - floor < 9) return null;
  return Math.min(floor + Math.max(5, (loud - floor) * 0.35), loud - 6);
}

/** Pauses of at least a quarter of a second. Short sounds in between, such as a click, do not end them. */
export function findPauses(levels: Levels, shortest = 0.25): Stretch[] {
  const level = pauseLevel(levels);
  if (level === null) return [];
  // Words need air around them: consonants begin and end below the threshold.
  const margin = Math.round(0.06 / levelStep);
  const blip = Math.round(0.04 / levelStep);
  const sounds: { from: number; to: number }[] = [];
  for (let at = 0; at < levels.length; at += 1) {
    if (levels[at] < level) continue;
    const last = sounds.at(-1);
    if (last && at - last.to <= blip) last.to = at + 1;
    else sounds.push({ from: at, to: at + 1 });
  }
  const pauses: Stretch[] = [];
  let quietFrom = 0;
  const add = (to: number) => {
    if ((to - quietFrom) * levelStep >= shortest) pauses.push({ from: quietFrom * levelStep, to: to * levelStep });
  };
  for (const { from, to } of sounds) {
    if (to - from < blip) continue;
    add(from - margin);
    quietFrom = Math.max(quietFrom, to + margin);
  }
  add(levels.length);
  return pauses;
}

/** Start and end without the silence around the sound, with a little air left. null when there is only silence. */
export function trimmed(levels: Levels, air = 0.08): Stretch | null {
  const level = pauseLevel(levels) ?? -60;
  const blip = 3;
  let first = -1;
  let last = -1;
  for (let at = 0; at + blip <= levels.length; at += 1) {
    let sound = true;
    for (let step = 0; step < blip; step += 1) if (levels[at + step] < level) sound = false;
    if (!sound) continue;
    if (first < 0) first = at;
    last = at + blip;
  }
  if (first < 0) return null;
  return { from: Math.max(0, first * levelStep - air), to: Math.min(levels.length * levelStep, last * levelStep + air) };
}
