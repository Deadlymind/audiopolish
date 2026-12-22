"use client";
// Keeps the work in progress on this device, so closing the tab loses nothing.
import { useCallback, useEffect, useRef, useState } from "react";
import { readKey, removeKey, writeKey } from "./store";

type Saved<T> = { version: number; at: number; value: T };

export type Draft = {
  /** When the draft was last written, or null while there is none. */
  savedAt: number | null;
  /** True once the stored draft has been read, whether there was one or not. */
  ready: boolean;
  /** True when this device refuses to store anything. */
  refused: boolean;
  /** Forget the stored draft. */
  forget: () => Promise<void>;
};

/**
 * Writes `value` a moment after it stops changing, and hands a stored one back once on opening.
 * Raise `version` when the shape of the value changes: older drafts are then ignored.
 * Pass `value: null` for "nothing worth keeping yet".
 */
export function useDraft<T>(name: string, value: T | null, restore: (value: T) => void, version = 1, wait = 700): Draft {
  const [savedAt, setSavedAt] = useState<number | null>(null);
  const [ready, setReady] = useState(false);
  const [refused, setRefused] = useState(false);
  const give = useRef(restore);
  useEffect(() => {
    give.current = restore;
  });

  useEffect(() => {
    let active = true;
    readKey<Saved<T>>(name)
      .then((saved) => {
        if (!active) return;
        if (saved && saved.version === version) {
          give.current(saved.value);
          setSavedAt(saved.at);
        }
      })
      .catch(() => {
        if (active) setRefused(true);
      })
      .finally(() => {
        if (active) setReady(true);
      });
    return () => {
      active = false;
    };
  }, [name, version]);

  useEffect(() => {
    if (!ready || refused || value === null) return;
    const write = () => {
      const at = Date.now();
      writeKey(name, { version, at, value } satisfies Saved<T>)
        .then(() => setSavedAt(at))
        .catch(() => setRefused(true));
    };
    const timer = setTimeout(write, wait);
    // A tab that is closed at once still keeps the last change.
    const leave = () => {
      if (document.visibilityState === "hidden") write();
    };
    document.addEventListener("visibilitychange", leave);
    return () => {
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", leave);
    };
  }, [name, value, ready, refused, version, wait]);

  const forget = useCallback(async () => {
    await removeKey(name).catch(() => undefined);
    setSavedAt(null);
  }, [name]);

  return { savedAt, ready, refused, forget };
}
