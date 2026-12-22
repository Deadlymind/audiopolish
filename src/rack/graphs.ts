// The line that runs through all modules. Its height is what happens to the
// sound: flat at 0 dB means nothing changes, lower means quieter. Every module
// has its own direction from left to right: pitch for the cuts, loudness of the
// passage for the others.
import { filtersFor, responseAt } from "@/audio/filters";
import { gated } from "@/audio/gate";
import { clamp } from "@/audio/pcm";
import { type Sound, within } from "@/audio/settings";

export type GraphKind = "cuts" | "gate" | "level" | "limiter";

/** Highest and lowest gain on the paper, in dB. */
export const top = 20;
export const bottom = -40;
export const heightOf = (gain: number, height: number): number => ((top - clamp(gain, bottom, top)) / (top - bottom)) * height;

type Span = { from: number; to: number; /** True when equal steps are equal ratios. */ log?: boolean };
/** What the width of a module stands for: Hz, dBFS before it, and dBFS after the gain. */
export const spans: Record<GraphKind, Span> = { cuts: { from: 20, to: 20_000, log: true }, gate: { from: -80, to: 0 }, level: { from: -60, to: 0 }, limiter: { from: -36, to: 12 } };
export const placeOf = (kind: GraphKind, value: number): number => {
  const { from, to, log } = spans[kind];
  return clamp(log ? Math.log(Math.max(from, value) / from) / Math.log(to / from) : (value - from) / (to - from));
};
export const valueAt = (kind: GraphKind, place: number): number => {
  const { from, to, log } = spans[kind];
  return log ? from * (to / from) ** place : from + (to - from) * place;
};

/** Gives the height of the line in dB for places from 0 to 1. */
export function lineOf(kind: GraphKind, sound: Sound, gain: number, rate = 48_000): (place: number) => number {
  if (kind === "cuts") {
    const filters = sound.cuts.on ? filtersFor({ ...sound.cuts, hum: 0 }, rate) : [];
    return (place) => (filters.length ? 20 * Math.log10(Math.max(1e-6, responseAt(filters, rate, Math.min(valueAt(kind, place), rate * 0.49)))) : 0);
  }
  if (kind === "gate") {
    return (place) => {
      const level = valueAt(kind, place);
      return sound.gate.on ? gated(level, sound.gate) - level : 0;
    };
  }
  if (kind === "level") return () => gain;
  return (place) => (sound.limiter.on ? Math.min(0, sound.limiter.ceiling - valueAt(kind, place)) : 0);
}

export type Handle = {
  id: string;
  label: string;
  /** Direction in which it is dragged. */
  axis: "x" | "y";
  place: number;
  gain: number;
  text: (sound: Sound) => { value: number; unit: "Hz" | "dB" | "LUFS" | "dBTP"; off?: boolean };
  /** The settings after moving it to a place or a gain. */
  move: (sound: Sound, to: { place: number; gain: number }) => Sound;
  /** The settings after some steps with the arrow keys. */
  nudge: (sound: Sound, steps: number) => Sound;
};

const steps = (value: number, step: number) => Number((Math.round(value / step) * step).toFixed(4));

