"use client";
// The window of the unit: the sample as a wave, and below it all its
// frequencies. Labels name what is wrong with it, and say how much of that is gone.
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { keptParts, toResult } from "@/audio/edits";
import { rowOf } from "@/audio/picture";
import { sampleSeconds, sampleWords } from "@/audio/voice";
import { t } from "@/i18n";
import { useFrames, useSize } from "@/rack/frames";
import { clock, inDecibels, inHertz } from "@/rack/numbers";
import { drawWave, liftFor, paintSpectrum, palette, ready } from "@/rack/paint";
import { useLocale } from "@/use-locale";
import { useDemo } from "./demo";
import { faults, levelOf, look, waveShare } from "./views";

/** Height of the line with the spoken words. */
const wordsHeight = 26;
/** Below this, in dBFS, a file with 16 bits has nothing left to say it with. */
const silent = -96;
const acrossAt = (moment: number) => `${(moment / sampleSeconds) * 100}%`;
const downAt = (frequency: number) => `${100 * (waveShare + (rowOf(frequency, look) / look.height) * (1 - waveShare))}%`;

/** The names of hum, hiss and click where they are to be seen, with what the knob has taken away so far. */
function Faults() {
  const { now, before, playing } = useDemo();
  const plain = playing.monitor === "original";
  return faults.map((fault) => {
    const left = now && before && !plain ? levelOf(now.picture, fault) : 0;
    const change = now && before && !plain ? left - levelOf(before.picture, fault) : 0;
    const gone = left < silent;
    return (
      <span key={fault.name} className="fault" data-less={change < -9 || undefined} style={{ left: acrossAt(fault.at), top: downAt(fault.line) }}>
        {gone ? t(fault.gone) : t(fault.name)}
        {!gone && change < -0.5 && <b data-user-content="">{inDecibels(change)}</b>}
      </span>
    );
  });
}

export function Scope() {
  useLocale();
  const { first, now, before, playing, player, place, edit, opened, failed } = useDemo();
  const [frame, { width, height }] = useSize<HTMLDivElement>();
  const canvas = useRef<HTMLCanvasElement>(null);
  const needle = useRef<HTMLDivElement>(null);
  const [heard, setHeard] = useState(0);
  const original = playing.monitor === "original";
  const view = original ? before : now;

  // Before the screen is drawn: the recorded picture goes in the same moment.
  useLayoutEffect(() => {
    if (!canvas.current || !width || !height || !view) return;
    const context = ready(canvas.current, width, height);
    if (!context) return;
    const wave = Math.round(height * waveShare);
    const columns = (values: Float32Array) => (column: number) => {
      const at = Math.min(look.width - 1, Math.floor((column / width) * look.width));
      return [values[at * 2], values[at * 2 + 1]] as const;
    };
    const where = { top: wordsHeight, height: wave - wordsHeight - 6, lift: liftFor(before?.peak, view.peak) };
    if (before && !original) drawWave(context, width, columns(before.wave), { ...where, colour: "#4c6078" });
    drawWave(context, width, columns(view.wave), { ...where, colour: original ? "#9fb0c3" : "#ff8a3d" });
    const picture = document.createElement("canvas");
    picture.width = look.width;
    picture.height = look.height;
    picture.getContext("2d")?.putImageData(paintSpectrum(view.picture, look.width, look.height, palette(view.gain)), 0, 0);
    context.imageSmoothingEnabled = true;
    context.imageSmoothingQuality = "high";
    context.drawImage(picture, 0, wave, width, height - wave);
  }, [view, before, original, width, height]);

  const show = useCallback(() => {
    const moment = place();
    if (needle.current) needle.current.style.transform = `translateX(${(moment / sampleSeconds) * width}px)`;
    return moment;
  }, [place, width]);
  useFrames(playing.state === "playing", () => {
    const moment = show();
    if (Math.abs(moment - heard) > 0.2) setHeard(moment);
  });
  // biome-ignore lint/correctness/useExhaustiveDependencies: the needle follows a jump while nothing plays
  useEffect(() => {
    setHeard(show());
  }, [show, playing.position, playing.state]);

  const seek = (moment: number) => player.seek(toResult(keptParts(edit, opened?.pauses ?? []), moment, edit.reverse));
  return (
    <figure className="scope glass" ref={frame} data-ltr="">
      {!view && (
        <div className="recorded" aria-hidden="true">
          <svg viewBox="0 0 360 100" preserveAspectRatio="none" aria-hidden="true">
            <path d={first.wave} />
          </svg>
          <img src="/sample.png" alt="" width={look.width} height={look.height} />
        </div>
      )}
      <canvas ref={canvas} style={{ width, height }} role="img" aria-label={t("The sample recording as a wave, and all its frequencies below")} />
      <Faults />
      {[10_000, 1000, 100].map((frequency) => (
        <span key={frequency} className="pitch" data-user-content="" style={{ top: downAt(frequency) }}>
          {inHertz(frequency)}
        </span>
      ))}
      <span className="words" translate="no" lang="en">
        {sampleWords.map(({ at, text }) => (
          <span key={at} style={{ left: acrossAt(at) }}>
            {text}
          </span>
        ))}
      </span>
      <div className="needle-line" ref={needle} />
      <input type="range" className="over" min={0} max={sampleSeconds} step={0.05} value={Math.min(sampleSeconds, heard)} disabled={!opened} aria-label={t("Playback position")} aria-valuetext={clock(heard, 1)} onChange={(event) => seek(Number(event.currentTarget.value))} />
      {failed && (
        <p className="failed" role="alert">
          {t("The sample could not be played in this browser. The editor may still work.")}
        </p>
      )}
    </figure>
  );
}
