"use client";
// The three sheets every app shares: all apps, the command palette and the
// keyboard shortcuts. Only one is open at a time.
import { type ReactNode, useEffect, useRef, useSyncExternalStore } from "react";

export type Panel = "apps" | "palette" | "keys";
let open: Panel | null = null;
const listeners = new Set<() => void>();

export function showPanel(panel: Panel | null): void {
  open = panel;
  for (const listener of listeners) listener();
}

export function usePanel(): Panel | null {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    () => open,
    () => null,
  );
}

/** A modal sheet. Its contents exist only while it is open, so they start fresh each time. */
export function Sheet({ panel, label, className, children }: { panel: Panel; label: string; className: string; children: ReactNode }) {
  const shown = usePanel() === panel;
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const element = dialog.current;
    if (shown && !element?.open) {
      const page = document.documentElement;
      page.toggleAttribute("data-k-scrolls", window.innerWidth > page.clientWidth);
      // The dimming ends at the strip of the scrollbar, so the strip gets the dimmed colour of the page.
      const colours = [page, document.body].map((element) => getComputedStyle(element).backgroundColor);
      page.style.setProperty("--k-page", colours.find((colour) => !/^transparent$|, 0\)$|\/ 0\)$/.test(colour)) ?? "Canvas");
      element?.showModal();
    }
    if (!shown && element?.open) element.close();
  }, [shown]);
  return (
    // biome-ignore lint/a11y/useKeyWithClickEvents: Escape closes a dialog without any help
    <dialog
      ref={dialog}
      className={`k-sheet ${className}`}
      aria-label={label}
      data-kit=""
      data-user-content=""
      onClose={() => {
        if (shown) showPanel(null);
      }}
      onClick={(event) => {
        if (event.target === event.currentTarget) showPanel(null);
      }}
    >
      {shown ? children : null}
    </dialog>
  );
}
