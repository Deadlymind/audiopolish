"use client";
// The classic and the new design of an app share the storage of its address, and people go back and forth
// between them. What the classic design has saved belongs to it: this design reads it and takes over what is
// news, and never changes, moves or deletes it.
import { createElement, useEffect, useRef } from "react";
import { flushSync } from "react-dom";
import { useKitText } from "./i18n";
import { toast } from "./toast";

/** A short mark of a text, to tell later whether it is still the same. */
export function markOf(text: string): string {
  let a = 0xdeadbeef;
  let b = 0x41c6ce57;
  for (let index = 0; index < text.length; index += 1) {
    const code = text.charCodeAt(index);
    a = Math.imul(a ^ code, 2654435761);
    b = Math.imul(b ^ code, 1597334677);
  }
  a = Math.imul(a ^ (a >>> 16), 2246822507) ^ Math.imul(b ^ (b >>> 13), 3266489909);
  b = Math.imul(b ^ (b >>> 16), 2246822507) ^ Math.imul(a ^ (a >>> 13), 3266489909);
  return (4294967296 * (2097151 & b) + (a >>> 0)).toString(36);
}

type Seen = { marks: string[]; asked: number };
const placeOf = (name: string): string => `loadout.classic.${name}`;
function seenOf(name: string): Seen | null {
  try {
    const { marks, asked } = JSON.parse(localStorage.getItem(placeOf(name)) ?? "") as Seen;
    return { marks: marks.map(String), asked: Number(asked) || 0 };
  } catch {
    return null;
  }
}
function remember(name: string, seen: Seen): void {
  try {
    localStorage.setItem(placeOf(name), JSON.stringify(seen));
  } catch {
    // Without a place for it the same news comes again on the next visit.
  }
}

export type FromClassic<T> = {
  /** What was saved or changed in the classic design since this one last took something over. */
  news: T[];
  /** True as long as nothing was ever taken over under this name. */
  first: boolean;
  /** Call it when the news is stored here. Until then it stays news. */
  taken: () => void;
};

/**
 * What the classic design has saved, and this one does not know yet. `items` are its projects, palettes,
 * documents and so on, freshly read. `textOf` gives the text that changes when an item does. The classic design
 * often writes a whole list anew when one item changes, with its fields in another order. So bring the items into
 * this design's own shape first, or the old ones come a second time.
 */
export function fromClassic<T>(name: string, items: readonly T[], textOf: (item: T) => string = (item) => JSON.stringify(item)): FromClassic<T> {
  const seen = seenOf(name);
  const known = new Set(seen?.marks);
  const marks = items.map((item) => markOf(textOf(item)));
  return {
    news: items.filter((_, index) => !known.has(marks[index])),
    first: !seen,
    taken: () => remember(name, { marks, asked: 0 }),
  };
}

const offers = 3;
const Says = ({ what }: { what: "news" | "open" }) => {
  const k = useKitText();
  return what === "news" ? k("You also changed this in the classic design.") : k("Open that version");
};

type Options = {
  /** True once the work of this design has been read: `draft.ready`. */
  ready: boolean;
  /** Nothing of the visitor's own is open here. */
  empty: boolean;
  /** The open work of the classic design as text, or null when there is none worth opening. */
  read: () => string | null | Promise<string | null>;
  /** Opens that text here. What is open now must stay within reach: one step of undo, or an entry in the list. */
  open: (text: string) => void;
};

/**
 * Follows the work that is open in the classic design. With nothing open here it opens by itself. Otherwise
 * a message offers it when it has changed there, on three visits at most.
 */
export function useClassicWork(name: string, { ready, empty, read, open }: Options): void {
  const now = useRef({ empty, read, open });
  useEffect(() => {
    now.current = { empty, read, open };
  });
  useEffect(() => {
    if (!ready) return;
    let active = true;
    void Promise.resolve()
      .then(() => now.current.read())
      .catch(() => null)
      .then((text) => {
        if (!active || text === null) return;
        const { news, taken } = fromClassic(name, [text], String);
        if (!news.length) return;
        if (now.current.empty) {
          // At once, so that the draft holds it before it counts as known: the page may be closed a moment later.
          flushSync(() => now.current.open(text));
          taken();
          return;
        }
        const seen = seenOf(name) ?? { marks: [], asked: 0 };
        if (seen.asked >= offers) return taken();
        remember(name, { ...seen, asked: seen.asked + 1 });
        toast(createElement(Says, { what: "news" }), {
          id: `classic-${name}`,
          duration: 20_000,
          action: {
            label: createElement(Says, { what: "open" }),
            onClick: () => {
              now.current.open(text);
              taken();
            },
          },
        });
      });
    return () => {
      active = false;
    };
  }, [name, ready]);
}
