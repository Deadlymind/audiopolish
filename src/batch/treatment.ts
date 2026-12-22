// One treatment for many recordings, and what it means for each of them.
import { trimmed } from "@/audio/edits";
import { bothSpeakers, defaultOutput, type Edit, isSingle, mixesToMono, type Output, polished, type Program, type Sound, targetOf, wholeOf, within } from "@/audio/settings";
import type { Opened } from "@/engine/orders";

export type Treatment = {
  /** What was set by hand in the editor, used as it is except for the place of the noise. null: the knob decides. */
  exact: Sound | null;
  program: Program;
  amount: number;
  /** Loudness that every recording is brought to, in LUFS. */
  target: number;
  /** One channel, also for recordings with two. */
  mono: boolean;
  /** Trim silence at both ends, and the longest pause in seconds, 0 for any. */
  trim: boolean;
  pause: number;
  output: Output;
};
export const firstTreatment: Treatment = { exact: null, program: "voice", amount: 80, target: targetOf("voice", true), mono: true, trim: true, pause: 0, output: { ...defaultOutput, bits: 16 } };

const moved = (target: number, from: boolean, to: boolean) => (from === to ? target : within("target", target + (to ? -bothSpeakers : bothSpeakers)));

/** One channel or two. The target moves along, so that the results sound as loud as before. */
export const mixedTo = (now: Treatment, mono: boolean): Treatment => ({ ...now, mono, target: moved(now.target, now.mono, mono) });

/** Another kind of recording, with the loudness and the channels that suit it. What was chosen by hand stays. */
export function ofProgram(now: Treatment, program: Program): Treatment {
  const mono = now.mono === mixesToMono(now.program) ? mixesToMono(program) : now.mono;
  const chosen = now.target !== targetOf(now.program, now.mono);
  return { ...now, exact: null, program, mono, target: chosen ? moved(now.target, now.mono, mono) : targetOf(program, mono) };
}

/** Settings that come from the editor, from a recording with so many channels. What only the knob has set there is worked out anew for every recording. */
export function withSound(now: Treatment, sound: Sound, channels: number): Treatment {
  const { byHand, program, amount, level, mono } = sound;
  const loudness = level.mode === "loudness";
  const chosen = loudness && (level.own || (byHand && level.on));
  return { ...now, exact: byHand || (level.own && !loudness) ? sound : null, program, amount, mono, target: chosen ? moved(level.target, isSingle(sound, { channels }), mono) : targetOf(program, mono) };
}

/** Whether the recordings are brought to one loudness. Only settings from the editor can say otherwise. */
export const setsLoudness = ({ exact }: Treatment): boolean => !exact || (exact.level.on && exact.level.mode === "loudness");

/** The loudness for a recording with so many channels. Where two stay two, one alone gets less: it plays from both speakers. */
export const targetFor = ({ target, mono }: Treatment, channels: number): number => moved(target, mono, isSingle({ mono }, { channels }));

export function soundFor(treatment: Treatment, { facts }: Pick<Opened, "facts">): Sound {
  const { exact, program, amount, mono } = treatment;
  const sound = exact ?? polished(program, amount, facts, { mono });
  const level: Sound["level"] = setsLoudness(treatment) ? { ...sound.level, on: true, mode: "loudness", target: targetFor(treatment, facts.channels) } : sound.level;
  // The knob leaves the limiter off at 0, but a quiet recording still has to be made louder safely.
  if (!exact) return { ...sound, level, limiter: { ...sound.limiter, on: true } };
  // Every recording has its own noise and its own mains.
  return { ...sound, mono, level, noise: { ...sound.noise, quiet: null }, cuts: { ...sound.cuts, hum: sound.cuts.hum ? facts.hum : 0 } };
}

/** Just long enough that a cut in the middle of a sound does not click. */
const soft = 0.005;

export function editFor({ trim, pause }: Pick<Treatment, "trim" | "pause">, { seconds, levels }: Pick<Opened, "seconds" | "levels">): Edit {
  const edit = { ...wholeOf(seconds), pause };
  const range = trim ? trimmed(levels) : null;
  if (!range || range.to - range.from < 0.05) return edit;
  return { ...edit, start: range.from, end: range.to, fadeIn: range.from > 0 ? soft : 0, fadeOut: range.to < seconds ? soft : 0 };
}
