"use client";
// Short messages at the bottom of the screen, for every app the same.
import { X } from "lucide-react";
import { type ReactNode, useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";
import { t } from "../i18n";
import { onEdit } from "./edits";
import { said, useKitText } from "./i18n";

export type ToastOptions = {
  id?: string;
  description?: ReactNode;
  /** One thing to do about it, such as Undo. */
  action?: { label: ReactNode; onClick: () => void };
  /** Milliseconds on screen. Infinity keeps it until it is closed. */
  duration?: number;
  /** More buttons, below the text. */
  more?: ReactNode;
};
type Tone = "plain" | "good" | "bad";
/** `about` is true once it is clear that the message is about a change of the work. */
type Item = ToastOptions & { id: string; text: ReactNode; tone: Tone; at: number; about: boolean };

let items: readonly Item[] = [];
let count = 0;
/** When the visitor last did something, and when the work last changed. */
let touched = 0;
let changed = -1;
const timers = new Map<string, ReturnType<typeof setTimeout>>();
const listeners = new Set<() => void>();
const publish = (next: readonly Item[]) => {
  items = next;
  for (const listener of listeners) listener();
};

function dismiss(id?: string): void {
  for (const [key, timer] of timers) {
    if (id === undefined || key === id) {
      clearTimeout(timer);
      timers.delete(key);
    }
  }
  publish(id === undefined ? [] : items.filter((item) => item.id !== id));
}

function plan(item: Item): void {
  clearTimeout(timers.get(item.id));
  // Bad news stays longer, and so does anything with a button on it.
  const time = item.duration ?? (item.tone === "bad" || item.action || item.more ? 9000 : 4500);
  if (Number.isFinite(time)) timers.set(item.id, setTimeout(() => dismiss(item.id), time));
}

function show(tone: Tone, text: ReactNode, options: ToastOptions = {}): string {
  count += 1;
  const item: Item = { ...options, id: options.id ?? `toast-${count}`, text, tone, at: performance.now(), about: changed >= touched };
  const at = items.findIndex((one) => one.id === item.id);
  publish(at < 0 ? [...items, item].slice(-3) : items.map((one, index) => (index === at ? item : one)));
  plan(item);
  return item.id;
}

const undoes = ({ action }: Item): boolean => action?.label === "Undo" || action?.label === t("Undo");

/**
 * "Undo" in a message means the change the message is about. After the next change it would take
 * back something else, so the message goes. Undo for things outside the work, such as a deleted
 * preset, stays: no change of the work came with its message.
 */
function workChanged(): void {
  changed = performance.now();
  for (const item of items) {
    if (!undoes(item)) continue;
    if (touched <= item.at) item.about = true;
    else if (item.about) dismiss(item.id);
  }
}

/** Show a message. `toast.success` and `toast.error` say how it went. */
export const toast = Object.assign((text: ReactNode, options?: ToastOptions) => show("plain", text, options), {
  success: (text: ReactNode, options?: ToastOptions) => show("good", text, options),
  error: (text: ReactNode, options?: ToastOptions) => show("bad", text, options),
  info: (text: ReactNode, options?: ToastOptions) => show("plain", text, options),
  message: (text: ReactNode, options?: ToastOptions) => show("plain", text, options),
  warning: (text: ReactNode, options?: ToastOptions) => show("bad", text, options),
  dismiss,
});

const listen = (listener: () => void) => {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
};
const none: readonly Item[] = [];
/** Fixed texts of the app may come in English: they are looked up here. */
const inWords = (text: ReactNode): ReactNode => (typeof text === "string" ? said(text) : text);

/** On a phone a longer button goes below the text, so that the text keeps its room. */
const isWide = ({ action }: Item): boolean => {
  const label = action && inWords(action.label);
  return Boolean(action) && (typeof label !== "string" || label.length > 9);
};

/** The window in front, if one is open. What lies outside it is covered and cannot be clicked. */
const inFront = (): HTMLElement | null => document.activeElement?.closest<HTMLElement>("dialog:modal") ?? [...document.querySelectorAll<HTMLElement>("dialog:modal")].at(-1) ?? null;

export function Toasts() {
  const k = useKitText();
  const list = useSyncExternalStore(
    listen,
    () => items,
    () => none,
  );
  const [front, setFront] = useState<HTMLElement | null>(null);
  const box = useRef<HTMLElement>(null);
  const last = useRef<HTMLElement | null>(null);
  const shown = list.length > 0;

  useEffect(() => {
    const touch = () => {
      touched = performance.now();
    };
    const kinds = ["pointerdown", "keydown", "drop", "paste"] as const;
    for (const kind of kinds) window.addEventListener(kind, touch, { capture: true, passive: true });
    const off = onEdit(workChanged);
    return () => {
      for (const kind of kinds) window.removeEventListener(kind, touch, { capture: true });
      off();
    };
  }, []);

  // Messages move into the window that is open. When one opens, older notes go, because they are
  // about something else and would cover it. A message with a button may be the only way back: it stays.
  useLayoutEffect(() => {
    if (!shown) return;
    const look = () => {
      const now = inFront();
      if (now && now !== last.current) for (const item of items) if (item.at < touched && !item.action && !item.more && item.duration !== Number.POSITIVE_INFINITY) dismiss(item.id);
      last.current = now;
      setFront(now);
    };
    look();
    const observer = new MutationObserver(look);
    observer.observe(document.documentElement, { subtree: true, childList: true, attributes: true, attributeFilter: ["open"] });
    return () => observer.disconnect();
  }, [shown]);
  // As a popover they stand above everything, whatever the window clips or moves.
  useLayoutEffect(() => {
    const element = box.current;
    if (front && element && "showPopover" in element && !element.matches(":popover-open")) element.showPopover();
  }, [front]);

  const messages = (
    <section ref={box} data-kit="" data-user-content="" className="k-toasts" aria-label={k("Messages")} popover={front ? "manual" : undefined}>
      {list.map((item) => (
        <div
          key={item.id}
          className="k-toast"
          data-tone={item.tone}
          data-wide={isWide(item) || undefined}
          role={item.tone === "bad" ? "alert" : "status"}
          onPointerEnter={() => clearTimeout(timers.get(item.id))}
          onPointerLeave={() => plan(item)}
        >
          <div className="k-toast-text">
            <p>{inWords(item.text)}</p>
            {item.description ? <p className="k-toast-more">{inWords(item.description)}</p> : null}
            {item.more}
          </div>
          {item.action ? (
            <button
              type="button"
              className="k-toast-action"
              onClick={() => {
                item.action?.onClick();
                // The action may have put a new message in this place.
                if (items.includes(item)) dismiss(item.id);
              }}
            >
              {inWords(item.action.label)}
            </button>
          ) : null}
          <button type="button" className="k-icon-button" aria-label={k("Close")} onClick={() => dismiss(item.id)}>
            <X size={16} aria-hidden="true" />
          </button>
        </div>
      ))}
    </section>
  );
  return front ? createPortal(messages, front) : messages;
}
