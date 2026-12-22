"use client";
import { ArrowLeftRight, FoldHorizontal } from "lucide-react";
import { shortened } from "@/audio/edits";
import { limits } from "@/audio/settings";
import { plural, t } from "@/i18n";
import { NumberField } from "@/rack/Controls";
import { clock } from "@/rack/numbers";
import { useLocale } from "@/use-locale";
import { useActions } from "./actions";
import { useBench } from "./bench";

const Cell = ({ label, children }: { label: string; children: React.ReactNode }) => (
  <div className="cell">
    <span aria-hidden="true">{label}</span>
    {children}
  </div>
);

/** Everything about the length, in numbers. */
export function Lengths() {
  useLocale();
  const { take, edit, changeEdit, seconds } = useBench();
  const { trim, wholeLength } = useActions();
  const duration = take?.opened.seconds ?? 1;
  const time = (value: number) => clock(value, 3);
  const cuts = shortened(take?.opened.pauses ?? [], edit.pause).filter(({ from, to }) => from >= edit.start && to <= edit.end).length;
  const fade = Math.min(limits.fade[1], seconds);
  const changed = edit.start > 0 || edit.end < duration || edit.gone.length > 0 || edit.pause > 0;
  return (
    <>
      <Cell label={t("Start")}>
        <NumberField label={t("Start")} value={edit.start} set={(start) => changeEdit({ start: Math.min(start, edit.end - 0.05) }, "start")} min={0} max={duration} step={0.01} write={time} />
      </Cell>
      <Cell label={t("End")}>
        <NumberField label={t("End")} value={edit.end} set={(end) => changeEdit({ end: Math.max(end, edit.start + 0.05) }, "end")} min={0} max={duration} step={0.01} write={time} />
      </Cell>
      <Cell label={t("Fade in")}>
        <NumberField label={t("Fade in")} value={Math.min(edit.fadeIn, fade)} set={(fadeIn) => changeEdit({ fadeIn }, "fade-in")} min={0} max={fade} step={0.01} decimals={2} unit="s" />
      </Cell>
      <Cell label={t("Fade out")}>
        <NumberField label={t("Fade out")} value={Math.min(edit.fadeOut, fade)} set={(fadeOut) => changeEdit({ fadeOut }, "fade-out")} min={0} max={fade} step={0.01} decimals={2} unit="s" />
      </Cell>
      <Cell label={t("Longest pause")}>
        <NumberField
          label={t("Longest pause")}
          value={edit.pause}
          set={(pause) => changeEdit((now) => ({ pause: pause >= limits.pause[0] ? pause : now.pause || pause <= 0 ? 0 : limits.pause[0] }), "pause")}
          min={0}
          max={limits.pause[1]}
          step={0.05}
          decimals={2}
          unit="s"
          none={{ value: 0, word: t("Any") }}
        />
      </Cell>
      <div className="cell sum" role="status">
        <span>{t("Length")}</span>
        <strong className="number" data-user-content="" data-ltr="">
          {clock(seconds, 3)}
        </strong>
        {cuts > 0 && <small>{plural(cuts, "{count} pause shortened", "{count} pauses shortened")}</small>}
      </div>
      <div className="length-keys">
        <button type="button" className="key narrow" onClick={trim} disabled={!take}>
          <FoldHorizontal size={18} aria-hidden="true" />
          {t("Trim silence")}
        </button>
        <button type="button" className="key" aria-pressed={edit.reverse} onClick={() => changeEdit({ reverse: !edit.reverse })} disabled={!take}>
          <ArrowLeftRight size={18} aria-hidden="true" />
          {t("Reverse")}
        </button>
        {changed && (
          <button type="button" className="plain" onClick={wholeLength}>
            {t("Whole length again")}
          </button>
        )}
      </div>
    </>
  );
}
