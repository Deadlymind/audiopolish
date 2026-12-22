"use client";
// The whole recording in small, while the window shows only a part of it.
import { UnfoldHorizontal } from "lucide-react";
import { useEffect, useRef } from "react";
import { clamp, toGain } from "@/audio/pcm";
import { t } from "@/i18n";
import { useDrag, useSize } from "@/rack/frames";
import { clock } from "@/rack/numbers";
import { liftFor, ready } from "@/rack/paint";
import { useLocale } from "@/use-locale";
import { useBench } from "./bench";
import { columnsFrom } from "./draw";

export function Strip() {
  useLocale();
  const { take, shape, weighed, parts, view, setView } = useBench();
  const [frame, { width, height }] = useSize<HTMLDivElement>();
  const canvas = useRef<HTMLCanvasElement>(null);
  const opened = take?.opened ?? null;
  const duration = opened?.seconds ?? 1;
  const span = view.to - view.from;
  useEffect(() => {
    if (!canvas.current || !width || !height || !opened) return;
    const context = ready(canvas.current, width, height);
    if (!context) return;
    const columns = columnsFrom(shape ?? opened, opened.rate, { width, height, view: { from: 0, to: duration } }, width);
    const factor = (shape && weighed ? toGain(weighed.after.gain) : 1) * liftFor(opened.facts.peak, weighed?.after.peak);
    for (let column = 0; column < width; column += 1) {
      const moment = ((column + 0.5) / width) * duration;
      const [low, high] = columns(column);
      const reach = Math.max(1, Math.min(1, Math.max(high, -low) * factor) * (height - 6));
      context.fillStyle = parts.some(({ from, to }) => moment >= from && moment < to) ? "#c96f36" : "#3a4a5b";
      context.fillRect(column, (height - reach) / 2, 1, reach);
    }
  }, [opened, shape, weighed, parts, duration, width, height]);
  const start = useRef({ x: 0, from: 0 });
  const drag = useDrag((event) => {
    const from = start.current.from + ((event.clientX - start.current.x) / Math.max(1, width)) * duration;
    setView({ from, to: from + span });
  });
  const go = (from: number) => {
    const to = clamp(from, 0, duration - span);
    setView({ from: to, to: to + span });
  };
  return (
    <div className="overview">
      <div
        className="strip"
        ref={frame}
        data-ltr=""
        onPointerDown={(event) => {
          const box = event.currentTarget.getBoundingClientRect();
          const moment = ((event.clientX - box.left) / box.width) * duration;
          const inside = moment >= view.from && moment <= view.to;
          const from = inside ? view.from : clamp(moment - span / 2, 0, duration - span);
          if (!inside) go(from);
          start.current = { x: event.clientX, from };
          drag(event);
        }}
      >
        <canvas ref={canvas} style={{ width, height }} />
        <button
          type="button"
          role="slider"
          className="pane-frame"
          aria-label={t("Visible part")}
          aria-valuemin={0}
          aria-valuemax={Number((duration - span).toFixed(2))}
          aria-valuenow={Number(view.from.toFixed(2))}
          aria-valuetext={t("{from} to {to}", { from: clock(view.from), to: clock(view.to) })}
          style={{ left: `${(view.from / duration) * 100}%`, width: `${(span / duration) * 100}%` }}
          onKeyDown={(event) => {
            const by = { ArrowRight: 0.1, ArrowLeft: -0.1, PageUp: 1, PageDown: -1 }[event.key];
            if (by) go(view.from + by * span);
            else if (event.key === "Home") go(0);
            else if (event.key === "End") go(duration - span);
            else return;
            event.preventDefault();
            event.stopPropagation();
          }}
        />
      </div>
      <button type="button" className="plain square" aria-label={t("Show the whole recording")} title={t("Show the whole recording")} onClick={() => setView({ from: 0, to: duration })}>
        <UnfoldHorizontal size={20} aria-hidden="true" />
      </button>
    </div>
  );
}
