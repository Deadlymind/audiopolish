"use client";
// Everything a visitor can do on this page, in one list. The command palette
// shows it, the shortcut sheet prints it, and the keyboard runs it.
import { useEffect, useRef, useSyncExternalStore } from "react";
import { isWriting, matches } from "./keys";

export type Command = {
  id: string;
  /** What it does, in the app's own words: "Download PNG". */
  title: string;
  /** Heading in the shortcut sheet. */
  group?: string;
  /** For example "mod+s" or "space". Several mean the same. */
  keys?: string | readonly string[];
  run: () => void;
  /** False hides it and switches its keys off. */
  when?: boolean;
  /** Other words people may search for. */
  also?: string;
  /** Let the keys work while writing in a field. On by default for combinations with mod. */
  whileWriting?: boolean;
  /** Keep it out of the palette, for keys that only make sense pressed. */
  onlyKeys?: boolean;
};

/** Without `run` for keys that a part of the page handles by itself: they are only listed. */
export type Listed = Omit<Command, "run"> & Partial<Pick<Command, "run">>;

type Entry = { current: readonly Listed[] };
const entries = new Set<Entry>();
let shown: readonly Listed[] = [];
let printed: readonly Listed[] = [];
const listeners = new Set<() => void>();

const everything = () => [...entries].flatMap((entry) => entry.current);
const collect = () => everything().filter((command) => command.when !== false);

/**
 * Every key once, for people who look them up: also the ones that do nothing right now, such as
 * those for a selected part. Of two commands that share a key, the one that works now is printed.
 * A key that a part of the page handles itself (no `run`) may mean something else there: both are.
 */
export function everyKey<T extends Listed>(commands: readonly T[]): T[] {
  const marks = (command: T) => [`#${command.id}`, ...keysOf(command)];
  const taken = new Set(commands.filter((command) => command.when !== false && command.run).flatMap(marks));
  return commands.filter((command) => {
    if (command.when !== false) return true;
    if (marks(command).some((mark) => taken.has(mark))) return false;
    for (const mark of marks(command)) taken.add(mark);
    return true;
  });
}

const same = (a: readonly Listed[], b: readonly Listed[]) =>
  a.length === b.length && a.every((one, index) => one.id === b[index].id && one.title === b[index].title && String(one.keys) === String(b[index].keys));
function refresh(): void {
  const next = collect();
  const keys = everyKey(everything());
  if (same(next, shown) && same(keys, printed)) return;
  shown = next;
  printed = keys;
  for (const listener of listeners) listener();
}

export const keysOf = (command: Pick<Listed, "keys">): readonly string[] => (typeof command.keys === "string" ? [command.keys] : (command.keys ?? []));

/** Offer these commands while the component is on the page. */
export function useCommands(commands: readonly Listed[]): void {
  const entry = useRef<Entry>({ current: [] });
  // Runs after every render, so the commands always see the latest state.
  useEffect(() => {
    entry.current.current = commands;
    entries.add(entry.current);
    refresh();
  });
  useEffect(() => {
    const mine = entry.current;
    return () => {
      entries.delete(mine);
      refresh();
    };
  }, []);
}

const none: readonly Listed[] = [];
const nothing = () => none;
const listen = (listener: () => void) => {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
};
/** What can be done now, for the palette. Its `run` may be older than the page: use `runCommand`. */
export const useCommandList = (): readonly Listed[] => useSyncExternalStore(listen, () => shown, nothing);
/** All keys of this page, for the list of shortcuts. */
export const useKeyList = (): readonly Listed[] => useSyncExternalStore(listen, () => printed, nothing);

/** Run the newest version of a command. */
export function runCommand(id: string): void {
  collect()
    .find((command) => command.id === id)
    ?.run?.();
}

/** Fields that people move with the arrow keys. */
const moved = "input:is([type=range], [type=radio])";
const moving = /^(shift\+)?(left|right|up|down|home|end|pageup|pagedown)$/;
const pressed = "button, a, summary, input:is([type=checkbox], [type=radio], [type=color], [type=file]), [role=button], [role=checkbox], [role=radio], [role=switch], [role=tab], [role=option], [role^=menuitem]";

/** Listens for the keys. Mounted once, by <Kit>. */
export function useCommandKeys(): void {
  useEffect(() => {
    const press = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.isComposing) return;
      const writing = isWriting(event.target);
      // An open dialog has the keyboard to itself.
      const dialog = document.querySelector("dialog:modal");
      for (const command of collect()) {
        if (!command.run) continue;
        const hit = keysOf(command).find((keys) => matches(keys, event));
        if (!hit) continue;
        if (writing && !(command.whileWriting ?? hit.includes("mod"))) continue;
        if (dialog && !(event.target instanceof Node && dialog.contains(event.target) && dialog.hasAttribute("data-commands"))) continue;
        // Space and Enter belong to the button, switch or tab that has the focus. A slider leaves them free: playing goes on after a drag.
        if (event.target instanceof HTMLElement && event.target.closest(hit === "space" || hit === "enter" ? pressed : moving.test(hit) ? moved : "none")) continue;
        event.preventDefault();
        // Held down, Space would play and pause in turn. Arrows, undo and zoom may repeat.
        if (!(event.repeat && (hit === "space" || hit === "enter"))) command.run();
        return;
      }
    };
    window.addEventListener("keydown", press);
    return () => window.removeEventListener("keydown", press);
  }, []);
}
