// The rules for keeping work in progress, without React and without a browser,
// so that they can be tested. draft.ts connects them to a page.
//
// - A change is written after a short pause, and after five seconds at the latest.
// - A page that goes away writes what is still waiting. One without changes writes nothing.
//   It also leaves a copy in the pocket, because the browser may close before the shelf has it.
// - Reading the stored draft takes a moment. It wins over what a person changes in that moment,
//   and the change is offered as the other version. Without a stored draft the change simply stays.
// - The same app may be open in two tabs with different work. The later one counts, and
//   the other one is put aside instead of being overwritten. The next three visits offer it.

export type Kept<T> = {
  version: number;
  at: number;
  value: T;
  /** On how many visits this version was offered as the other one. */
  asked?: number;
  /** A person changed this before the stored draft had been read. */
  early?: boolean;
};

/** A small place that is written at once, for a page that is closing. It may refuse what is too large or no plain text. */
export type Pocket = {
  read: (name: string) => unknown;
  write: (name: string, copy: { at: number }) => void;
  /** With `at` only the copy of that moment is removed. */
  remove: (name: string, at?: number) => void;
};

export type Shelf = {
  read: (key: string) => Promise<unknown>;
  /** Writes all entries, or none. It has to begin before it returns: the page may be closing. */
  write: (entries: readonly (readonly [key: string, value: unknown])[]) => Promise<unknown>;
  /** Moves what is stored under `key` to `aside`, then writes `value` under `key`. */
  replace: (key: string, value: unknown, aside: string) => Promise<unknown>;
  remove: (keys: readonly string[]) => Promise<unknown>;
};

export type News = { savedAt?: number | null; pending?: boolean; refused?: boolean };

export const asideOf = (name: string): string => `${name}~other`;

export const isPlain = (one: unknown): one is Record<string, unknown> => typeof one === "object" && one !== null && (Array.isArray(one) || Object.getPrototypeOf(one) === Object.prototype);
/** Some pages build a new object with the same contents on every render. That is no change. */
const same = (a: unknown, b: unknown): boolean => {
  if (Object.is(a, b)) return true;
  if (!isPlain(a) || !isPlain(b) || Array.isArray(a) !== Array.isArray(b)) return false;
  const keys = Object.keys(a);
  return keys.length === Object.keys(b).length && keys.every((key) => key in b && Object.is(a[key], b[key]));
};

const longest = 5_000;
/** Changes this soon after opening come from the app itself, not from a person. */
const settling = 1_000;
const asideFor = 14 * 86_400_000;
const offers = 3;

type Options = {
  name: string;
  version: number;
  wait: number;
  shelf: Shelf;
  pocket?: Pocket;
  /** What the page shows: when it was saved, whether a change waits, whether storing works. */
  tell: (news: News) => void;
  /** Lets other tabs know that a person changed this draft here. */
  announce?: (name: string) => void;
  now?: () => number;
};

export class Keeper<T> {
  private value: T | null = null;
  /** When the oldest change was made that is not written yet. */
  private since: number | null = null;
  private timer: ReturnType<typeof setTimeout> | undefined;
  private openedAt = Number.POSITIVE_INFINITY;
  /** Another tab has saved its own changes since this one last did. */
  private theirs = false;
  /** What the page showed before anybody touched it, while the stored draft is still being read. */
  private start: T | null = null;
  private touched = false;
  /** What a person has made of it in that time. */
  private early: T | null = null;
  /** The change that waits is known to come from a person. */
  private hand = false;
  /** This place cannot even be read. */
  private refuses = false;
  /** When this page left a copy in the pocket. */
  private copied: number | undefined;
  /** When its newest version was made. */
  private made = 0;
  private readonly options: Options;
  private readonly now: () => number;

  constructor(options: Options) {
    this.options = options;
    this.now = options.now ?? Date.now;
  }

  /** What was kept: the newest version, and the one of another tab if there was one. */
  async open(): Promise<{ newest?: Kept<T>; other?: Kept<T> }> {
    const { name, version, shelf, pocket } = this.options;
    const fitting = (one: unknown) => (one && (one as Kept<T>).version === version ? (one as Kept<T> & { beside?: boolean }) : undefined);
    try {
      const copy = fitting(pocket?.read(name));
      const [first, second] = await Promise.all([shelf.read(name), shelf.read(asideOf(name))]);
      const stored = fitting(first);
      const aside = fitting(second);
      let newest: Kept<T> | undefined = stored;
      let other: Kept<T> | undefined = aside;
      // A copy that the shelf does not have: a page closed before it was stored.
      if (copy && copy.at !== stored?.at && copy.at !== aside?.at) {
        if (!newest || (!copy.early && !copy.beside && copy.at > newest.at)) newest = copy;
        else if (!other || copy.at > other.at) other = copy;
      }
      if (newest && this.early !== null) {
        other = { version, at: this.now(), value: this.early, early: true };
        this.early = null;
      }
      if (other && (this.now() - other.at > asideFor || (other.asked ?? 0) >= offers)) other = undefined;
      if (other && (!newest || (!other.early && other.at > newest.at))) [newest, other] = [other, newest];
      const entries: [key: string, value: unknown][] = [];
      if (newest && newest !== stored) entries.push([name, { version, at: newest.at, value: newest.value }]);
      if (other) entries.push([asideOf(name), { version, at: other.at, value: other.value, asked: (other.asked ?? 0) + 1, early: other.early }]);
      try {
        if (entries.length) await shelf.write(entries);
        if (aside && !other) await shelf.remove([asideOf(name)]);
        if (copy) pocket?.remove(name, copy.at);
      } catch {
        // What was read still counts, and nothing was removed.
      }
      return { newest, other };
    } catch (error) {
      this.refuses = true;
      throw error;
    } finally {
      this.openedAt = this.now();
    }
  }

