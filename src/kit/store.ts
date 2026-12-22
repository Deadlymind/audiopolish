// A small key and value store on this device. It holds files and pictures as
// well as text, which localStorage cannot.
const database = "loadout";
const table = "drafts";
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
export const writeKey = (key: string, value: unknown): Promise<IDBValidKey> => ask("readwrite", (store) => store.put(value, key));
export const removeKey = (key: string): Promise<undefined> => ask("readwrite", (store) => store.delete(key));
