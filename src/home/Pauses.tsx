"use client";
import { useMemo, useState } from "react";
import { keptParts, lengthOfParts, shortened } from "@/audio/edits";
import { limits } from "@/audio/settings";
import { sampleSeconds } from "@/audio/voice";
import { t } from "@/i18n";
import { Control } from "@/rack/Controls";
import { useSize } from "@/rack/frames";
import { digits } from "@/rack/numbers";
import { liftFor } from "@/rack/paint";
import { useLocale } from "@/use-locale";
import { useDemo } from "./demo";
import { PlaySample } from "./PlaySample";
import { look } from "./views";

const strip = 74;
const between = 70;
const height = strip * 2 + between;
const [shortest, longest, step] = limits.pause;

/** The recording above, the result below, and bands that show where every part of it went. */
export function Pauses() {
  useLocale();
  const { edit, setEdit, opened, now } = useDemo();
  const [frame, { width }] = useSize<HTMLDivElement>();
  // Shown from the start, but not applied to the sample before someone asks for it here.
  const [pause, setPause] = useState(0.5);
  const apply = (next: number) => {
    setPause(next);
    setEdit({ pause: next });
  };
  const pauses = opened?.pauses;
  const parts = useMemo(() => keptParts({ ...edit, pause }, pauses ?? []), [edit, pause, pauses]);
  const cut = shortened(pauses ?? [], pause).length;
  const seconds = lengthOfParts(parts);
  const scale = width / sampleSeconds;
  const wave = now?.wave;
  const tall = strip * 0.92 * liftFor(now?.peak);
  const bars = (from: number, to: number, shift: number, top: number) => {
    if (!wave) return "";
    const first = Math.ceil((from / sampleSeconds) * look.width);
    const last = Math.floor((to / sampleSeconds) * look.width);
    let path = "";
    for (let column = first; column < last; column += 2) {
      const x = (column / look.width) * width + shift;
      const reach = Math.max(1, Math.min(strip * 0.92, Math.max(wave[column * 2 + 1], -wave[column * 2]) * tall));
      path += `M${x.toFixed(1)} ${(top + (strip - reach) / 2).toFixed(1)}v${reach.toFixed(1)}`;
    }
    return path;
  };
  let at = 0;
  const bands = parts.map((part) => {
    const shift = (at - part.from) * scale;
    at += part.to - part.from;
    return { ...part, shift };
  });
  return (
    <section className="pauses inside" aria-labelledby="pauses-title">
      <header>
        <h2 id="pauses-title">Shorter pauses, the same words</h2>
        <p>A pause longer than you allow loses its middle. The words and the air around them stay.</p>
        <Control label={t("Longest pause")} value={pause || longest} set={(next) => apply(next >= longest ? 0 : next)} min={shortest} max={longest} step={step} decimals={2} unit="s" none={{ value: longest, word: t("Any") }} />
        <div className="outcome">
          <PlaySample name={t("Play")} before={() => setEdit({ pause })} />
          <p role="status" data-user-content="">
            {pauses && (cut ? t("{before} s become {after} s.", { before: digits(sampleSeconds, 1), after: digits(seconds, 1) }) : t("All pauses stay as they are."))}
          </p>
        </div>
      </header>
      <div className="strips glass" ref={frame} data-ltr="">
        <svg width={width} height={height} aria-hidden="true">
          {bands.map((band) => {
            const x1 = band.from * scale;
            const x2 = band.to * scale;
            const middle = strip + between / 2;
            return <path key={band.from} className="ribbon" d={`M${x1} 0V${strip}C${x1} ${middle} ${x1 + band.shift} ${middle} ${x1 + band.shift} ${strip + between}V${height}H${x2 + band.shift}V${strip + between}C${x2 + band.shift} ${middle} ${x2} ${middle} ${x2} ${strip}V0Z`} />;
          })}
          <path className="bars rest" d={bars(0, sampleSeconds, 0, 0)} />
          {bands.map((band) => (
            <path key={band.from} className="bars" d={bars(band.from, band.to, band.shift, strip + between)} />
          ))}
        </svg>
      </div>
    </section>
  );
}
