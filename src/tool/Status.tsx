"use client";
// The lower edge of the window: what can be done with a marked part.
import { Ear, FoldHorizontal, ScanSearch, Scissors, SquareDashedMousePointer, Undo, X } from "lucide-react";
import { useId } from "react";
import { t } from "@/i18n";
import { toast } from "@/kit";
import { NumberField } from "@/rack/Controls";
import { clock } from "@/rack/numbers";
import { useLocale } from "@/use-locale";
import { useActions } from "./actions";
import { useBench } from "./bench";

export function Status() {
  useLocale();
  const { take, mark, setMark } = useBench();
  const { keep, cut, putBack, canPutBack, learn, zoomToMark, trim } = useActions();
  const advice = useId();
  const duration = take?.opened.seconds ?? 1;
  // These keys are always in sight. Without a marked part they say what they are waiting for.
  const deed = (run: () => void) => ({
    className: "plain",
    "aria-disabled": mark ? undefined : true,
    "aria-describedby": mark ? undefined : advice,
    onClick: () => {
      if (mark) run();
      else toast(t("Mark a part first."), { id: "mark", description: t("Drag across the sound. With the keyboard: go to the playback position, hold Shift and press the arrow keys.") });
    },
  });
  return (
    <div className="status" data-marked={mark ? "" : undefined}>
      <div className="deeds">
        <button type="button" className="plain trim" onClick={trim} disabled={!take}>
          <FoldHorizontal size={18} aria-hidden="true" />
          {t("Trim silence")}
        </button>
        {canPutBack ? (
          <button type="button" {...deed(putBack)}>
            <Undo size={18} aria-hidden="true" />
            {t("Put it back")}
          </button>
        ) : (
          <button type="button" {...deed(cut)}>
            <Scissors size={18} aria-hidden="true" />
            {t("Cut it out")}
          </button>
        )}
        <button type="button" {...deed(keep)}>
          <SquareDashedMousePointer size={18} aria-hidden="true" />
          {t("Keep only this")}
        </button>
        <button type="button" {...deed(learn)}>
          <Ear size={18} aria-hidden="true" />
          {t("Learn the noise here")}
        </button>
      </div>
      {mark ? (
        <fieldset className="marked" aria-label={t("Marked part")}>
          <NumberField label={t("Start of the marked part")} value={mark.from} set={(from) => setMark({ from: Math.min(from, mark.to), to: mark.to })} min={0} max={duration} step={0.01} write={(value) => clock(value)} />
          <NumberField label={t("End of the marked part")} value={mark.to} set={(to) => setMark({ from: mark.from, to: Math.max(to, mark.from) })} min={0} max={duration} step={0.01} write={(value) => clock(value)} />
          <button type="button" className="plain square" aria-label={t("Zoom to the marked part")} title={t("Zoom to the marked part")} onClick={zoomToMark}>
            <ScanSearch size={20} aria-hidden="true" />
          </button>
          <button type="button" className="plain square" aria-label={t("Remove the mark")} title={t("Remove the mark")} onClick={() => setMark(null)}>
            <X size={20} aria-hidden="true" />
          </button>
        </fieldset>
      ) : (
        <p className="advice" id={advice}>
          {t("Drag across the sound to mark a part. Drag the orange handles to trim it.")}
        </p>
      )}
    </div>
  );
}
