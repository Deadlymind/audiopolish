"use client";
import { keptParts, lengthOfParts, restored, trimmed, without } from "@/audio/edits";
import type { Stretch } from "@/audio/pcm";
import type { Edit } from "@/audio/settings";
import { leaveForBatch, leaveTreatment } from "@/engine/incoming";
import { t } from "@/i18n";
import { toast } from "@/kit";
import { digits } from "@/rack/numbers";
import { useBench } from "./bench";

/** Shortest result in seconds. */
const least = 0.05;
/** Shortest stretch from which noise can be learned. */
const lesson = 0.1;

/** Things to do with the marked part and the length, for buttons, keys and the palette. */
export function useActions() {
  const { take, sound, edit, changeEdit, changeSound, mark, setMark, setView } = useBench();
  const opened = take?.opened ?? null;
  const duration = opened?.seconds ?? 0;
  const pauses = opened?.pauses ?? [];

  const cutOut = ({ from, to }: Stretch) => {
    const next: Edit = { ...edit };
    // At either end a cut only moves the trim.
    if (from <= edit.start + 0.01) next.start = Math.min(to, edit.end);
    else if (to >= edit.end - 0.01) next.end = Math.max(from, edit.start);
    else next.gone = without(edit.gone, { from, to });
    if (next.end - next.start < least || lengthOfParts(keptParts(next, pauses)) < least) {
      toast.error(t("That would be everything."), { description: t("Leave at least a moment of the recording.") });
      return;
    }
    changeEdit(next);
    setMark(null);
  };
  return {
    /** The same action, or a word about what it waits for. */
    marked: (run: () => void) => () => {
      if (mark) run();
      else toast(t("Mark a part first."), { id: "mark", description: t("Drag across the sound. With the keyboard: go to the playback position, hold Shift and press the arrow keys.") });
    },
    /** True when the marked part touches something that was cut out. */
    canPutBack: mark !== null && restored(edit.gone, mark).length < edit.gone.length,
    keep: () => {
      if (!mark || mark.to - mark.from < least) return;
      changeEdit({ start: mark.from, end: mark.to });
      setMark(null);
    },
    cut: () => {
      if (mark) cutOut(mark);
    },
    putBack: () => {
      if (!mark) return;
      changeEdit({ gone: restored(edit.gone, mark) });
      setMark(null);
    },
    learn: () => {
      if (!mark) return;
      const middle = (mark.from + mark.to) / 2;
      const half = Math.max(lesson, mark.to - mark.from) / 2;
      const quiet = { from: Math.max(0, middle - half), to: Math.min(duration, middle + half) };
      changeSound((now) => ({ ...now, noise: { ...now.noise, on: true, quiet, reduction: now.noise.reduction || 18 } }), "noise.quiet");
      setMark(null);
      toast.success(t("Noise learned from {seconds} s", { seconds: digits(quiet.to - quiet.from, 1) }), { id: "learned", description: t("Listen to what is removed. It should be noise only.") });
    },
    zoomToMark: () => {
      if (!mark) return;
      const air = (mark.to - mark.from) * 0.06;
      setView({ from: mark.from - air, to: mark.to + air });
    },
    markAll: () => setMark({ from: edit.start, to: edit.end }),
    trim: () => {
      if (!opened) return;
      const range = trimmed(opened.levels);
      if (!range) {
        toast(t("There is no sound to keep."), { id: "trim", description: t("The whole recording is as quiet as its noise.") });
        return;
      }
      const start = Math.max(edit.start, range.from);
      const end = Math.min(edit.end, range.to);
      if (end - start < least || (start - edit.start < 0.005 && edit.end - end < 0.005)) toast(t("No silence to trim at either end."), { id: "trim" });
      else changeEdit({ start, end });
    },
    wholeLength: () => changeEdit({ start: 0, end: duration, gone: [], pause: 0 }),
    toMany: async (files: File[] = []) => {
      const kept = await leaveTreatment({ sound, channels: opened?.channels ?? 1 });
      if (kept && (!files.length || (await leaveForBatch(files)))) location.href = "/batch/";
      else toast.error(t("This browser does not let the page pass files on."), { description: t("Open the page “Many files” and choose the recordings there.") });
    },
  };
}
