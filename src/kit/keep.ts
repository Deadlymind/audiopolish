// The rules for keeping work in progress, without React and without a browser,
// so that they can be tested. draft.ts connects them to a page.
//
// - A change is written after a short pause, and after five seconds at the latest.
// - A page that goes away writes what is still waiting. One without changes writes nothing,
//   not even the draft it has just been given: another tab may have a newer one by now.
// - Reading the stored draft takes a moment. It wins over what a person changes in that moment,
//   and the change is offered as the other version. Without a stored draft the change simply stays.
//   If the page goes away before the draft was read, the change waits beside it for the next visit.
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

/** Without a value the key is removed. */
export type Entries = readonly (readonly [key: string, value: unknown])[];

export type Shelf = {
  read: (key: string) => Promise<unknown>;
  /** Writes all entries, or none. It has to hold even if the page closes right after the call. */
  write: (entries: Entries) => Promise<unknown>;
  /** Moves what is stored under `key` to `aside`, then writes `value` under `key`. */
  replace: (key: string, value: unknown, aside: string) => Promise<unknown>;
};

export type News = { savedAt?: number | null; pending?: boolean; refused?: boolean };

export const asideOf = (name: string): string => `${name}~other`;
/** What a person changed before the stored draft had been read, when the page went away in that moment. */
export const earlyOf = (name: string): string => `${name}~early`;

export const isPlain = (one: unknown): one is Record<string, unknown> => typeof one === "object" && one !== null && (Array.isArray(one) || Object.getPrototypeOf(one) === Object.prototype);
/** Some pages build a new object with the same contents on every render. That is no change. With `deep` it looks all the way down. */
const same = (a: unknown, b: unknown, deep = false): boolean => {
  if (Object.is(a, b)) return true;
  if (!isPlain(a) || !isPlain(b) || Array.isArray(a) !== Array.isArray(b)) return false;
  const keys = Object.keys(a);
  return keys.length === Object.keys(b).length && keys.every((key) => key in b && (deep ? same(a[key], b[key], true) : Object.is(a[key], b[key])));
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
  /** The stored draft this page has been given, until something else is written. */
  private given: T | null = null;
  /** What the page showed before anybody touched it, while the stored draft is still being read. */
  private start: T | null = null;
  private touched = false;
  /** What a person has made of it in that time. */
  private early: T | null = null;
  /** The change that waits is known to come from a person. */
  private hand = false;
  /** This place cannot even be read. */
  private refuses = false;
  /** The page went away for a while before the stored draft was read. */
  private away = false;
  private readonly options: Options;
  private readonly now: () => number;

  constructor(options: Options) {
    this.options = options;
    this.now = options.now ?? Date.now;
  }

  /** What was kept: the newest version, and the one of another tab if there was one. */
  async open(): Promise<{ newest?: Kept<T>; other?: Kept<T> }> {
    const { name, version, shelf } = this.options;
    const fitting = (one: unknown) => (one && (one as Kept<T>).version === version ? (one as Kept<T>) : undefined);
    try {
      const [first, second, third] = await Promise.all([shelf.read(name), shelf.read(asideOf(name)), shelf.read(earlyOf(name))]);
      const stored = fitting(first);
      const aside = fitting(second);
      // What this page has put there itself is still in its hands.
      const early = this.away ? undefined : fitting(third);
      let newest = stored ?? early;
      let other = stored && early && early.at > (aside?.at ?? 0) ? early : aside;
      if (newest && this.early !== null) {
        other = { version, at: this.now(), value: this.early, early: true };
        this.early = null;
      }
      if (other && (this.now() - other.at > asideFor || (other.asked ?? 0) >= offers)) other = undefined;
      if (other && (!newest || (!other.early && other.at > newest.at))) [newest, other] = [other, newest];
      const entries: [key: string, value: unknown][] = [];
      if (newest && newest !== stored) entries.push([name, { version, at: newest.at, value: newest.value }]);
      if (other) entries.push([asideOf(name), { version, at: other.at, value: other.value, asked: (other.asked ?? 0) + 1, early: other.early }]);
      else if (aside) entries.push([asideOf(name), undefined]);
      if (third !== undefined || this.away) entries.push([earlyOf(name), undefined]);
      // Should this fail, what was read still counts, and nothing was removed.
      if (entries.length) await shelf.write(entries).catch(() => undefined);
      this.given = newest?.value ?? null;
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
    const now = this.now();
    // Right after opening the page shows what it was given, and that is stored already.
    if (value === null || (this.given !== null && now <= this.openedAt + settling && same(value, this.given, true))) {
      if (this.since !== null) this.options.tell({ pending: false });
      this.since = null;
      return;
    }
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
      if (saved.byHand) announce?.(name);
      tell({ savedAt: saved.kept.at, pending: this.since !== null });
    } catch {
      tell({ refused: true, pending: false });
    }
  }

  /** The page goes away or to the back. There is no time to look at what is stored. */
  leave(): void {
    if (this.refuses) return;
    const { name, version, shelf, tell, announce } = this.options;
    // Nothing was stored before, so what was changed early is simply the work.
    if (this.early !== null && this.openedAt <= this.now()) this.change(this.early);
    const saved = this.take();
    if (!saved) {
      if (this.early === null) return;
      // The stored draft is not known yet, so nobody touches it: the next visit decides.
      this.away = true;
      shelf.write([[earlyOf(name), { version, at: this.now(), value: this.early, early: true }]]).catch(() => undefined);
      return;
    }
    shelf.write([[this.theirs ? asideOf(name) : name, saved.kept]]).then(
      () => tell({ savedAt: saved.kept.at, pending: this.since !== null }),
      () => tell({ refused: true, pending: false }),
    );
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
    const { name, shelf, tell } = this.options;
    clearTimeout(this.timer);
    this.since = null;
    this.early = null;
    this.hand = false;
    this.theirs = false;
    await shelf.write([name, asideOf(name), earlyOf(name)].map((key) => [key, undefined])).catch(() => undefined);
    tell({ savedAt: null, pending: false });
  }

  private byHand = (): boolean => this.hand || (this.since ?? 0) > this.openedAt + settling;

  /** The change that waits, ready to be written. */
  private take(): { kept: Kept<T>; byHand: boolean } | undefined {
    clearTimeout(this.timer);
    if (this.value === null || this.since === null) return undefined;
    const byHand = this.byHand();
    this.since = null;
    this.hand = false;
    this.given = null;
    return { kept: { version: this.options.version, at: this.now(), value: this.value }, byHand };
  }
}
