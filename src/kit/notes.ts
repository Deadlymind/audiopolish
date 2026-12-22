// What a page leaves behind when it closes. The database answers later, and a page
// that is closing may not live to hear whether it has the words. localStorage is
// written at once, so a copy stays there until the database is known to have them.
// Only store.ts uses this, so nobody else has to think of it.
import { type Entries, isPlain } from "./keep";

/** One write of a page. The time tells which of two is the newer one. */
export type Write = { id: string; at: number; entries: Entries };
export type Note = { id: string; at: number; value?: unknown };
type Place = Pick<Storage, "getItem" | "setItem" | "removeItem" | "key" | "length">;

const prefix = "loadout.last.";
/** Larger notes would fill localStorage, which all parts of an app share. */
const most = 500_000;

/** JSON, but only of what comes back from it as it was. Files, dates and pictures do not. */
function plain(note: Note): string {
  let room = most;
  return JSON.stringify(note, function (this: Record<string, unknown>, key: string, value: unknown) {
    const part = this[key];
    const strange =
      (typeof part === "object" && part !== null && !isPlain(part)) || (typeof part === "number" && !Number.isFinite(part)) || (part === undefined && Array.isArray(this));
    // A large project is given up at its first long text, not after all of it has been packed.
    room -= typeof value === "string" ? value.length : 1;
    if (strange || room < 0) throw new Error("This is no note.");
    return value;
  });
}

export class Notes {
  private readonly place: () => Place;

  /** `place` may throw: some browsers refuse even the question for localStorage. */
  constructor(place: () => Place) {
    this.place = place;
  }

  read(key: string): Note | undefined {
    try {
      const note = JSON.parse(this.place().getItem(prefix + key) ?? "null") as Note | null;
      return note?.id ? note : undefined;
    } catch {
      return undefined;
    }
  }

  /** Notes all entries or none, since half of what belongs together is worse than what was there before. */
  write({ id, at, entries }: Write): boolean {
    try {
      const texts = entries.map(([key, value]) => [prefix + key, plain({ id, at, value })] as const);
      if (texts.reduce((sum, [, text]) => sum + text.length, 0) > most) throw new Error("There is too much to note.");
      for (const [name, text] of texts) this.place().setItem(name, text);
      return true;
    } catch {
      // An older note must not win over what is being written now.
      this.done({ id, at, entries });
      return false;
    }
  }

  /** The database has this write, so its notes can go, and older ones of the same keys with them. */
  done({ id, at, entries }: Write): void {
    try {
      const place = this.place();
      for (const [key] of entries) {
        const note = this.read(key);
        if (!note || note.id === id || note.at < at) place.removeItem(prefix + key);
      }
    } catch {
      // Nothing can be stored here, so nothing is.
    }
  }

  /** Everything that pages have left behind. */
  all(): [key: string, note: Note][] {
    try {
      const place = this.place();
      const names = Array.from({ length: place.length }, (_, index) => place.key(index) ?? "");
      return names.flatMap((name) => {
        const key = name.slice(prefix.length);
        const note = name.startsWith(prefix) ? this.read(key) : undefined;
        return note ? [[key, note] as [string, Note]] : [];
      });
    } catch {
      return [];
    }
  }
}
