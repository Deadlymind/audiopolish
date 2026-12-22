// A small key and value store on this device. It holds files and pictures as
// well as text, which localStorage cannot.
import { asideOf, isPlain, type Pocket } from "./keep";

const database = "loadout";
const table = "drafts";

const pocketOf = (name: string): string => `loadout.last.${name}`;
/** Larger copies would fill localStorage, which all parts of an app share. */
const pocketSize = 500_000;
/** JSON, but only of what comes back from it as it was. Files, dates and pictures do not. */
const plain = (one: unknown): string =>
  JSON.stringify(one, function (this: Record<string, unknown>, key: string, value: unknown) {
    const part = this[key];
    if ((typeof part === "object" && part !== null && !isPlain(part)) || (typeof part === "number" && !Number.isFinite(part)) || (part === undefined && Array.isArray(this))) throw new Error("not plain");
    return value;
  });

/** localStorage is written at once, even by a page that is closing. */
export const pocket: Pocket = {
  read: (name) => {
    try {
      return JSON.parse(localStorage.getItem(pocketOf(name)) ?? "null");
    } catch {
      return null;
    }
  },
  write: (name, copy) => {
    try {
      const text = plain(copy);
      if (text.length <= pocketSize) localStorage.setItem(pocketOf(name), text);
      else localStorage.removeItem(pocketOf(name));
    } catch {
      // No plain text, or no room. The shelf is asked as well.
      pocket.remove(name);
    }
  },
  remove: (name, at) => {
    try {
      if (at === undefined || (pocket.read(name) as { at?: number } | null)?.at === at) localStorage.removeItem(pocketOf(name));
    } catch {
      // Nothing can be stored here, so nothing is.
    }
  },
};
let opening: Promise<IDBDatabase> | undefined;

function open(): Promise<IDBDatabase> {
  opening ??= new Promise((resolve, reject) => {
    const request = indexedDB.open(database, 1);
    request.onupgradeneeded = () => request.result.createObjectStore(table);
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
    request.onblocked = () => reject(new Error("The storage on this device is busy."));
  });
  // A refusal (private windows, full disks) should not stick for the whole visit.
  opening.catch(() => {
    opening = undefined;
  });
  return opening;
}

/** Runs `work` in one transaction: all of it is stored, or nothing. */
async function change(work: (store: IDBObjectStore, commit: () => void) => void): Promise<void> {
  const db = await open();
  return new Promise((resolve, reject) => {
    const transaction = db.transaction(table, "readwrite");
    transaction.oncomplete = () => resolve();
    transaction.onerror = () => reject(transaction.error);
    transaction.onabort = () => reject(transaction.error);
    // Without this the browser waits for the page before it stores anything, and a page that is closing never answers.
    work(transaction.objectStore(table), () => transaction.commit?.());
  });
}

async function ask<T>(mode: IDBTransactionMode, work: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await open();
  return new Promise((resolve, reject) => {
    const transaction = db.transaction(table, mode);
    const request = work(transaction.objectStore(table));
    transaction.oncomplete = () => resolve(request.result);
    transaction.onerror = () => reject(transaction.error);
    transaction.onabort = () => reject(transaction.error);
  });
}

export const readKey = <T>(key: string): Promise<T | undefined> => ask<T | undefined>("readonly", (store) => store.get(key) as IDBRequest<T | undefined>);
export const writeKeys = (entries: readonly (readonly [key: string, value: unknown])[]): Promise<void> =>
  change((store, commit) => {
    for (const [key, value] of entries) store.put(value, key);
    commit();
  });
export const writeKey = (key: string, value: unknown): Promise<void> => writeKeys([[key, value]]);
export const removeKeys = (keys: readonly string[]): Promise<void> => {
  for (const key of keys) pocket.remove(key);
  return change((store, commit) => {
    for (const key of keys) store.delete(key);
    commit();
  });
};
/** Removes what is stored under `key`, and with it the version of another tab, if there is one. */
export const removeKey = (key: string): Promise<void> => removeKeys([key, asideOf(key)]);
/** Moves what is stored under `key` to `aside`, then stores `value` under `key`. */
export const replaceKey = (key: string, value: unknown, aside: string): Promise<void> =>
  change((store, commit) => {
    const old = store.get(key);
    old.onsuccess = () => {
      if (old.result !== undefined) store.put(old.result, aside);
      store.put(value, key);
      commit();
    };
  });
