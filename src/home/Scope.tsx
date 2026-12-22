"use client";
// The window of the unit: the sample as a wave, and below it all its
// frequencies. Hum, hiss and the click are named for as long as they are there.
import { useCallback, useEffect, useRef, useState } from "react";
import { keptParts, toResult } from "@/audio/edits";
import { clamp } from "@/audio/pcm";
import { levelOfByte, rowOf } from "@/audio/picture";
import { clickAt, sampleSeconds, sampleWords } from "@/audio/voice";
import { t } from "@/i18n";
import { useFrames, useSize } from "@/rack/frames";
import { clock, inHertz } from "@/rack/numbers";
import { drawWave, paintSpectrum, palette, ready } from "@/rack/paint";
import { useLocale } from "@/use-locale";
import { look, useDemo } from "./demo";
import type { View } from "./views";

/** Things that are wrong with the sample, and where to see them. */
const faults = [
  { name: "Hum", from: 4.7, to: 5.8, low: 90, high: 110, at: 5.25, line: 100 },
  { name: "Hiss", from: 4.7, to: 5.8, low: 4000, high: 8000, at: 5.25, line: 5600 },
  { name: "Click", from: clickAt - 0.01, to: clickAt + 0.01, low: 8000, high: 12_000, at: clickAt, line: 9800 },
] as const;

/** How visible a part of the picture is, from 0 to 1. */
function presence(view: View, { from, to, low, high }: (typeof faults)[number]): number {
  const left = Math.floor((from / sampleSeconds) * look.width);
  const right = Math.max(left + 1, Math.ceil((to / sampleSeconds) * look.width));
  const top = Math.floor(rowOf(high, look));
  const bottom = Math.max(top + 1, Math.ceil(rowOf(low, look)));
  let highest = 0;
  for (let row = top; row < bottom; row += 1) {
    let sum = 0;
    for (let column = left; column < right; column += 1) sum += view.picture[row * look.width + column];
    highest = Math.max(highest, sum / (right - left));
  }
  return clamp((levelOfByte(highest) + view.gain + 71) / 9);
}

const waveHeight = 0.3;

export function Scope() {
  useLocale();
  const { now, before, playing, player, place, edit, opened, failed } = useDemo();
  const [frame, { width, height }] = useSize<HTMLDivElement>();
  const canvas = useRef<HTMLCanvasElement>(null);
  const needle = useRef<HTMLDivElement>(null);
  const [heard, setHeard] = useState(0);
  const original = playing.monitor === "original";
  const view = original ? before : now;
  const wave = Math.round(height * waveHeight);

  useEffect(() => {
    if (!canvas.current || !width || !height) return;
    const context = ready(canvas.current, width, height);
    if (!context || !view) return;
    const columns = (values: Float32Array) => (column: number) => {
      const at = Math.min(look.width - 1, Math.floor((column / width) * look.width));
      return [values[at * 2], values[at * 2 + 1]] as const;
    };
    const place = { top: 6, height: wave - 12 };
    if (before && !original) drawWave(context, width, columns(before.wave), { ...place, colour: "#4c6078" });
    drawWave(context, width, columns(view.wave), { ...place, colour: original ? "#9fb0c3" : "#ff8a3d" });
    const picture = document.createElement("canvas");
    picture.width = look.width;
    picture.height = look.height;
    picture.getContext("2d")?.putImageData(paintSpectrum(view.picture, look.width, look.height, palette(view.gain)), 0, 0);
    context.imageSmoothingEnabled = true;
    context.imageSmoothingQuality = "high";
    context.drawImage(picture, 0, wave, width, height - wave);
  }, [view, before, original, width, height, wave]);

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
      <canvas ref={canvas} style={{ width, height }} role="img" aria-label={t("The sample recording as a wave, and all its frequencies below")} />
      {view &&
        faults.map((fault) => (
          <span key={fault.name} className="fault" style={{ left: `${(fault.at / sampleSeconds) * 100}%`, top: wave + (rowOf(fault.line, look) / look.height) * (height - wave), opacity: presence(view, fault) }}>
            {t(fault.name)}
          </span>
        ))}
      {[10_000, 1000, 100].map((frequency) => (
        <span key={frequency} className="pitch" data-user-content="" style={{ top: wave + (rowOf(frequency, look) / look.height) * (height - wave) }}>
          {inHertz(frequency)}
        </span>
      ))}
      <span className="words" translate="no" lang="en">
        {sampleWords.map(({ at, text }) => (
          <span key={at} style={{ left: `${(at / sampleSeconds) * 100}%` }}>
            {text}
          </span>
        ))}
      </span>
      <div className="needle-line" ref={needle} />
      <input type="range" className="over" min={0} max={sampleSeconds} step={0.05} value={Math.min(sampleSeconds, heard)} disabled={!opened} aria-label={t("Playback position")} aria-valuetext={clock(heard, 1)} onChange={(event) => seek(Number(event.currentTarget.value))} />
      {!view && (
        <p className="waiting" role="status">
          {failed ? t("The sample could not be made in this browser. The editor may still work.") : t("The unit is warming up.")}
        </p>
      )}
    </figure>
  );
}
