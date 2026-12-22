"use client";
// Keeps the work in progress on this device, so closing the tab loses nothing.
// The rules are in keep.ts; this connects them to a page.
import { createElement, type ReactNode, useCallback, useEffect, useRef, useState } from "react";
import { type k as say, useKitText } from "./i18n";
import { type Kept, Keeper, type News, type Shelf } from "./keep";
import { pocket, readKey, removeKeys, replaceKey, writeKeys } from "./store";
import { toast } from "./toast";

export type Draft = {
  /** When the draft was last written, or null while there is none. */
  savedAt: number | null;
  /** True while a change waits to be written: say "Saving", not "Saved". */
  pending: boolean;
  /** True once the stored draft has been read, whether there was one or not. */
  ready: boolean;
  /** True when this device refuses to store anything. */
  refused: boolean;
  /** Forget the stored draft. */
  forget: () => Promise<void>;
};

const shelf: Shelf = { read: readKey, write: writeKeys, replace: replaceKey, remove: removeKeys };

// Other tabs hear of a new draft through a small entry in localStorage.
const signal = "loadout.drafts";
const announce = (name: string): void => {
  try {
    localStorage.setItem(signal, JSON.stringify({ name, at: Date.now() }));
  } catch {
    // Without it the later tab simply counts.
  }
};

/** A text of the kit inside a message: it follows the language, also when its words arrive later. */
/** What a person does. Before the stored draft has been read, only a change after one of these is theirs. */
const acts = ["input", "change", "click", "drop", "paste"] as const;

const Words = ({ of }: { of: (k: typeof say) => string }): ReactNode => of(useKitText());

/** Offers the version of the other tab, and after that the way back. */
function offer<T>(keeper: Keeper<T>, name: string, other: Kept<T>, give: (value: T) => void, early = other.early, back = false): void {
  const told = (k: typeof say) => {
    if (early) return back ? k("This is what you changed before your saved work opened.") : k("Your saved work is open. What you changed before that was put aside.");
    return back ? k("This is the version from the other tab.") : k("You also changed this in another tab. Here is the newer version.");
  };
  toast(createElement(Words, { of: told }), {
    id: `other-${name}`,
    duration: 20_000,
    action: {
      label: createElement(Words, { of: (k) => (back ? k("Switch back") : k("Show the other one")) }),
      onClick: () => {
        void keeper.swap(other).then((current) => {
          give(other.value);
          if (current) offer(keeper, name, current, give, early, !back);
        });
      },
    },
  });
}

type State = { of: string; savedAt: number | null; pending: boolean; refused: boolean };

/**
 * Writes `value` a moment after it stops changing, and hands a stored one back once on opening.
 * Raise `version` when the shape of the value changes: older drafts are then ignored.
 * Pass `value: null` for "nothing worth keeping yet".
 */
export function useDraft<T>(name: string, value: T | null, restore: (value: T) => void, version = 1, wait = 700): Draft {
  const which = `${name} ${version}`;
  const [state, setState] = useState<State>({ of: "", savedAt: null, pending: false, refused: false });
  const ready = state.of === which;
  const give = useRef(restore);
  const keeper = useRef<Keeper<T> | null>(null);
  useEffect(() => {
    give.current = restore;
  });

  useEffect(() => {
    let active = true;
    const tell = (news: News) => {
      if (active) setState((now) => ({ ...now, ...news }));
    };
    const mine = new Keeper<T>({ name, version, wait, shelf, pocket, tell, announce });
    keeper.current = mine;
    const touch = () => mine.touch();
    for (const act of acts) window.addEventListener(act, touch, { capture: true, once: true });
    mine.open().then(
      ({ newest, other }) => {
        if (!active) return;
        if (newest) give.current(newest.value);
        if (newest && other) offer(mine, name, other, (chosen) => give.current(chosen));
        setState({ of: which, savedAt: newest?.at ?? null, pending: false, refused: false });
      },
      () => {
        if (active) setState({ of: which, savedAt: null, pending: false, refused: true });
      },
    );
    const leave = () => mine.leave();
    const hide = () => {
      if (document.visibilityState === "hidden") mine.leave();
    };
    const hear = (event: StorageEvent) => {
      if (event.key !== signal || !event.newValue) return;
      try {
        mine.heard((JSON.parse(event.newValue) as { name: string }).name);
      } catch {
        // Not ours.
      }
    };
    document.addEventListener("visibilitychange", hide);
    window.addEventListener("pagehide", leave);
    window.addEventListener("storage", hear);
    return () => {
      active = false;
      for (const act of acts) window.removeEventListener(act, touch, true);
      // Another page of the app opens, or another draft: what still waits is written now.
      mine.leave();
      document.removeEventListener("visibilitychange", hide);
      window.removeEventListener("pagehide", leave);
      window.removeEventListener("storage", hear);
    };
  }, [name, version, wait, which]);

  useEffect(() => {
    if (!state.refused) keeper.current?.change(value, ready);
  }, [value, ready, state.refused]);

  const forget = useCallback(async () => {
    await keeper.current?.forget();
  }, []);

  return { savedAt: ready ? state.savedAt : null, pending: ready && state.pending, ready, refused: state.refused, forget };
}