  /** A person does something on the page. */
  touch(): void {
    this.touched = true;
  }

  /** The newest value, or null when there is nothing worth keeping. `opened` is false while the page waits for the stored draft. */
  change(value: T | null, opened = true): void {
    if (!opened) {
      if (this.touched) this.early = same(value, this.start) ? null : value;
      else this.start = value;
      return;
    }
    if (this.early !== null) this.hand = true;
    this.early = null;
    if (value !== null && same(value, this.value)) return;
    clearTimeout(this.timer);
    this.value = value;
    if (value === null) {
      if (this.since !== null) this.options.tell({ pending: false });
      this.since = null;
      return;
    }
    const now = this.now();
    if (this.since === null) {
      this.since = now;
      if (this.byHand()) this.options.tell({ pending: true });
    }
    this.timer = setTimeout(() => void this.write(), Math.max(0, Math.min(this.options.wait, this.since + longest - now)));
  }

  /** Another tab has saved this draft. */
  heard(name: string): void {
    if (name === this.options.name) this.theirs = true;
  }

  async write(): Promise<void> {
    const saved = this.take();
    if (!saved) return;
    const { name, shelf, tell, announce } = this.options;
    const { theirs } = this;
    this.theirs = false;
    try {
      await (theirs ? shelf.replace(name, saved.kept, asideOf(name)) : shelf.write([[name, saved.kept]]));
      this.stored(saved.kept.at);
      if (saved.byHand) announce?.(name);
      tell({ savedAt: saved.kept.at, pending: this.since !== null });
    } catch {
      tell({ refused: true, pending: false });
    }
  }

  /** The page goes away or to the back. There is no time to look at what is stored. */
  leave(): void {
    const saved = this.take();
    const { name, version, shelf, tell, announce } = this.options;
    if (!saved) {
      // The stored draft is not known yet, so nobody touches it: the next visit decides.
      if (this.early !== null) this.copy({ version, at: this.stamp(), value: this.early, early: true });
      return;
    }
    shelf.write([[this.theirs ? asideOf(name) : name, saved.kept]]).then(
      () => {
        this.stored(saved.kept.at);
        tell({ savedAt: saved.kept.at, pending: this.since !== null });
      },
      () => tell({ refused: true, pending: false }),
    );
    this.copy(this.theirs ? { ...saved.kept, beside: true } : saved.kept);
    if (saved.byHand && !this.theirs) announce?.(name);
  }

  /** Goes on with the other version. What was current is put aside and handed back. */
  async swap(other: Kept<T>): Promise<Kept<T> | undefined> {
    const { name, shelf } = this.options;
    const current = this.take()?.kept ?? ((await shelf.read(name)) as Kept<T> | undefined);
    this.theirs = false;
    const next = { version: other.version, at: this.now(), value: other.value };
    // Someone who has chosen between two tabs is asked only once more, and not again about a change of a moment.
    const asked = other.early ? offers : offers - 1;
    await shelf.write(current ? [[name, next], [asideOf(name), { ...current, at: next.at - 1, asked }]] : [[name, next]]);
    return current;
  }

  async forget(): Promise<void> {
    clearTimeout(this.timer);
    this.since = null;
    this.early = null;
    this.hand = false;
    this.theirs = false;
    this.copied = undefined;
    this.options.pocket?.remove(this.options.name);
    await this.options.shelf.remove([this.options.name, asideOf(this.options.name)]).catch(() => undefined);
    this.options.tell({ savedAt: null, pending: false });
  }

  private byHand = (): boolean => this.hand || (this.since ?? 0) > this.openedAt + settling;

  /** No two versions of a page carry the same time, or one would be taken for the other. */
  private stamp(): number {
    this.made = Math.max(this.now(), this.made + 1);
    return this.made;
  }

  private copy(copy: Kept<T> & { beside?: boolean }): void {
    if (this.refuses) return;
    this.copied = copy.at;
    this.options.pocket?.write(this.options.name, copy);
  }

  /** The shelf has everything up to `at`. An older copy in the pocket is not needed any more. */
  private stored(at: number): void {
    if (this.copied === undefined || this.copied > at) return;
    this.options.pocket?.remove(this.options.name, this.copied);
    this.copied = undefined;
  }

  /** The change that waits, ready to be written. */
  private take(): { kept: Kept<T>; byHand: boolean } | undefined {
    clearTimeout(this.timer);
    if (this.value === null || this.since === null) return undefined;
    const byHand = this.byHand();
    this.since = null;
    this.hand = false;
    return { kept: { version: this.options.version, at: this.stamp(), value: this.value }, byHand };
  }
}
