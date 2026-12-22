"use client";
// Undo and redo for any value that is replaced rather than changed in place.
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { edited } from "./edits";

export type Timeline<T> = {
  past: readonly T[];
  now: T;
  future: readonly T[];
  /** The label of the last change, so that a drag or a burst of typing is one step. */
  label?: string;
  at: number;
};

export const begin = <T>(now: T): Timeline<T> => ({ past: [], now, future: [], at: 0 });

/** Changes with the same label within this many milliseconds become one step. */
const joined = 900;

export function change<T>(line: Timeline<T>, next: T, time: number, label?: string, limit = 80): Timeline<T> {
  if (Object.is(next, line.now)) return line;
  if (label && label === line.label && time - line.at < joined && line.past.length) return { ...line, now: next, future: [], at: time };
  return { past: [...line.past, line.now].slice(-limit), now: next, future: [], label, at: time };
}

export function back<T>(line: Timeline<T>): Timeline<T> {
  const before = line.past.at(-1);
  if (before === undefined && !line.past.length) return line;
  return { past: line.past.slice(0, -1), now: before as T, future: [line.now, ...line.future], at: 0 };
}

export function forward<T>(line: Timeline<T>): Timeline<T> {
  if (!line.future.length) return line;
  const [next, ...future] = line.future;
  return { past: [...line.past, line.now], now: next, future, at: 0 };
}

export type History<T> = {
  value: T;
  /** Replace the value. Give drags and typing a label, so they undo in one step. */
  set: (next: T | ((now: T) => T), label?: string) => void;
  undo: () => void;
  redo: () => void;
  canUndo: boolean;
  canRedo: boolean;
  /** Start again from this value, with nothing to undo. */
  reset: (value: T) => void;
};

export function useHistory<T>(initial: T | (() => T), limit = 80): History<T> {
  const [line, setLine] = useState<Timeline<T>>(() => begin(typeof initial === "function" ? (initial as () => T)() : initial));
  const set = useCallback<History<T>["set"]>(
    (next, label) => {
      const time = Date.now();
      setLine((before) => change(before, typeof next === "function" ? (next as (now: T) => T)(before.now) : next, time, label, limit));
    },
    [limit],
  );
  const undo = useCallback(() => setLine(back), []);
  const redo = useCallback(() => setLine(forward), []);
  const reset = useCallback((value: T) => setLine(begin(value)), []);
  const told = useRef(line);
  useEffect(() => {
    if (told.current === line) return;
    told.current = line;
    edited();
  }, [line]);
  return useMemo(() => ({ value: line.now, set, undo, redo, canUndo: line.past.length > 0, canRedo: line.future.length > 0, reset }), [line, set, undo, redo, reset]);
}
