"use client";
import { useEffect, useRef, useState } from "react";

/**
 * Works through a value that keeps changing: one at a time, always the newest,
 * so that a drag shows results on the way instead of only at its end.
 * `atOnce` is for long work: a new value then replaces the one in progress.
 */
export function useNewest<I, O>(input: I | null, work: (input: I) => Promise<O | null>, atOnce = false): { input: I; output: O } | null {
  const [result, setResult] = useState<{ input: I; output: O } | null>(null);
  const line = useRef<{ busy: boolean; next: I | null }>({ busy: false, next: null });
  const task = useRef(work);
  useEffect(() => {
    task.current = work;
  });
  useEffect(() => {
    const { current } = line;
    current.next = input;
    if (input === null) return;
    if (atOnce) {
      let active = true;
      task.current(input).then(
        (output) => {
          if (active && output !== null) setResult({ input, output });
        },
        () => undefined,
      );
      return () => {
        active = false;
      };
    }
    if (current.busy) return;
    current.busy = true;
    void (async () => {
      while (current.next !== null) {
        const now: I = current.next;
        current.next = null;
        const output = await task.current(now).catch(() => null);
        if (output !== null) setResult({ input: now, output });
      }
      current.busy = false;
    })();
  }, [input, atOnce]);
  useEffect(
    () => () => {
      line.current.next = null;
    },
    [],
  );
  return result;
}
