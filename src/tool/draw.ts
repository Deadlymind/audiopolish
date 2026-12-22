// What the window of the editor shows, drawn on one canvas: the time scale, the
// recording behind, the result in front, its fades and the repaired clicks.
import { toResult } from "@/audio/edits";
import { fadeShape } from "@/audio/grains";
import { clamp, type Stretch, toGain } from "@/audio/pcm";
import type { Edit } from "@/audio/settings";
import type { Shape } from "@/engine/orders";
import { clock } from "@/rack/numbers";

export const rulerHeight = 24;
const steps = [0.005, 0.01, 0.02, 0.05, 0.1, 0.2, 0.5, 1, 2, 5, 10, 15, 30, 60, 120, 300, 600, 900, 1800, 3600];

export type Plot = { width: number; height: number; view: Stretch };
/** Air above the highest peak, in pixels. */
const margin = 4;
/** The middle line of the wave, and how far a peak at full height reaches from it. */
export const middleOf = (height: number): { middle: number; half: number } => ({ middle: rulerHeight + (height - rulerHeight) / 2, half: (height - rulerHeight) / 2 - margin });
export const placeIn = ({ width, view }: Plot, moment: number): number => ((moment - view.from) / (view.to - view.from)) * width;

export function drawRuler(context: CanvasRenderingContext2D, plot: Plot, font: string): void {
  const { width, height, view } = plot;
  const span = view.to - view.from;
  const step = steps.find((one) => (one / span) * width > 84) ?? 3600;
  const parts = step >= 60 ? 6 : step.toString().includes("2") ? 4 : 5;
  const places = step >= 1 ? 0 : step >= 0.1 ? 1 : step >= 0.01 ? 2 : 3;
  context.font = `600 13px ${font}`;
  context.textBaseline = "middle";
  const fine = step / parts;
  for (let index = Math.ceil(view.from / fine); index * fine <= view.to; index += 1) {
    const moment = index * fine;
    const x = Math.round(placeIn(plot, moment)) + 0.5;
    const strong = index % parts === 0;
    context.fillStyle = strong ? "#5f7288" : "#33424f";
    context.fillRect(x - 0.5, strong ? 4 : rulerHeight - 7, 1, strong ? rulerHeight - 4 : 7);
    if (!strong) continue;
    context.fillStyle = "#1d2935";
    context.fillRect(x - 0.5, rulerHeight, 1, height - rulerHeight);
    context.fillStyle = "#b9c5d3";
    context.fillText(clock(moment, places), x + 5, 11);
  }
}

/** Lowest and highest value for columns of a view, from the outline or from exact samples. */
export type Columns = (column: number) => readonly [low: number, high: number];

export function columnsFrom({ low, high }: Shape, rate: number, { view }: Plot, count: number): Columns {
  const perSecond = rate / 64;
  const width = (view.to - view.from) / count;
  return (column) => {
    const first = Math.max(0, Math.min(low.length - 1, Math.floor((view.from + column * width) * perSecond)));
    const last = Math.min(low.length, Math.max(first + 1, Math.ceil((view.from + (column + 1) * width) * perSecond)));
    let least = low[first];
    let most = high[first];
    for (let index = first + 1; index < last; index += 1) {
      if (low[index] < least) least = low[index];
      if (high[index] > most) most = high[index];
    }
    return [least, most];
  };
}
export const columnsOfPairs =
  (pairs: Float32Array): Columns =>
  (column) => [pairs[column * 2], pairs[column * 2 + 1]];

/** Gain of the result for every column: level, fades, and nothing where the recording was cut. */
export function gainsFor({ view }: Plot, count: number, parts: readonly Stretch[], seconds: number, { fadeIn, fadeOut, reverse }: Edit, gain: number): Float32Array {
  const gains = new Float32Array(count);
  const factor = toGain(gain);
  let part = 0;
  for (let column = 0; column < count; column += 1) {
    const moment = view.from + ((column + 0.5) / count) * (view.to - view.from);
    while (part < parts.length && moment >= parts[part].to) part += 1;
    if (part >= parts.length || moment < parts[part].from) continue;
    if (!fadeIn && !fadeOut) {
      gains[column] = factor;
      continue;
    }
    const at = toResult(parts, moment, reverse);
    gains[column] = factor * (fadeIn ? fadeShape(at / fadeIn) : 1) * (fadeOut ? fadeShape((seconds - at) / fadeOut) : 1);
  }
  return gains;
}

