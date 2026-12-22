// Everything a visitor can set, as plain data: it is what the undo history,
// the draft and the worker pass around.
import type { Hum } from "./filters";
import { clamp, mix, type Stretch } from "./pcm";

export type Program = "voice" | "music" | "soft";
export type LevelMode = "loudness" | "peak" | "gain";
export type { Hum };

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
  /** Loudness in LUFS, peak in dBTP or a plain gain in dB. `own` once it was chosen by hand: the Polish knob leaves it alone. */
  level: { on: boolean; mode: LevelMode; target: number; peak: number; gain: number; own?: boolean };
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

/** Loudness of a stereo file to aim for, as streaming services, podcast platforms and broadcasters publish it. */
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
  /** The highest level once hum and rumble are filtered out. */
  restPeak: number;
  /** Mains hum that stands out of the noise. */
  hum: Hum;
  /** 1 or 2. */
  channels: number;
  /** The side that stands for both when one channel is wanted but the two cancel each other out. null: their mean. */
  side: 0 | 1 | null;
};
export const noFacts: Facts = { loudness: -20, peak: -1, quiet: null, noise: -90, noisePeak: -80, restPeak: -80, hum: 0, channels: 2, side: null };

/** A single channel comes out of both speakers. That makes it this much louder than its file says, in LU. */
export const bothSpeakers = 3;
/** Whether the result has a single channel. */
export const isSingle = ({ mono }: Pick<Sound, "mono">, { channels }: Pick<Facts, "channels">): boolean => mono || channels === 1;

const recipes: Record<Program, { reduction: number; clicks: number; low: number; high: number; range: number; target: number; ceiling: number; mono: boolean }> = {
  voice: { reduction: 26, clicks: 60, low: 80, high: 0, range: 12, target: -16, ceiling: -1, mono: true },
  music: { reduction: 0, clicks: 0, low: 25, high: 0, range: 0, target: -14, ceiling: -1, mono: false },
  soft: { reduction: 10, clicks: 50, low: 55, high: 7500, range: 6, target: -18, ceiling: -3, mono: false },
};
export const mixesToMono = (program: Program): boolean => recipes[program].mono;
/** The loudness that suits a kind of recording, for a result with one channel or with two. */
export const targetOf = (program: Program, single: boolean): number => recipes[program].target - (single ? bothSpeakers : 0);
/** From here on the knob only cleans: the loudness has reached its target and stays there. */
export const loudFrom = 50;
/** From here on the knob takes the mains hum out. */
const humFrom = 30;

const round = (value: number, step: number) => Number((Math.round(value / step) * step).toFixed(4));

/** Choices that do not come from the knob: where the noise is, and one channel or two. */
export type Own = { quiet?: Stretch | null; mono?: boolean };

/** The settings of all modules for one position of the Polish knob. At 0 the recording stays as it is. */
export function polished(program: Program, amount: number, facts: Facts = noFacts, { quiet = null, mono }: Own = {}): Sound {
  const recipe = recipes[program];
  const part = clamp(amount / 100);
  const some = part > 0;
  const reduction = round(recipe.reduction * part, 0.5);
  const clicks = part >= 0.1 ? recipe.clicks : 0;
  const learns = reduction > 0 && (facts.quiet !== null || quiet !== null);
  const hum = amount >= humFrom && program !== "music" ? facts.hum : 0;
  // The gate sits just above the noise that is left behind the filters. Where no noise is known there is nothing to shut out.
  const floor = facts.quiet ? (hum || amount >= 50 ? facts.restPeak : facts.noisePeak) - reduction * 0.6 + 6 : Number.NEGATIVE_INFINITY;
  const noisy = floor > limits.threshold[0];
  const one = mono ?? (some && recipe.mono);
  const target = targetOf(program, isSingle({ mono: one }, facts));
  const loudness = Number.isFinite(facts.loudness) ? clamp(facts.loudness, limits.target[0], limits.target[1]) : target;
  return {
    program,
    amount: Math.round(part * 100),
    byHand: false,
    noise: { on: some && (learns || clicks > 0), reduction, sensitivity: 1.5, quiet, clicks },
    cuts: {
      on: some,
      low: some ? Math.round(mix(15, recipe.low, part)) : 0,
      high: some && recipe.high ? round(20_000 * (recipe.high / 20_000) ** part, 10) : 0,
      hum,
    },
    gate: { on: some && recipe.range > 0 && noisy, threshold: noisy ? within("threshold", round(floor, 0.5)) : -50, range: Math.round(recipe.range * part) },
    // On the way up the loudness comes along, so that the first step is no leap. Above that it stays at its target.
    level: { on: some, mode: "loudness", target: round(mix(loudness, target, clamp(amount / loudFrom)), 0.1), peak: -1, gain: 0 },
    limiter: { on: some, ceiling: recipe.ceiling },
    mono: one,
  };
}

/** True when mono or stereo was chosen by hand and not by the knob. */
const ownMono = ({ program, amount, mono }: Sound): boolean => mono !== (amount > 0 && recipes[program].mono);
/** True when something in there does not follow from the knob alone. */
export const hasOwn = (sound: Sound): boolean => sound.byHand || Boolean(sound.level.own) || ownMono(sound);

const moved = (level: Sound["level"], from: boolean, to: boolean): Sound["level"] => (from === to ? level : { ...level, target: within("target", level.target + (to ? -bothSpeakers : bothSpeakers)) });

/** The knob in another position, or for another kind of recording. Chosen by hand and therefore kept: a level, the place of the noise, and one channel or two. */
export function turned(now: Sound, program: Program, amount: number, facts: Facts = noFacts): Sound {
  const next = polished(program, amount, facts, { quiet: now.noise.quiet, mono: ownMono(now) ? now.mono : undefined });
  return now.level.own ? { ...next, level: { ...moved(now.level, isSingle(now, facts), isSingle(next, facts)), on: next.level.on } } : next;
}

/** Mixes to one channel, or leaves two. The target moves along, so that the result sounds as loud as before. */
export const mixed = (now: Sound, mono: boolean, facts: Pick<Facts, "channels"> = noFacts): Sound => ({ ...now, mono, level: moved(now.level, isSingle(now, facts), isSingle({ mono }, facts)) });

export const wholeOf = (duration: number): Edit => ({ start: 0, end: duration, gone: [], pause: 0, fadeIn: 0, fadeOut: 0, reverse: false });
export const defaultOutput: Output = { kind: "wav", bits: 24, bitrate: 128 };
