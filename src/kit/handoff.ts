"use client";
// Sends files from one Loadout app to another, straight from tab to tab.
// Nothing passes through a server: the new tab says it is ready, this tab
// hands the files over, and both check who they are talking to.
import { type App, appOf, apps, originOf } from "./apps";
import { addressOf } from "./travel";

const name = "receive";
const patience = 90_000;

type Ready = { loadout: "ready"; token: string };
type Files = { loadout: "files"; token: string; files: File[] };
type Done = { loadout: "done"; token: string };
export type Letter = Ready | Files | Done;

/** Reads a message from another window, or nothing when it is not ours. */
export function readLetter(data: unknown, token: string): Letter | undefined {
  if (typeof data !== "object" || data === null) return undefined;
  const letter = data as Partial<Letter> & { files?: unknown };
  if (letter.token !== token) return undefined;
  if (letter.loadout === "ready" || letter.loadout === "done") return { loadout: letter.loadout, token };
  if (letter.loadout === "files" && Array.isArray(letter.files) && letter.files.length <= 200 && letter.files.every((file) => file instanceof File)) return { loadout: "files", token, files: letter.files };
  return undefined;
}

/** The app that this page's address says it was opened by, and the token to answer with. */
export function readTicket(search: string): { from: App; token: string } | undefined {
  const [id, token] = (new URLSearchParams(search).get(name) ?? "").split(".");
  const from = id ? appOf(id) : undefined;
  return from && token && /^[\w-]{16,64}$/.test(token) ? { from, token } : undefined;
}

/**
 * Opens another app and gives it the files. Call it straight from a click: the
 * browser only lets a click open a tab. The files may still be in the making.
 */
export async function sendTo(app: App, files: File[] | Promise<File[]>, from: string): Promise<"sent" | "blocked" | "silent"> {
  const token = crypto.randomUUID();
  const origin = originOf(app, location);
  const address = new URL(addressOf(app, app.at));
  address.searchParams.set(name, `${from}.${token}`);
  const tab = window.open(address, "_blank");
  if (!tab) return "blocked";
  return new Promise((resolve, reject) => {
    let ready = false;
    let made: File[] | undefined;
    const finish = () => {
      clearTimeout(timer);
      window.removeEventListener("message", listen);
    };
    const give = () => {
      if (ready && made) tab.postMessage({ loadout: "files", token, files: made } satisfies Files, origin);
    };
    const listen = (event: MessageEvent) => {
      if (event.source !== tab || event.origin !== origin) return;
      const letter = readLetter(event.data, token);
      if (letter?.loadout === "ready") {
        ready = true;
        give();
      } else if (letter?.loadout === "done") {
        finish();
        resolve("sent");
      }
    };
    const timer = setTimeout(() => {
      finish();
      resolve("silent");
    }, patience);
    window.addEventListener("message", listen);
    Promise.resolve(files).then(
      (list) => {
        made = list;
        give();
      },
      (error) => {
        finish();
        tab.close();
        reject(error);
      },
    );
  });
}

/** Asks the tab that opened this one for its files. Returns a way to stop waiting. */
export function receive(onFiles: (files: File[], from: App) => void, onWait?: (from: App | null) => void): () => void {
  const ticket = readTicket(location.search);
  const sender = window.opener as Window | null;
  if (!ticket) return () => undefined;
  const address = new URL(location.href);
  address.searchParams.delete(name);
  history.replaceState(history.state, "", address);
  if (!sender || !apps.includes(ticket.from)) return () => undefined;
  const { from, token } = ticket;
  const origin = originOf(from, location);
  const stop = () => {
    clearInterval(knock);
    clearTimeout(timer);
    window.removeEventListener("message", listen);
    onWait?.(null);
  };
  const listen = (event: MessageEvent) => {
    if (event.source !== sender || event.origin !== origin) return;
    const letter = readLetter(event.data, token);
    if (letter?.loadout !== "files") return;
    stop();
    sender.postMessage({ loadout: "done", token } satisfies Done, origin);
    onFiles(letter.files, from);
  };
  const ask = () => sender.postMessage({ loadout: "ready", token } satisfies Ready, origin);
  window.addEventListener("message", listen);
  const knock = setInterval(ask, 1500);
  const timer = setTimeout(stop, patience);
  ask();
  onWait?.(from);
  return stop;
}
