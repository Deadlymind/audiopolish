"use client";
// The lower edge of the window: what can be done with a marked part, and the first step with a new recording.
import { Ear, FoldHorizontal, ScanSearch, Scissors, SquareDashedMousePointer, Undo, X } from "lucide-react";
import { useId } from "react";
import { t } from "@/i18n";
import { NumberField } from "@/rack/Controls";
import { clock } from "@/rack/numbers";
import { useLocale } from "@/use-locale";
import { useActions } from "./actions";
import { useBench } from "./bench";
import { usePolish } from "./polish";

/** The knob in small: what the key turns. */
const LittleKnob = () => (
  <svg width={22} height={22} viewBox="0 0 22 22" aria-hidden="true">
    <circle cx="11" cy="11" r="10.5" fill="#18202b" />
    <circle cx="11" cy="11" r="7.5" fill="#e25a14" />
    <path d="M12.2 9.8 16 6" stroke="#fff" strokeWidth="2.2" strokeLinecap="round" />
  </svg>
);

export function Status() {
  useLocale();
  const { take, live, sound, mark, setMark } = useBench();
  const { marked, keep, cut, putBack, canPutBack, learn, zoomToMark, trim } = useActions();
  const { polishIt } = usePolish();
  const advice = useId();
  const duration = take?.opened.seconds ?? 1;
  // A recording of one's own that nobody has turned the knob for yet.
  const fresh = live && !take?.source.sample && sound.amount === 0 && !sound.byHand;
  // These keys are always in sight. Without a marked part they say what they are waiting for.
  const deed = (run: () => void) => ({
    className: "plain",
    "aria-disabled": mark ? undefined : true,
    "aria-describedby": mark ? undefined : advice,
    onClick: marked(run),
  });
  return (
    <div className="status" data-marked={mark ? "" : undefined}>
      <div className="deeds">
        <button type="button" className="plain trim" onClick={trim} disabled={!live}>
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
        <div className="advice">
          <p id={advice} className={fresh ? "unseen" : undefined}>
            {t("Drag across the sound to mark a part. Drag the orange handles to trim it.")}
          </p>
          {fresh && (
            <button
              type="button"
              className="key first-step"
              onClick={() => {
                polishIt();
                // This key goes, and the knob is what comes next.
                document.querySelector<HTMLElement>(".front .knob input")?.focus({ preventScroll: true });
              }}
            >
              <LittleKnob />
              {t("Polish it")}
            </button>
          )}
        </div>
      )}
    </div>
  );
}