export function handlesOf(kind: GraphKind, sound: Sound, gain: number): Handle[] {
  if (kind === "cuts") {
    const set = (now: Sound, change: Partial<Sound["cuts"]>): Sound => ({ ...now, byHand: true, cuts: { ...now.cuts, on: true, ...change } });
    const low = sound.cuts.on ? sound.cuts.low : 0;
    const high = sound.cuts.on ? sound.cuts.high : 0;
    const toLow = (value: number) => (value < 22 ? 0 : Math.round(within("low", value)));
    const toHigh = (value: number) => (value > 19_000 ? 0 : steps(within("high", value), 10));
    return [
      { id: "low", label: "Low cut", axis: "x", place: low ? placeOf(kind, low) : 0, gain: low ? -3 : 0, text: (now) => ({ value: now.cuts.low, unit: "Hz", off: !now.cuts.low || !now.cuts.on }), move: (now, { place }) => set(now, { low: toLow(valueAt(kind, place)) }), nudge: (now, by) => set(now, { low: toLow(Math.max(20, now.cuts.low) * 1.06 ** by) }) },
      { id: "high", label: "High cut", axis: "x", place: high ? placeOf(kind, high) : 1, gain: high ? -3 : 0, text: (now) => ({ value: now.cuts.high, unit: "Hz", off: !now.cuts.high || !now.cuts.on }), move: (now, { place }) => set(now, { high: toHigh(valueAt(kind, place)) }), nudge: (now, by) => set(now, { high: toHigh((now.cuts.high || 19_500) * 1.06 ** by) }) },
    ];
  }
  if (kind === "gate") {
    const set = (now: Sound, change: Partial<Sound["gate"]>): Sound => ({ ...now, byHand: true, gate: { ...now.gate, on: true, ...change } });
    const range = sound.gate.on ? sound.gate.range : 0;
    return [
      { id: "range", label: "Reduction", axis: "y", place: 0.04, gain: -range, text: (now) => ({ value: -now.gate.range, unit: "dB", off: !now.gate.on }), move: (now, { gain: to }) => set(now, { range: Math.round(within("range", Math.min(-to, -bottom))) }), nudge: (now, by) => set(now, { range: within("range", now.gate.range - by) }) },
      { id: "threshold", label: "Threshold", axis: "x", place: placeOf(kind, sound.gate.threshold), gain: 0, text: (now) => ({ value: now.gate.threshold, unit: "dB", off: !now.gate.on }), move: (now, { place }) => set(now, { threshold: steps(within("threshold", valueAt(kind, place)), 0.5) }), nudge: (now, by) => set(now, { threshold: within("threshold", now.gate.threshold + by * 0.5) }) },
    ];
  }
  if (kind === "level") {
    const { mode } = sound.level;
    const name = mode === "loudness" ? "target" : mode === "peak" ? "peak" : "gain";
    const set = (now: Sound, value: number): Sound => ({ ...now, byHand: true, level: { ...now.level, on: true, own: true, [name]: steps(within(name, value), 0.1) } });
    return [
      {
        id: "level",
        label: mode === "loudness" ? "Target loudness" : mode === "peak" ? "Target peak" : "Gain",
        axis: "y",
        place: 0.5,
        gain,
        text: (now) => ({ value: now.level[name], unit: mode === "loudness" ? "LUFS" : mode === "peak" ? "dBTP" : "dB", off: !now.level.on }),
        // The line follows the hand: the target moves by as much as the gain.
        move: (now, { gain: to }) => set(now, sound.level[name] + (to - gain)),
        nudge: (now, by) => set(now, now.level[name] + by * 0.5),
      },
    ];
  }
  const set = (now: Sound, ceiling: number): Sound => ({ ...now, byHand: true, limiter: { on: true, ceiling: steps(within("ceiling", ceiling), 0.1) } });
  return [{ id: "ceiling", label: "Ceiling", axis: "x", place: placeOf(kind, sound.limiter.on ? sound.limiter.ceiling : 12), gain: 0, text: (now) => ({ value: now.limiter.ceiling, unit: "dBTP", off: !now.limiter.on }), move: (now, { place }) => set(now, valueAt(kind, place)), nudge: (now, by) => set(now, now.limiter.ceiling + by * 0.1) }];
}

/** A filled shape under the line: how much of the sound lies at each place. */
export function hill(values: ArrayLike<number>, places: (index: number) => number, width: number, height: number, tall = 0.62): string {
  let most = 0;
  for (let index = 0; index < values.length; index += 1) most = Math.max(most, values[index]);
  if (!most) return "";
  const points: string[] = [];
  for (let index = 0; index < values.length; index += 1) {
    const place = places(index);
    if (place < 0 || place > 1) continue;
    points.push(`${(place * width).toFixed(1)} ${(height - (values[index] / most) * height * tall).toFixed(1)}`);
  }
  if (points.length < 2) return "";
  const [first] = points[0].split(" ");
  const [last] = (points.at(-1) as string).split(" ");
  return `M${first} ${height}L${points.join("L")}L${last} ${height}Z`;
}
