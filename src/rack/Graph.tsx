"use client";
import { type KeyboardEvent, useMemo, useRef } from "react";
import { histogramSize } from "@/audio/gate";
import type { Sound } from "@/audio/settings";
import { t } from "@/i18n";
import { useLocale } from "@/use-locale";
import { useDrag } from "./frames";
import { type GraphKind, type Handle, handlesOf, heightOf, hill, lineOf, placeOf } from "./graphs";
import { digits, inHertz } from "./numbers";
import "./graph.css";

export type Change = (next: Sound | ((now: Sound) => Sound), label: string) => void;
export type Material = {
  /** Loudness of 96 bands from 40 Hz to 16 kHz, from 0 to 1. */
  spectrum: Float32Array | null;
  /** How often each level occurs, from -90 dBFS in steps of 1 dB. */
  levels: Float32Array | null;
};
type Box = { width: number; height: number };

/** The line of one module, drawn into a box. */
export function pathOf(kind: GraphKind, sound: Sound, gain: number, { width, height }: Box, from = 0): string {
  const line = lineOf(kind, sound, gain);
  const count = Math.max(2, Math.round(width / 3));
  return Array.from({ length: count + 1 }, (_, index) => `${(from + (index / count) * width).toFixed(1)} ${heightOf(line(index / count), height).toFixed(1)}`).join("L");
}

/** What lies under the line: the frequencies or the levels that arrive at the module. */
export function Backdrop({ kind, material, gain, width, height }: Box & { kind: GraphKind; material: Material; gain: number }) {
  const path = useMemo(() => {
    const { spectrum, levels } = material;
    if (kind === "cuts") return spectrum ? hill(spectrum, (index) => placeOf("cuts", 40 * 400 ** ((index + 0.5) / spectrum.length)), width, height) : "";
    if (!levels) return "";
    const shift = kind === "limiter" ? gain : 0;
    return hill(
      levels.map((count, index) => (index < 4 ? 0 : Math.sqrt(count))),
      (index) => {
        const level = index - histogramSize + 0.5 + shift;
        const place = placeOf(kind, level);
        return place <= 0 || place >= 1 ? -1 : place;
      },
      width,
      height,
      0.5,
    );
  }, [kind, material, gain, width, height]);
  return <path className="backdrop" d={path} />;
}

function Dot({ handle, kind, sound, change, box }: { handle: Handle; kind: GraphKind; sound: Sound; change: Change; box: Box }) {
  const start = useRef({ x: 0, y: 0, place: 0, gain: 0 });
  const drag = useDrag((event) => {
    const { x, y, place, gain } = start.current;
    const to = { place: Math.min(1, Math.max(0, place + (event.clientX - x) / box.width)), gain: gain - ((event.clientY - y) / box.height) * 60 };
    change((now) => handle.move(now, to), `${kind}.${handle.id}`);
  });
  const { value, unit, off } = handle.text(sound);
  const text = off ? t("Off") : unit === "Hz" ? inHertz(value) : `${digits(value, unit === "dB" ? 0 : 1)} ${unit}`;
  const onKeyDown = (event: KeyboardEvent) => {
    const by = { ArrowRight: 1, ArrowUp: 1, ArrowLeft: -1, ArrowDown: -1, PageUp: 10, PageDown: -10 }[event.key];
    if (!by) return;
    event.preventDefault();
    event.stopPropagation();
    change((now) => handle.nudge(now, by * (event.shiftKey ? 5 : 1)), `${kind}.${handle.id}`);
  };
  return (
    <button
      type="button"
      role="slider"
      className="dot"
      data-axis={handle.axis}
      aria-label={t(handle.label)}
      aria-orientation={handle.axis === "x" ? "horizontal" : "vertical"}
      aria-valuenow={Number(value.toFixed(1))}
      aria-valuetext={text}
      style={{ left: handle.place * box.width, top: heightOf(handle.gain, box.height) }}
      onPointerDown={(event) => {
        event.preventDefault();
        event.currentTarget.focus({ preventScroll: true });
        start.current = { x: event.clientX, y: event.clientY, place: handle.place, gain: handle.gain };
        drag(event);
      }}
      onKeyDown={onKeyDown}
    >
      <span className="tip" data-user-content="">
        {text}
      </span>
    </button>
  );
}

/** The points of one module that can be dragged, to lay over its line. */
export function Dots({ kind, sound, gain, change, box }: { kind: GraphKind; sound: Sound; gain: number; change: Change; box: Box }) {
  useLocale();
  return handlesOf(kind, sound, gain).map((handle) => <Dot key={handle.id} handle={handle} kind={kind} sound={sound} change={change} box={box} />);
}

/** One module by itself, for the editor. */
export function Graph({ kind, sound, gain, change, material, width, height }: Box & { kind: GraphKind; sound: Sound; gain: number; change: Change; material: Material }) {
  const box = { width, height };
  const zero = heightOf(0, height);
  return (
    <div className="graph glass" data-ltr="" style={{ height }}>
      {width > 0 && (
        <>
          <svg width={width} height={height} aria-hidden="true">
            <Backdrop kind={kind} material={material} gain={gain} width={width} height={height} />
            <line className="zero" x1={0} x2={width} y1={zero} y2={zero} />
            <path className="line" d={`M${pathOf(kind, sound, gain, box)}`} />
          </svg>
          <Dots kind={kind} sound={sound} gain={gain} change={change} box={box} />
        </>
      )}
    </div>
  );
}
