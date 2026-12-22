// One treatment for many recordings, and what it means for each of them.
import { trimmed } from "@/audio/edits";
import { defaultOutput, type Edit, fadesOf, type Output, ownMono, polished, type Program, type Sound, targetOf, wholeOf } from "@/audio/settings";
import type { Opened } from "@/engine/orders";

export type Treatment = {
  /** What was set by hand in the editor, used as it is except for the place of the noise. null: the knob decides. */
  exact: Sound | null;
  program: Program;
  amount: number;
  /** Loudness that every recording is brought to, in LUFS. */
  target: number;
  /** Trim silence at both ends, and the longest pause in seconds, 0 for any. */
  trim: boolean;
  pause: number;
  output: Output;
};
export const firstTreatment: Treatment = { exact: null, program: "voice", amount: 80, target: targetOf("voice"), trim: true, pause: 0, output: { ...defaultOutput, bits: 16 } };

/** Settings that come from the editor. What only the knob has set there is worked out anew for every recording. */
export function withSound(now: Treatment, sound: Sound): Treatment {
  const { byHand, program, amount, level } = sound;
  return { ...now, exact: byHand || ownMono(sound) ? sound : null, program, amount, target: byHand && level.on && level.mode === "loudness" ? level.target : targetOf(program) };
}

/** Whether the recordings are brought to one loudness. Only settings from the editor can say otherwise. */
export const setsLoudness = ({ exact }: Treatment): boolean => !exact || (exact.level.on && exact.level.mode === "loudness");

export function soundFor(treatment: Treatment, { facts }: Pick<Opened, "facts">): Sound {
  const { exact, program, amount, target } = treatment;
  const sound = exact ?? polished(program, amount, facts);
  const level: Sound["level"] = setsLoudness(treatment) ? { ...sound.level, on: true, mode: "loudness", target } : sound.level;
  // The knob leaves the limiter off at 0, but a quiet recording still has to be made louder safely.
  if (!exact) return { ...sound, level, limiter: { ...sound.limiter, on: true } };
  // Every recording has its own noise and its own mains.
  return { ...sound, level, noise: { ...sound.noise, quiet: null }, cuts: { ...sound.cuts, hum: sound.cuts.hum ? facts.hum : 0 } };
}

export function editFor({ trim, pause, exact, program }: Treatment, { seconds, levels }: Pick<Opened, "seconds" | "levels">): Edit {
  const edit = { ...wholeOf(seconds), pause };
  const range = trim ? trimmed(levels) : null;
  if (!range || range.to - range.from < 0.05) return edit;
  const [fadeIn, fadeOut] = fadesOf(exact?.program ?? program);
  return { ...edit, start: range.from, end: range.to, fadeIn, fadeOut };
}
