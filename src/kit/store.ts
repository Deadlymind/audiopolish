// A small key and value store on this device. It holds files and pictures as
// well as text, which localStorage cannot. What is still being written when a page
// closes is noted in localStorage (notes.ts), and is put in place on the next visit.
import { asideOf, type Entries, earlyOf } from "./keep";
import { Notes, type Write } from "./notes";

const database = "loadout";
const table = "drafts";
const notes = new Notes(() => localStorage);
/** How long the storage may take to open. */
const patience = 15_000;

/** What the database has not confirmed yet, the oldest first. */
const running = new Set<Write>();
/** The page is closing or in the background, where the browser may end it at any time. */
let leaving = false;
if (typeof window !== "undefined") {
  const leave = () => {
    leaving = true;
    for (const write of running) notes.write(write);
  };
  const turn = () => {
    if (document.visibilityState === "hidden") leave();
    else leaving = false;
  };
  // In the capture phase: whoever saves something at this moment finds `leaving` set already.
  window.addEventListener("pagehide", leave, true);
  window.addEventListener("pageshow", turn, true);
  document.addEventListener("visibilitychange", turn, true);
}

let opening: Promise<IDBDatabase> | undefined;
let settling: Promise<void> | undefined;

function open(): Promise<IDBDatabase> {
  opening ??= new Promise((resolve, reject) => {
    const request = indexedDB.open(database, 1);
    // Some browsers never answer. Then the page has to go on without the storage, and to say so.
    setTimeout(() => reject(new Error("The storage on this device does not answer.")), patience);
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

function run<T>(db: IDBDatabase, mode: IDBTransactionMode, work: (store: IDBObjectStore, commit: () => void) => IDBRequest<T> | undefined): Promise<T | undefined> {
  return new Promise((resolve, reject) => {
    const transaction = db.transaction(table, mode);
    transaction.onerror = () => reject(transaction.error);
    transaction.onabort = () => reject(transaction.error);
    try {
      // Without `commit` the browser waits for the page before it stores anything, and a page that is closing never answers.
      const request = work(transaction.objectStore(table), () => transaction.commit?.());
      transaction.oncomplete = () => resolve(request?.result);
    } catch (error) {
      // Something in it cannot be stored. What went in before it is taken back.
      reject(error);
      transaction.abort();
    }
  });
}

function put(store: IDBObjectStore, entries: Entries): void {
  for (const [key, value] of entries) {
    if (value === undefined) store.delete(key);
    else store.put(value, key);
  }
}

/** Puts in place what closed pages have left behind, unless another tab was quicker. */
async function settle(db: IDBDatabase, left: ReturnType<Notes["all"]>): Promise<void> {
  await run(db, "readwrite", (store, commit) => {
    const turn = store.count();
    turn.onsuccess = () => {
      put(
        store,
        left.filter(([key, note]) => notes.read(key)?.id === note.id).map(([key, note]) => [key, note.value]),
      );
      commit();
    };
    return undefined;
  });
  for (const [key, { id, at }] of left) notes.done({ id, at, entries: [[key, undefined]] });
}

/** Everything goes through here, so that reads and writes keep the order in which they were asked for. */
async function ready(): Promise<IDBDatabase> {
  const db = await open();
  // A page that is leaving has no time for what others have left behind.
  if (!settling && !leaving) {
    const mine = new Set([...running].map((write) => write.id));
    const left = notes.all().filter(([, note]) => !mine.has(note.id));
    if (left.length)
      settling = settle(db, left)
        // No room, for example. The notes stay where they are, and whoever reads looks at them too.
        .catch(() => undefined)
        .finally(() => {
          settling = undefined;
        });
  }
  await settling;
  return db;
}

export async function readKey<T>(key: string): Promise<T | undefined> {
  const db = await ready();
  const stored = await run<T>(db, "readonly", (store) => store.get(key) as IDBRequest<T>);
  const left = notes.read(key);
  return left ? (left.value as T | undefined) : stored;
}

/** Stores all entries, or nothing. A key without a value is removed. */
export async function writeKeys(entries: Entries): Promise<void> {
  const write: Write = { id: `${Date.now()}-${Math.random()}`, at: Date.now(), entries };
  running.add(write);
  if (leaving) notes.write(write);
  try {
    const db = await ready();
    await run(db, "readwrite", (store, commit) => {
      put(store, entries);
      commit();
      return undefined;
    });
    notes.done(write);
  } finally {
    running.delete(write);
  }
}
export const writeKey = (key: string, value: unknown): Promise<void> => writeKeys([[key, value]]);
/** Removes what is stored under these keys, also what was typed there before a stored draft had been read. */
export const removeKeys = (keys: readonly string[]): Promise<void> => writeKeys(keys.flatMap((key) => [key, earlyOf(key)]).map((key) => [key, undefined]));
/** Removes what is stored under `key`, and with it the version of another tab, if there is one. */
export const removeKey = (key: string): Promise<void> => removeKeys([key, asideOf(key)]);

/** Moves what is stored under `key` to `aside`, then stores `value` under `key`. */
export async function replaceKey(key: string, value: unknown, aside: string): Promise<void> {
  const at = Date.now();
  const db = await ready();
  await run(db, "readwrite", (store, commit) => {
    const old = store.get(key);
    old.onsuccess = () => {
      const left = notes.read(key);
      const former = left ? left.value : old.result;
      put(store, former === undefined ? [[key, value]] : [[key, value], [aside, former]]);
      commit();
    };
    return undefined;
  });
  notes.done({ id: "", at, entries: [[key, value], [aside, undefined]] });
}
