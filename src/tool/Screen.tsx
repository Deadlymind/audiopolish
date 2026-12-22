"use client";
// The window: the recording as a wave or as a spectrogram, with everything that
// can be done to its length by hand.
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { fadeShape } from "@/audio/grains";
import { toRecording, toResult } from "@/audio/edits";
import { clamp, type Stretch, toGain } from "@/audio/pcm";
import { type Look, rowOf } from "@/audio/picture";
import { useNewest } from "@/engine/newest";
import { t } from "@/i18n";
import { useFrames, useSize } from "@/rack/frames";
import { clock, inDecibels, inHertz, inSeconds } from "@/rack/numbers";
import { liftFor, paintSpectrum, palette, ready } from "@/rack/paint";
import { useLocale } from "@/use-locale";
import { useBench } from "./bench";
import { type Columns, columnsFrom, columnsOfPairs, drawClicks, drawLevels, drawRuler, drawWave, gainsFor, gapsBetween, levelLines, type Plot, rulerHeight } from "./draw";
import { Handle } from "./Handle";
import { nothingRemoved, removes } from "./Transport";

const lowest = 40;
const highest = 16_000;
/** Shortest part that can be kept, in seconds. */
const least = 0.05;

/** Keeps the browser from scrolling or zooming the page while the wheel moves the wave. */
function useWheel(element: React.RefObject<HTMLElement | null>, turn: (event: WheelEvent) => boolean): void {
  const latest = useRef(turn);
  useEffect(() => {
    latest.current = turn;
  });
  useEffect(() => {
    const { current } = element;
    if (!current) return;
    const onWheel = (event: WheelEvent) => {
      if (latest.current(event)) event.preventDefault();
    };
    current.addEventListener("wheel", onWheel, { passive: false });
    return () => current.removeEventListener("wheel", onWheel);
  }, [element]);
}

