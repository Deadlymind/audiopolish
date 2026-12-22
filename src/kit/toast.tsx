"use client";
// Short messages at the bottom of the screen, for every app the same.
import { X } from "lucide-react";
import { type ReactNode, useSyncExternalStore } from "react";
import { t } from "../i18n";
import { useKitText } from "./i18n";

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
type Item = ToastOptions & { id: string; text: ReactNode; tone: Tone };

let items: readonly Item[] = [];
let count = 0;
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
  const item: Item = { ...options, id: options.id ?? `toast-${count}`, text, tone };
  const at = items.findIndex((one) => one.id === item.id);
  publish(at < 0 ? [...items, item].slice(-3) : items.map((one, index) => (index === at ? item : one)));
  plan(item);
  return item.id;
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
const said = (text: ReactNode): ReactNode => (typeof text === "string" ? t(text) : text);

export function Toasts() {
  const k = useKitText();
  const list = useSyncExternalStore(
    listen,
    () => items,
    () => none,
  );
  return (
    <section data-kit="" data-user-content="" className="k-toasts" aria-label={k("Messages")}>
      {list.map((item) => (
        <div
          key={item.id}
          className="k-toast"
          data-tone={item.tone}
          role={item.tone === "bad" ? "alert" : "status"}
          onPointerEnter={() => clearTimeout(timers.get(item.id))}
          onPointerLeave={() => plan(item)}
        >
          <div className="k-toast-text">
            <p>{said(item.text)}</p>
            {item.description ? <p className="k-toast-more">{said(item.description)}</p> : null}
            {item.more}
          </div>
          {item.action ? (
            <button
              type="button"
              className="k-toast-action"
              onClick={() => {
                item.action?.onClick();
                dismiss(item.id);
              }}
            >
              {said(item.action.label)}
            </button>
          ) : null}
          <button type="button" className="k-icon-button" aria-label={k("Close")} onClick={() => dismiss(item.id)}>
            <X size={16} aria-hidden="true" />
          </button>
        </div>
      ))}
    </section>
  );
}
