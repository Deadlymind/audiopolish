"use client";
// Keeps the app on this device, so it opens without a connection.
//
// public/sw.js does the work. Visiting any page keeps that page. The whole app
// is only fetched once someone opens the tool itself or installs it: nobody
// should download an editor because they read a landing page.
import { useEffect, useSyncExternalStore } from "react";

type State = { state: "off" | "saving" | "ready"; canInstall: boolean };
type InstallEvent = Event & { prompt: () => Promise<unknown>; userChoice: Promise<{ outcome: string }> };

let now: State = { state: "off", canInstall: false };
let install: InstallEvent | undefined;
const start: State = now;
const listeners = new Set<() => void>();
const update = (change: Partial<State>) => {
  now = { ...now, ...change };
  if (change.state) document.documentElement.dataset.offline = change.state;
  for (const listener of listeners) listener();
};

export function useOffline(): State {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    () => now,
    () => start,
  );
}

export async function installApp(): Promise<void> {
  await install?.prompt();
  install = undefined;
  update({ canInstall: false });
}

const idle = (work: () => void) => ("requestIdleCallback" in window ? window.requestIdleCallback(work, { timeout: 6000 }) : setTimeout(work, 2500));
const isInstalled = () => window.matchMedia("(display-mode: standalone)").matches;
const isSparing = () => (navigator as Navigator & { connection?: { saveData?: boolean } }).connection?.saveData === true;

/** Registers the worker. `whole` asks it to keep the entire app. Used by <Kit>. */
export function useServiceWorker(whole: boolean): void {
  useEffect(() => {
    const offer = (event: Event) => {
      event.preventDefault();
      install = event as InstallEvent;
      update({ canInstall: true });
    };
    window.addEventListener("beforeinstallprompt", offer);
    return () => window.removeEventListener("beforeinstallprompt", offer);
  }, []);

  useEffect(() => {
    if (process.env.NODE_ENV !== "production" || !("serviceWorker" in navigator)) return;
    let active = true;
    const hear = (event: MessageEvent) => {
      if (event.data?.loadout === "kept") update({ state: "ready" });
    };
    navigator.serviceWorker.addEventListener("message", hear);
    const begin = () =>
      idle(() => {
        navigator.serviceWorker
          .register("/sw.js")
          .then(() => navigator.serviceWorker.ready)
          .then((registration) => {
            if (!active || !(whole || isInstalled()) || isSparing()) return;
            if (now.state === "off") update({ state: "saving" });
            registration.active?.postMessage({ loadout: "keep" });
          })
          // Private windows refuse workers. The app works all the same.
          .catch(() => undefined);
      });
    if (document.readyState === "complete") begin();
    else window.addEventListener("load", begin, { once: true });
    return () => {
      active = false;
      window.removeEventListener("load", begin);
      navigator.serviceWorker.removeEventListener("message", hear);
    };
  }, [whole]);
}