export function Screen() {
  useLocale();
  const { engine, take, live, sound, edit, changeEdit, weighed, shape, parts, seconds, player, playing, place, seek, view, setView, zoom, mode, mark, setMark } = useBench();
  const [frame, { width, height }] = useSize<HTMLDivElement>();
  const canvas = useRef<HTMLCanvasElement>(null);
  const line = useRef<HTMLDivElement>(null);
  const opened = take?.opened ?? null;
  const duration = opened?.seconds ?? 1;
  const span = view.to - view.from;
  const scale = span / Math.max(1, width);
  const x = useCallback((moment: number) => ((moment - view.from) / (view.to - view.from)) * width, [view, width]);
  const { monitor } = playing;
  const plain = monitor === "original";
  const slow = duration > 90;

  // Close up, the outline is too coarse: the exact samples come from the engine.
  const count = Math.round(width * (typeof window === "undefined" ? 1 : Math.min(2, window.devicePixelRatio || 1)));
  const close = opened !== null && count > 0 && (span * opened.rate) / count < 72;
  const id = take?.id ?? 0;
  const exactly = useMemo(() => (close && mode === "wave" && id ? { id, sound, view, count } : null), [close, mode, id, sound, view, count]);
  const exact = useNewest(exactly, async (order) => {
    const look = { from: order.view.from, to: order.view.to, width: order.count };
    const [after, before] = await Promise.all([engine.ask("wave", { sound: order.sound, ...look }, { urgent: 4 }), engine.ask("wave", { sound: null, ...look }, { urgent: 4 })]);
    return after && before ? { after, before } : null;
  });
  const fits = (order: { id: number; view: Stretch; count: number } | undefined) => order?.id === id && order.view === view && order.count === count;

  const painting = useMemo(() => {
    if (mode !== "spectrum" || !id || !width || !height) return null;
    const look: Look = { from: view.from, to: view.to, width: Math.min(1400, Math.round(width)), height: Math.min(360, Math.round(height - rulerHeight)), low: lowest, high: highest };
    return { id, sound: plain ? null : sound, removed: monitor === "removed", look };
  }, [mode, id, width, height, view, sound, plain, monitor]);
  const painted = useNewest(painting, (order) => engine.ask("picture", { sound: order.sound, removed: order.removed, look: order.look }, slow ? { urgent: 3, lane: "picture" } : { urgent: 3 }), slow);
  const picture = useMemo(() => {
    if (!painted || painted.input.id !== id || mode !== "spectrum") return null;
    const { look, sound: treated } = painted.input;
    const image = document.createElement("canvas");
    image.width = look.width;
    image.height = look.height;
    image.getContext("2d")?.putImageData(paintSpectrum(painted.output, look.width, look.height, palette(treated ? (weighed?.after.gain ?? 0) : 0)), 0, 0);
    return { image, look };
  }, [painted, id, mode, weighed]);

  // The louder of the two fills the window. Lines and numbers at the edge say how loud that is.
  const lift = liftFor(opened?.facts.peak, weighed?.after.peak);
  const ceiling = sound.limiter.on ? sound.limiter.ceiling : null;
  const lines = useMemo(() => (height > 0 && mode === "wave" ? levelLines(height, lift, ceiling) : []), [height, mode, lift, ceiling]);

  // One drawing for everything that is not moved by hand.
  // biome-ignore lint/correctness/useExhaustiveDependencies: `fits` only compares what is listed
  useEffect(() => {
    if (!canvas.current || !width || !height) return;
    const context = ready(canvas.current, width, height);
    if (!context) return;
    const plot: Plot = { width, height, view };
    const draw = () => drawRuler(context, plot, getComputedStyle(context.canvas).fontFamily);
    if (!opened) return draw();
    if (mode === "spectrum") {
      if (picture) {
        const { image, look } = picture;
        context.imageSmoothingEnabled = true;
        context.imageSmoothingQuality = "high";
        context.drawImage(image, x(look.from), rulerHeight, x(look.to) - x(look.from), height - rulerHeight);
        context.clearRect(0, 0, width, rulerHeight);
      }
      draw();
    } else {
      drawLevels(context, plot, lines);
      draw();
      const sharp = exact && fits(exact.input) ? exact.output : null;
      const before: Columns = sharp ? columnsOfPairs(sharp.before) : columnsFrom(opened, opened.rate, plot, count);
      if (plain) drawWave(context, plot, count, before, "#9fb0c3", lift);
      else {
        drawWave(context, plot, count, before, "#4c6078", lift);
        if (shape && weighed) {
          const after: Columns = sharp ? columnsOfPairs(sharp.after) : columnsFrom(shape, opened.rate, plot, count);
          drawWave(context, plot, count, after, "#ff8a3d", lift, gainsFor(plot, count, parts, seconds, edit, weighed.after.gain), sound.limiter.on ? toGain(sound.limiter.ceiling) : 1);
        }
      }
    }
    if (weighed && !plain) drawClicks(context, plot, weighed.clicks);
  }, [width, height, count, view, x, opened, mode, picture, exact, plain, shape, weighed, parts, seconds, edit, sound.limiter, lift, lines]);

  // The needle runs without React. While something plays, the view turns the page.
  const [heard, setHeard] = useState(0);
  const inside = useRef(true);
  const show = useCallback(() => {
    const moment = place();
    if (line.current) line.current.style.transform = `translateX(${x(moment)}px)`;
    return moment;
  }, [place, x]);
  useFrames(playing.state === "playing", () => {
    const moment = show();
    if (Math.abs(moment - heard) > 0.25) setHeard(moment);
    const seen = moment >= view.from && moment <= view.to;
    if (!seen && inside.current && span < duration) setView(edit.reverse ? { from: moment - span, to: moment } : { from: moment, to: moment + span });
    inside.current = seen;
  });
  // biome-ignore lint/correctness/useExhaustiveDependencies: a jump moves the needle while nothing plays
  useEffect(() => {
    setHeard(show());
  }, [show, playing.position, playing.state]);

  // Pointers: one marks a part or sets the needle, two zoom and move.
  const pointers = useRef(new Map<number, number>());
  const gesture = useRef<{ from: number; x: number; moved: boolean; keep: number | null } | null>(null);
  const pinch = useRef<{ middle: number; apart: number; span: number } | null>(null);
  const momentAt = (clientX: number) => {
    const box = frame.current?.getBoundingClientRect();
    return clamp(view.from + (clientX - (box?.left ?? 0)) * scale, 0, duration);
  };
  const both = () => {
    const [a, b] = [...pointers.current.values()];
    return { middle: (a + b) / 2, apart: Math.max(12, Math.abs(a - b)) };
  };
  const down = (event: React.PointerEvent<HTMLDivElement>) => {
    if (!opened || (event.pointerType === "mouse" && event.button !== 0)) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    pointers.current.set(event.pointerId, event.clientX);
    if (pointers.current.size === 2) {
      const { middle, apart } = both();
      pinch.current = { middle: momentAt(middle), apart, span };
      gesture.current = null;
      return;
    }
    const from = momentAt(event.clientX);
    // With Shift the mark grows from its other end.
    const keep = event.shiftKey ? (mark ? (Math.abs(from - mark.from) > Math.abs(from - mark.to) ? mark.from : mark.to) : place()) : null;
    gesture.current = { from: keep ?? from, x: event.clientX, moved: false, keep };
  };
  const moveTo = (event: React.PointerEvent<HTMLDivElement>) => {
    if (!pointers.current.has(event.pointerId)) return;
    pointers.current.set(event.pointerId, event.clientX);
    if (pinch.current && pointers.current.size === 2) {
      const { middle, apart } = both();
      const next = clamp((pinch.current.span * pinch.current.apart) / apart, 0.02, duration);
      const box = frame.current?.getBoundingClientRect();
      const part = (middle - (box?.left ?? 0)) / Math.max(1, width);
      setView({ from: pinch.current.middle - part * next, to: pinch.current.middle + (1 - part) * next });
      return;
    }
    const { current } = gesture;
    if (!current || (!current.moved && Math.abs(event.clientX - current.x) < 5)) return;
    current.moved = true;
    const to = momentAt(event.clientX);
    setMark({ from: Math.min(current.from, to), to: Math.max(current.from, to) });
  };
  const up = (event: React.PointerEvent<HTMLDivElement>) => {
    pointers.current.delete(event.pointerId);
    if (pointers.current.size < 2) pinch.current = null;
    const { current } = gesture;
    gesture.current = null;
    if (!current || event.type === "pointercancel") return;
    if (current.moved) return;
    const moment = momentAt(event.clientX);
    if (current.keep !== null) {
      setMark({ from: Math.min(current.keep, moment), to: Math.max(current.keep, moment) });
      return;
    }
    // A click on a hole marks it, so that it can be put back.
    setMark(edit.gone.find((gap) => moment >= gap.from && moment <= gap.to) ?? null);
    seek(clamp(moment, edit.start, edit.end));
  };
  useWheel(frame, (event) => {
    if (!live) return false;
    if (event.ctrlKey || event.metaKey) {
      zoom(Math.exp(-event.deltaY * 0.01), momentAt(event.clientX));
      return true;
    }
    const across = event.shiftKey ? event.deltaY || event.deltaX : event.deltaX;
    if (Math.abs(across) <= Math.abs(event.shiftKey ? 0 : event.deltaY) || span >= duration) return false;
    setView({ from: view.from + across * scale, to: view.to + across * scale });
    return true;
  });

  const gaps = useMemo(() => gapsBetween(parts, edit.start, edit.end), [parts, edit.start, edit.end]);
  const { start, end, fadeIn, fadeOut, reverse } = edit;
  const fadeInAt = toRecording(parts, fadeIn, reverse);
  const fadeOutAt = toRecording(parts, seconds - fadeOut, reverse);
  const quiet = sound.noise.on ? (sound.noise.quiet ?? opened?.facts.quiet ?? null) : null;
  const stretch = (from: number, to: number) => ({ left: Math.max(-4, x(from)), width: Math.max(0, Math.min(width + 4, x(to)) - Math.max(-4, x(from))) });
  const seen = (moment: number) => moment >= view.from - span * 0.001 && moment <= view.to + span * 0.001;
  const curve = (from: number, to: number) => {
    const [a, b] = [x(from), x(to)];
    const points = Array.from({ length: 25 }, (_, index) => `${(a + ((b - a) * index) / 24).toFixed(1)} ${(height - 2 - fadeShape(index / 24) * (height - rulerHeight - 4)).toFixed(1)}`);
    return `M${points.join("L")}`;
  };
  // Fades are lengths of the result, handles stand in the recording.
  const lengthTo = (moment: number, side: "in" | "out") => {
    const at = toResult(parts, moment, reverse);
    return clamp(side === "in" ? at : seconds - at, 0, Math.min(10, seconds));
  };
  return (
    <div className="screen" ref={frame} data-ltr="" data-mode={mode} inert={!live} onPointerDown={down} onPointerMove={moveTo} onPointerUp={up} onPointerCancel={up}>
      <canvas ref={canvas} style={{ width, height }} role="img" aria-label={mode === "wave" ? t("The recording and the result as waves") : t("The frequencies of the result over time")} />
      {mode === "spectrum" &&
        height > 0 &&
        [10_000, 3000, 1000, 300, 100].map((frequency) => (
          <span key={frequency} className="pitch" data-user-content="" style={{ top: rulerHeight + rowOf(frequency, { low: lowest, high: highest, height: height - rulerHeight }) }}>
            {inHertz(frequency)}
          </span>
        ))}
      {lines.filter(({ named }) => named).map((line) => (
        <span key={line.ceiling ? "ceiling" : line.level} className={line.ceiling ? "pitch ceiling" : "pitch"} data-user-content="" style={{ top: line.y }}>
          {line.ceiling ? t("Ceiling") : inDecibels(line.level)}
        </span>
      ))}
      {mode === "spectrum" && monitor === "removed" && !removes(sound) && <p className="empty">{nothingRemoved()}</p>}
      {opened && width > 0 && (
        <>
          <div className="veil" style={stretch(0, start)} />
          <div className="veil" style={stretch(end, duration)} />
          {gaps.map((gap) => (
            <div key={gap.from} className="veil gone" style={stretch(gap.from, gap.to)} />
          ))}
          {quiet && !plain && (
            <div className="quiet" style={stretch(quiet.from, quiet.to)}>
              <span>{t("Noise learned here")}</span>
            </div>
          )}
          <svg className="fades" width={width} height={height} aria-hidden="true">
            {fadeIn > 0 && <path d={curve(reverse ? end : start, fadeInAt)} />}
            {fadeOut > 0 && <path d={curve(reverse ? start : end, fadeOutAt)} />}
          </svg>
          {mark && (
            <>
              <div className="mark" style={stretch(mark.from, mark.to)} />
              {seen(mark.from) && <Handle kind="mark-start" label={t("Start of the marked part")} at={mark.from} min={0} max={mark.to} left={x(mark.from)} scale={scale} move={(from) => setMark({ ...mark, from })} />}
              {seen(mark.to) && <Handle kind="mark-end" label={t("End of the marked part")} at={mark.to} min={mark.from} max={duration} left={x(mark.to)} scale={scale} move={(to) => setMark({ ...mark, to })} />}
            </>
          )}
          {seen(start) && <Handle kind="start" label={t("Start")} at={start} min={0} max={end - least} left={x(start)} scale={scale} move={(to) => changeEdit({ start: to }, "start")} />}
          {seen(end) && <Handle kind="end" label={t("End")} at={end} min={start + least} max={duration} left={x(end)} scale={scale} move={(to) => changeEdit({ end: to }, "end")} />}
          {seen(fadeInAt) && <Handle kind="fade-in" label={t("Fade in")} text={inSeconds(fadeIn, 2)} at={fadeInAt} min={start} max={end} left={x(fadeInAt)} scale={scale} move={(to) => changeEdit({ fadeIn: lengthTo(to, "in") }, "fade-in")} />}
          {seen(fadeOutAt) && <Handle kind="fade-out" label={t("Fade out")} text={inSeconds(fadeOut, 2)} at={fadeOutAt} min={start} max={end} left={x(fadeOutAt)} scale={scale} move={(to) => changeEdit({ fadeOut: lengthTo(to, "out") }, "fade-out")} />}
          <div className="playhead" ref={line} />
          <input
            type="range"
            className="over"
            min={0}
            max={duration}
            step={0.01}
            value={Math.min(duration, heard)}
            aria-label={t("Playback position")}
            aria-valuetext={clock(heard)}
            onChange={(event) => player.seek(toResult(parts, Number(event.currentTarget.value), reverse))}
            onKeyDown={(event) => {
              const by = { ArrowRight: 1, ArrowUp: 1, ArrowLeft: -1, ArrowDown: -1, PageUp: 10, PageDown: -10 }[event.key];
              const now = place();
              const to = by ? clamp(now + by * Math.max(0.01, span / 100), 0, duration) : event.key === "Home" ? start : event.key === "End" ? end : null;
              if (to === null) return;
              event.preventDefault();
              event.stopPropagation();
              // Shift marks, the way it does in a text.
              if (event.shiftKey) {
                const anchor = mark ? (Math.abs(now - mark.from) < Math.abs(now - mark.to) ? mark.to : mark.from) : now;
                setMark({ from: Math.min(anchor, to), to: Math.max(anchor, to) });
              }
              player.seek(toResult(parts, to, reverse));
            }}
          />
        </>
      )}
    </div>
  );
}
