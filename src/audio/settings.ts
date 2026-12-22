// Everything a visitor can set, as plain data: it is what the undo history,
// the draft and the worker pass around.
import { clamp, mix, type Stretch } from "./pcm";

export type Program = "voice" | "music" | "soft";
export type LevelMode = "loudness" | "peak" | "gain";
export type Hum = 0 | 50 | 60;

export type Sound = {
  /** What kind of recording it is, and how far the Polish knob is turned, 0 to 100. */
  program: Program;
  amount: number;
  /** True when a module was changed since the knob was turned. */
  byHand: boolean;
  noise: {
    on: boolean;
    /** The most the noise is turned down, in dB. */
    reduction: number;
    /** How far above the learned level sound still counts as noise, in dB. */
    sensitivity: number;
    /** A stretch with nothing but noise. null: the quietest one is found by itself. */
    quiet: Stretch | null;
    /** How readily clicks are repaired, 0 (off) to 100. */
    clicks: number;
  };
  /** Corner frequencies in Hz, 0 for none, and the mains hum to notch out. */
  cuts: { on: boolean; low: number; high: number; hum: Hum };
  /** Threshold in dBFS, and how far quiet passages are turned down, in dB. */
  gate: { on: boolean; threshold: number; range: number };
  /** Loudness in LUFS, peak in dBTP or a plain gain in dB. */
  level: { on: boolean; mode: LevelMode; target: number; peak: number; gain: number };
  /** Ceiling in dBTP. */
  limiter: { on: boolean; ceiling: number };
  mono: boolean;
};

export type Edit = {
  /** What is kept, in seconds of the recording. */
  start: number;
  end: number;
  /** Parts cut out of the middle. */
  gone: Stretch[];
  /** Longest pause that stays, in seconds. 0 leaves all pauses alone. */
  pause: number;
  fadeIn: number;
  fadeOut: number;
  reverse: boolean;
};

export type FileKind = "wav" | "flac" | "opus" | "aac";
export type Output = { kind: FileKind; bits: 16 | 24; /** kbit/s for the compressed kinds. */ bitrate: number };

/** Smallest value, largest value and step of every control. */
export const limits = {
  amount: [0, 100, 1],
  reduction: [0, 36, 0.5],
  sensitivity: [-6, 12, 0.5],
  clicks: [0, 100, 1],
  low: [0, 400, 1],
  high: [1000, 20_000, 10],
  threshold: [-80, -18, 0.5],
  range: [0, 60, 1],
  target: [-36, -8, 0.1],
  peak: [-24, 0, 0.1],
  gain: [-30, 30, 0.1],
  ceiling: [-12, 0, 0.1],
  pause: [0.2, 3, 0.05],
  fade: [0, 10, 0.01],
} as const satisfies Record<string, readonly [number, number, number]>;
export type Limited = keyof typeof limits;
export const within = (name: Limited, value: number): number => clamp(Number.isFinite(value) ? value : limits[name][0], limits[name][0], limits[name][1]);

/** Loudness to aim for, as streaming services, podcast platforms and broadcasters publish it. */
export const targets = [
  { id: "broadcast", value: -23, ceiling: -1 },
  { id: "podcast", value: -16, ceiling: -1 },
  { id: "streaming", value: -14, ceiling: -1 },
] as const;

/** What was found out about the recording when it was opened. */
export type Facts = {
  /** Integrated loudness in LUFS and true peak in dBTP. */
  loudness: number;
  peak: number;
  /** Quietest stretch, or null when there is none to learn from. */
  quiet: Stretch | null;
  /** Level of the noise in that stretch: mean and highest, in dBFS. */
  noise: number;
  noisePeak: number;
  /** Mains hum that stands out of the noise. */
  hum: Hum;
};
export const noFacts: Facts = { loudness: -20, peak: -1, quiet: null, noise: -90, noisePeak: -80, hum: 0 };

const recipes: Record<Program, { reduction: number; clicks: number; low: number; high: number; range: number; target: number; ceiling: number; mono: boolean; fades: [number, number] }> = {
  voice: { reduction: 26, clicks: 60, low: 80, high: 0, range: 12, target: -16, ceiling: -1, mono: true, fades: [0.04, 0.12] },
  music: { reduction: 0, clicks: 0, low: 25, high: 0, range: 0, target: -14, ceiling: -1, mono: false, fades: [0.35, 0.65] },
  soft: { reduction: 10, clicks: 50, low: 55, high: 7500, range: 6, target: -18, ceiling: -3, mono: false, fades: [0.5, 1.1] },
};
export const fadesOf = (program: Program): [number, number] => recipes[program].fades;
export const targetOf = (program: Program): number => recipes[program].target;

const round = (value: number, step: number) => Math.round(value / step) * step;

/** The settings of all modules for one position of the Polish knob. At 0 the recording stays as it is. */
export function polished(program: Program, amount: number, facts: Facts = noFacts, quiet: Stretch | null = null): Sound {
  const recipe = recipes[program];
  const part = clamp(amount / 100);
  const some = part > 0;
  const reduction = round(recipe.reduction * part, 0.5);
  const loudness = Number.isFinite(facts.loudness) ? facts.loudness : recipe.target;
  // The gate sits just above the noise that is left. Where no noise is known there is nothing to shut out.
  const floor = facts.quiet ? facts.noisePeak - reduction * 0.6 + 6 : Number.NEGATIVE_INFINITY;
  const noisy = floor > limits.threshold[0];
  return {
    program,
    amount: Math.round(part * 100),
    byHand: false,
    noise: { on: some && reduction > 0 && (facts.quiet !== null || quiet !== null), reduction, sensitivity: 1.5, quiet, clicks: part >= 0.1 ? recipe.clicks : 0 },
    cuts: {
      on: some,
      low: some ? Math.round(mix(15, recipe.low, part)) : 0,
      high: some && recipe.high ? round(20_000 * (recipe.high / 20_000) ** part, 10) : 0,
      hum: part >= 0.5 && program !== "music" ? facts.hum : 0,
    },
    gate: { on: some && recipe.range > 0 && noisy, threshold: noisy ? within("threshold", round(floor, 0.5)) : -50, range: Math.round(recipe.range * part) },
    level: { on: some, mode: "loudness", target: round(mix(clamp(loudness, -36, -8), recipe.target, part), 0.1), peak: -1, gain: 0 },
    limiter: { on: some, ceiling: recipe.ceiling },
    mono: some && recipe.mono,
  };
}

/** True when mono or stereo was chosen by hand and not by the knob. */
export const ownMono = ({ program, amount, mono }: Sound): boolean => mono !== (amount > 0 && recipes[program].mono);

export const wholeOf = (duration: number): Edit => ({ start: 0, end: duration, gone: [], pause: 0, fadeIn: 0, fadeOut: 0, reverse: false });
export const defaultOutput: Output = { kind: "wav", bits: 24, bitrate: 128 };