export type LevelLine = { level: number; y: number; /** Whether there is room for the number. */ named: boolean; ceiling?: true };
/** Levels worth a line, in dBFS, and where the limiter begins. Those outside the window and those too close to the middle are left out. */
export function levelLines(height: number, lift: number, ceiling: number | null): LevelLine[] {
  const { middle, half } = middleOf(height);
  const lines: LevelLine[] = [];
  let above = Number.NEGATIVE_INFINITY;
  for (const level of [-6, -12, -24]) {
    const y = middle - toGain(level) * lift * half;
    if (y < rulerHeight + 10 || y > middle - 16) continue;
    const named = y - above >= 30;
    if (named) above = y;
    lines.push({ level, y, named });
  }
  const top = ceiling === null ? -1 : middle - toGain(ceiling) * lift * half;
  if (ceiling !== null && top >= rulerHeight) lines.push({ level: ceiling, y: top, named: true, ceiling: true });
  return lines;
}

/** The same distance above and below the middle. */
export function drawLevels(context: CanvasRenderingContext2D, { width, height }: Plot, lines: readonly LevelLine[]): void {
  const { middle } = middleOf(height);
  for (const line of lines) {
    context.fillStyle = line.ceiling ? "#8d5a3a" : "#26333f";
    for (const y of [line.y, 2 * middle - line.y]) {
      if (line.ceiling) for (let x = 0; x < width; x += 9) context.fillRect(x, Math.round(y), 5, 1);
      else context.fillRect(0, Math.round(y), width, 1);
    }
  }
}

/** One bar per column. `top` cuts off what the limiter does not let through, `lift` makes everything larger. */
export function drawWave(context: CanvasRenderingContext2D, plot: Plot, count: number, columns: Columns, colour: string, lift: number, gains?: Float32Array, top = 1): void {
  const { middle, half } = middleOf(plot.height);
  const step = plot.width / count;
  const reach = (value: number) => middle - clamp(clamp(value, -top, top) * lift, -1, 1) * half;
  context.fillStyle = colour;
  context.beginPath();
  for (let column = 0; column < count; column += 1) {
    const gain = gains ? gains[column] : 1;
    if (gains && !gain) continue;
    const [low, high] = columns(column);
    const from = reach(high * gain);
    const to = reach(low * gain);
    const thick = Math.max(1, to - from);
    context.rect(column * step, (from + to - thick) / 2, step, thick);
  }
  context.fill();
}

/** Small marks in the time scale where a click was repaired. */
export function drawClicks(context: CanvasRenderingContext2D, plot: Plot, moments: readonly number[]): void {
  context.fillStyle = "#ffb27a";
  context.beginPath();
  let last = -10;
  for (const moment of moments) {
    const x = placeIn(plot, moment);
    // Too many to tell apart stay one mark.
    if (x < -5 || x > plot.width + 5 || x - last < 3) continue;
    last = x;
    context.moveTo(x - 4.5, rulerHeight);
    context.lineTo(x + 4.5, rulerHeight);
    context.lineTo(x, rulerHeight + 8);
  }
  context.fill();
}

/** What lies between the kept parts, within the trimmed range. */
export function gapsBetween(parts: readonly Stretch[], start: number, end: number): Stretch[] {
  const gaps: Stretch[] = [];
  let at = start;
  for (const { from, to } of parts) {
    if (from - at > 0.001) gaps.push({ from: at, to: from });
    at = to;
  }
  if (end - at > 0.001) gaps.push({ from: at, to: end });
  return gaps;
}
