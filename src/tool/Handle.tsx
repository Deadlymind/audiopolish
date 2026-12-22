"use client";
import type { ReactNode } from "react";
import { useRef } from "react";
import { clamp } from "@/audio/pcm";
import { useDrag } from "@/rack/frames";
import { clock } from "@/rack/numbers";
import { useBench } from "./bench";

type Props = {
  kind: "start" | "end" | "fade-in" | "fade-out" | "mark-start" | "mark-end";
  label: string;
  /** Where it stands, in seconds of the recording. */
  at: number;
  min: number;
  max: number;
  /** Shown while it is moved, when it is not the moment itself. */
  text?: string;
  move: (moment: number) => void;
  /** Seconds per pixel. */
  scale: number;
  left: number;
  children?: ReactNode;
};

/** Something in the window that is dragged along the time, or moved with the arrow keys. */
export function Handle({ kind, label, at, min, max, text, move, scale, left, children }: Props) {
  const { player } = useBench();
  const start = useRef({ x: 0, at: 0, scale: 0 });
  const drag = useDrag((event) => {
    const { current } = start;
    move(clamp(current.at + (event.clientX - current.x) * current.scale, min, max));
  });
  return (
    <button
      type="button"
      role="slider"
      className="handle"
      data-kind={kind}
      aria-label={label}
      aria-valuenow={Number(at.toFixed(3))}
      aria-valuemin={Number(min.toFixed(3))}
      aria-valuemax={Number(max.toFixed(3))}
      aria-valuetext={text ?? clock(at)}
      style={{ left }}
      onPointerDown={(event) => {
        event.stopPropagation();
        event.preventDefault();
        event.currentTarget.focus({ preventScroll: true });
        start.current = { x: event.clientX, at, scale };
        drag(event);
      }}
      onKeyDown={(event) => {
        const by = { ArrowRight: 1, ArrowUp: 1, ArrowLeft: -1, ArrowDown: -1, PageUp: 100, PageDown: -100 }[event.key];
        if (by) move(clamp(at + by * (event.shiftKey ? 0.1 : 0.01), min, max));
        else if (event.key === "Home") move(min);
        else if (event.key === "End") move(max);
        else if (event.key === " ") player.toggle();
        else return;
        event.preventDefault();
        event.stopPropagation();
      }}
    >
      {children}
      <span className="tip" data-user-content="">
        {text ?? clock(at)}
      </span>
    </button>
  );
}
