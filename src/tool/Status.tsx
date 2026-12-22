"use client";
// The lower edge of the window: what to do with the marked part, the two ways
// of looking at the sound, and the zoom.
import { AudioWaveform, Ear, FoldHorizontal, ScanSearch, Scissors, SquareDashedMousePointer, Undo, X, ZoomIn, ZoomOut } from "lucide-react";
import { t } from "@/i18n";
import { Choice, NumberField } from "@/rack/Controls";
import { clock } from "@/rack/numbers";
import { useLocale } from "@/use-locale";
import { useActions } from "./actions";
import { useBench } from "./bench";

export function Status() {
  useLocale();
  const { take, mark, setMark, view, setView, zoom, mode, setMode } = useBench();
  const { keep, cut, putBack, canPutBack, learn, zoomToMark, trim } = useActions();
  const duration = take?.opened.seconds ?? 1;
  const whole = view.to - view.from >= duration - 0.001;
  return (
    <div className="status">
      {mark ? (
        <fieldset className="marked" aria-label={t("Marked part")}>
          <div className="ends">
            <NumberField label={t("Start of the marked part")} value={mark.from} set={(from) => setMark({ from: Math.min(from, mark.to), to: mark.to })} min={0} max={duration} step={0.01} write={(value) => clock(value)} />
            <NumberField label={t("End of the marked part")} value={mark.to} set={(to) => setMark({ from: mark.from, to: Math.max(to, mark.from) })} min={0} max={duration} step={0.01} write={(value) => clock(value)} />
          </div>
          <div className="deeds">
            {canPutBack ? (
              <button type="button" className="plain" onClick={putBack}>
                <Undo size={18} aria-hidden="true" />
                {t("Put it back")}
              </button>
            ) : (
              <button type="button" className="plain" onClick={cut}>
                <Scissors size={18} aria-hidden="true" />
                {t("Cut it out")}
              </button>
            )}
            <button type="button" className="plain" onClick={keep}>
              <SquareDashedMousePointer size={18} aria-hidden="true" />
              {t("Keep only this")}
            </button>
            <button type="button" className="plain" onClick={learn}>
              <Ear size={18} aria-hidden="true" />
              {t("Learn the noise here")}
            </button>
          </div>
          <div className="about">
            <button type="button" className="plain square" aria-label={t("Zoom to the marked part")} title={t("Zoom to the marked part")} onClick={zoomToMark}>
              <ScanSearch size={20} aria-hidden="true" />
            </button>
            <button type="button" className="plain square" aria-label={t("Remove the mark")} title={t("Remove the mark")} onClick={() => setMark(null)}>
              <X size={20} aria-hidden="true" />
            </button>
          </div>
        </fieldset>
      ) : (
        <div className="advice">
          <button type="button" className="plain" onClick={trim} disabled={!take}>
            <FoldHorizontal size={18} aria-hidden="true" />
            {t("Trim silence")}
          </button>
          <p>{t("Drag across the sound to mark a part. Drag the orange handles to trim it.")}</p>
        </div>
      )}
      <div className="looks">
        <Choice
          label={t("View")}
          value={mode}
          set={setMode}
          options={[
            { value: "wave", name: t("Waveform") },
            { value: "spectrum", name: t("Spectrogram") },
          ]}
        />
        <button type="button" className="plain square" aria-label={t("Zoom out")} title={t("Zoom out")} disabled={whole} onClick={() => zoom(0.5)}>
          <ZoomOut size={20} aria-hidden="true" />
        </button>
        <button type="button" className="plain square" aria-label={t("Zoom in")} title={t("Zoom in")} onClick={() => zoom(2)}>
          <ZoomIn size={20} aria-hidden="true" />
        </button>
        <button type="button" className="plain square" aria-label={t("Show the whole recording")} title={t("Show the whole recording")} disabled={whole} onClick={() => setView({ from: 0, to: duration })}>
          <AudioWaveform size={20} aria-hidden="true" />
        </button>
      </div>
    </div>
  );
}
