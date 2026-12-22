// Where a run of the playback begins and where it ends.
import type { Stretch } from "@/audio/pcm";

export type Passage = {
  from: number;
  /** null: it goes on to the end of the result. */
  to: number | null;
  /** Where a loop begins again. */
  back: number;
};

/**
 * All times are seconds of the result.
 * @param position where playback is to begin. It may lie behind the end: changed settings are heard a moment
 *   later, and by then a loop has started over.
 * @param part the marked part, which is played by itself
 * @param inside true when that part is playing already, false when somebody chose the position
 */
export function passageFrom(position: number, seconds: number, part: Stretch | null, loop: boolean, inside = false): Passage {
  // Behind the marked part there is no end to stop at. Whoever puts the needle there wants to hear the rest.
  if (part && !loop && !inside && position >= part.to - 0.01) return { from: position, to: null, back: 0 };
  const back = part?.from ?? 0;
  const end = part?.to ?? seconds;
  const passage = { from: position, to: part ? end : null, back };
  if (position < end - 0.005) return passage;
  if (!loop) return { ...passage, from: end };
  return { ...passage, from: inside ? back + (Math.max(0, position - end) % Math.max(0.02, end - back)) : back };
}
