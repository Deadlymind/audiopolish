"use client";
import { type RefObject, useCallback, useEffect, useRef, useState } from "react";

/** Calls a function before every picture of the screen while `running`, with the seconds since the last one. */
export function useFrames(running: boolean, draw: (elapsed: number) => void): void {
  const latest = useRef(draw);
  useEffect(() => {
    latest.current = draw;
  });
  useEffect(() => {
    if (!running) return;
    let last = performance.now();
    let id = requestAnimationFrame(function frame(now) {
      latest.current(Math.min(0.1, (now - last) / 1000));
      last = now;
      id = requestAnimationFrame(frame);
    });
    return () => cancelAnimationFrame(id);
  }, [running]);
}

/** The size of an element in CSS pixels, kept up to date. */
export function useSize<E extends HTMLElement>(): [RefObject<E | null>, { width: number; height: number }] {
  const ref = useRef<E>(null);
  const [size, setSize] = useState({ width: 0, height: 0 });
  useEffect(() => {
    const element = ref.current;
    if (!element) return;
    const observer = new ResizeObserver(() => {
      const width = Math.round(element.clientWidth);
      const height = Math.round(element.clientHeight);
      setSize((before) => (before.width === width && before.height === height ? before : { width, height }));
    });
    observer.observe(element);
    return () => observer.disconnect();
  }, []);
  return [ref, size];
}

export const prefersStillness = (): boolean => typeof matchMedia !== "undefined" && matchMedia("(prefers-reduced-motion: reduce)").matches;

/** Drags that go on outside the element, for mouse, pen and finger. */
export function useDrag(move: (event: PointerEvent) => void, end?: () => void): (event: React.PointerEvent) => void {
  const handlers = useRef({ move, end });
  useEffect(() => {
    handlers.current = { move, end };
  });
  const stop = useRef<(() => void) | null>(null);
  useEffect(() => () => stop.current?.(), []);
  return useCallback((event) => {
    if (event.button !== 0) return;
    const { pointerId } = event;
    const follow = (next: PointerEvent) => {
      if (next.pointerId === pointerId) handlers.current.move(next);
    };
    const finish = (next: PointerEvent) => {
      if (next.pointerId !== pointerId) return;
      stop.current?.();
      handlers.current.end?.();
    };
    stop.current?.();
    window.addEventListener("pointermove", follow);
    window.addEventListener("pointerup", finish);
    window.addEventListener("pointercancel", finish);
    stop.current = () => {
      window.removeEventListener("pointermove", follow);
      window.removeEventListener("pointerup", finish);
      window.removeEventListener("pointercancel", finish);
      stop.current = null;
    };
  }, []);
}
