import { readdirSync } from "node:fs";
import { afterEach, describe, expect, it, vi } from "vitest";
import { isTranslated, plural, setDictionary, t, wordFor } from "../i18n";
import { answers, appOf, apps, besidesOf, groups, kindsOf, originOf, takersOf } from "./apps";
import { fromClassic, markOf } from "./classic";
import { everyKey } from "./commands";
import { callWords, languageOf, spoken } from "./early";
import { readLetter, readTicket } from "./handoff";
import { amend, back, begin, change, forward } from "./history";
import { said } from "./i18n";
import { accepts } from "./intake";
import { Keeper, type News, type Shelf } from "./keep";
import { matches, printed, type Stroke } from "./keys";
import { Notes } from "./notes";
import { fileName, readableSize } from "./save";
import { find } from "./search";
import { overlap, type Sign, sizeFor } from "./whole";

const stroke = (key: string, held: Partial<Stroke> = {}): Stroke => ({ key, ctrlKey: false, metaKey: false, shiftKey: false, altKey: false, ...held });

describe("the list of apps", () => {
  it("has 47 apps, each with its own id and a known group", () => {
    expect(apps).toHaveLength(47);
    expect(new Set(apps.map((app) => app.id)).size).toBe(47);
    for (const app of apps) {
      expect(groups[app.group], app.id).toBeTruthy();
      expect(app.at, app.id).toMatch(/^\/([\w-]+\/)*$/);
    }
  });

  it("suggests three other apps next to each one", () => {
    for (const app of apps) {
      const beside = besidesOf(app.id);
      expect(new Set(beside).size, app.id).toBe(3);
      expect(beside, app.id).not.toContain(app);
    }
  });

  it("knows what a file is by its name first, then by its type", () => {
    expect(kindsOf({ name: "Photo.JPG", type: "" })).toEqual(["image"]);
    expect(kindsOf({ name: "logo.svg", type: "image/svg+xml" })).toEqual(["svg"]);
    expect(kindsOf({ name: "ride.geojson", type: "" })).toEqual(["json", "track"]);
    expect(kindsOf({ name: "blob", type: "application/pdf" })).toEqual(["pdf"]);
    expect(kindsOf({ name: "setup.exe", type: "application/x-msdownload" })).toEqual([]);
  });

  it("offers the other apps that take a file, never the app itself", () => {
    const takers = takersOf({ name: "shot.png", type: "image/png" }, "shotframe").map(({ app }) => app.id);
    expect(takers).toContain("imagepress");
    expect(takers).not.toContain("shotframe");
    expect(takersOf({ name: "x.glb", type: "" }).map(({ app }) => app.id)).toEqual(["scenestage"]);
  });

  it("does not offer an app that reads only some files of a kind, unless it can read this one", () => {
    const takers = (name: string) => takersOf({ name, type: "" }).map(({ app }) => app.id);
    expect(takers("hours.csv")).toContain("invoicecraft");
    expect(takers("hours.xlsx")).not.toContain("invoicecraft");
    expect(takers("hours.xlsx")).toContain("cleansheet");
  });

  it("sends files only to apps that can take them", () => {
    const [codes, trace] = ["qrstudio", "charttrace"].map((id) => appOf(id));
    if (!codes || !trace) throw new Error("an app is missing");
    expect([answers(codes, "shotframe.deadlymind.com"), answers(trace, "formforge.localhost")]).toEqual([true, true]);
  });

  it("finds the other apps next to a local preview, and online otherwise", () => {
    const pdf = appOf("pdfkit");
    if (!pdf) throw new Error("pdfkit is missing");
    expect(originOf(pdf, { protocol: "https:", hostname: "shotframe.deadlymind.com", port: "" })).toBe("https://pdfkit.deadlymind.com");
    expect(originOf(pdf, { protocol: "http:", hostname: "shotframe.localhost", port: "4100" })).toBe("http://pdfkit.localhost:4100");
  });
});

describe("handing files over", () => {
  const token = "0b6e1c1e-7a40-4e7c-9a53-3c1c5a0c2f11";
  it("reads a ticket only when the sender is a Loadout app and the token is whole", () => {
    expect(readTicket(`?receive=shotframe.${token}`)?.from.name).toBe("ShotFrame");
    expect(readTicket(`?receive=evil.${token}`)).toBeUndefined();
    expect(readTicket("?receive=shotframe.short")).toBeUndefined();
    expect(readTicket("")).toBeUndefined();
  });
  it("ignores messages with another token or with something that is not a file", () => {
    const file = new File(["a"], "a.txt");
    expect(readLetter({ loadout: "files", token, files: [file] }, token)).toEqual({ loadout: "files", token, files: [file] });
    expect(readLetter({ loadout: "files", token: "other", files: [file] }, token)).toBeUndefined();
    expect(readLetter({ loadout: "files", token, files: ["text"] }, token)).toBeUndefined();
    expect(readLetter("ready", token)).toBeUndefined();
    expect(readLetter(null, token)).toBeUndefined();
  });
});

describe("the list of shortcuts", () => {
  const run = () => undefined;
  it("prints keys that do nothing right now, but no key twice", () => {
    const list = everyKey([
      { id: "play", title: "Play", keys: "space", run, when: false },
      { id: "pause", title: "Pause", keys: "space", run },
      { id: "delete", title: "Delete the mark", keys: ["delete", "backspace"], run, when: false },
      { id: "remove", title: "Delete the page", keys: "delete", run, when: false },
      { id: "delete", title: "Delete everything", keys: "mod+delete", run, when: false },
      { id: "find", title: "Find", keys: "f", run },
      { id: "frame", title: "Move the frame", keys: "left" },
      { id: "previous", title: "Previous shot", keys: "left", run, when: false },
    ]);
    expect(list.map(({ title }) => title)).toEqual(["Pause", "Delete the mark", "Find", "Move the frame", "Previous shot"]);
  });
});

describe("undo and redo", () => {
  it("goes back and forward, and a new change drops what was undone", () => {
    let line = change(change(begin(1), 2, 0), 3, 5000);
    line = back(line);
    expect(line.now).toBe(2);
    expect(forward(line).now).toBe(3);
    line = change(line, 9, 9000);
    expect(line.future).toEqual([]);
    expect(back(back(line)).now).toBe(1);
    expect(back(back(back(line))).now).toBe(1);
  });
  it("joins a drag into one step, and starts a new one after a pause", () => {
    let line = begin(0);
    for (let step = 1; step <= 5; step += 1) line = change(line, step, step * 100, "move");
    expect(line.past).toEqual([0]);
    line = change(line, 6, 5000, "move");
    expect(line.past).toEqual([0, 5]);
  });
  it("lets a part change without a step", () => {
    const line = back(change(change(begin(1), 2, 0), 3, 5000));
    const moved = amend(line, 20);
    expect([moved.now, moved.past, moved.future]).toEqual([20, [1], [3]]);
    expect(amend(line, 2)).toBe(line);
  });
  it("keeps a limited number of steps", () => {
    let line = begin(0);
    for (let step = 1; step <= 10; step += 1) line = change(line, step, step * 5000, undefined, 4);
    expect(line.past).toEqual([6, 7, 8, 9]);
  });
  it("can hold a value that is undefined", () => {
    const line = back(change(begin<number | undefined>(undefined), 1, 0));
    expect(line.now).toBeUndefined();
    expect(line.past).toEqual([]);
  });
});

describe("keys", () => {
  it("tells combinations apart", () => {
    expect(matches("mod+s", stroke("s", { ctrlKey: true }))).toBe(true);
    expect(matches("mod+s", stroke("S", { metaKey: true }))).toBe(true);
    expect(matches("mod+s", stroke("s"))).toBe(false);
    expect(matches("mod+z", stroke("Z", { ctrlKey: true, shiftKey: true }))).toBe(false);
    expect(matches("mod+shift+z", stroke("Z", { ctrlKey: true, shiftKey: true }))).toBe(true);
    expect(matches("?", stroke("?", { shiftKey: true }))).toBe(true);
    expect(matches("space", stroke(" "))).toBe(true);
    expect(matches("alt+left", stroke("ArrowLeft", { altKey: true }))).toBe(true);
  });
  it("prints them the way the device calls them", () => {
    expect(printed("mod+shift+z", false)).toEqual(["Ctrl", "Shift", "Z"]);
    expect(printed("mod+shift+z", true)).toEqual(["⌘", "⇧", "Z"]);
    expect(printed("shift+pagedown", false)).toEqual(["Shift", "Page Down"]);
    expect(printed("f2", false)).toEqual(["F2"]);
  });
});

describe("work in progress", () => {
  const twoTabs = () => {
    vi.useFakeTimers({ now: 1_000_000 });
    const stored = new Map<string, unknown>();
    const shelf: Shelf = {
      read: async (key) => stored.get(key),
      write: async (entries) => {
        for (const [key, value] of entries) {
          if (value === undefined) stored.delete(key);
          else stored.set(key, value);
        }
      },
      replace: async (key, value, aside) => {
        if (stored.has(key)) stored.set(aside, stored.get(key));
        stored.set(key, value);
      },
    };
    const tabs: Keeper<string>[] = [];
    const tab = () => {
      const news: News[] = [];
      const keeper: Keeper<string> = new Keeper<string>({
        name: "editor",
        version: 1,
        wait: 700,
        shelf,
        tell: (one) => news.push(one),
        announce: (name) => tabs.filter((other) => other !== keeper).forEach((other) => other.heard(name)),
      });
      tabs.push(keeper);
      return { keeper, news };
    };
    const text = (key = "editor") => (stored.get(key) as { value: string } | undefined)?.value;
    /** Someone changes something at once, and the page is closed before its storage has answered. */
    const hurry = (value: string) => {
      const { read } = shelf;
      shelf.read = () => new Promise(() => undefined);
      const { keeper } = tab();
      void keeper.open();
      keeper.change("sample", false);
      keeper.touch();
      keeper.change(value, false);
      keeper.leave();
      shelf.read = read;
    };
    return { stored, tab, text, shelf, hurry };
  };
  afterEach(() => vi.useRealTimers());

  it("is written after a pause, and after five seconds at the latest", async () => {
    const { tab, text } = twoTabs();
    const { keeper, news } = tab();
    await keeper.open();
    await vi.advanceTimersByTimeAsync(2000);
    keeper.change("a");
    expect(news.at(-1)).toEqual({ pending: true });
    await vi.advanceTimersByTimeAsync(699);
    expect(text()).toBeUndefined();
    await vi.advanceTimersByTimeAsync(1);
    expect(text()).toBe("a");
    expect(news.at(-1)).toEqual({ savedAt: Date.now(), pending: false });
    for (let step = 1; step <= 12; step++) {
      keeper.change(`a${step}`);
      await vi.advanceTimersByTimeAsync(500);
    }
    expect(text()).toBe("a10");
  });
  it("is written at once when the page goes away, and only if something waits", async () => {
    const { stored, tab, text } = twoTabs();
    const { keeper } = tab();
    await keeper.open();
    keeper.change("typed just now");
    keeper.leave();
    expect(text()).toBe("typed just now");
    stored.clear();
    keeper.leave();
    keeper.change("typed just now");
    await vi.advanceTimersByTimeAsync(6000);
    expect(stored.size).toBe(0);
  });
  it("of two tabs is kept twice, and the next visit gets the newer one first", async () => {
    const { tab, text } = twoTabs();
    const [one, two] = [tab(), tab()];
    await one.keeper.open();
    await two.keeper.open();
    await vi.advanceTimersByTimeAsync(2000);
    one.keeper.change("first tab");
    await vi.advanceTimersByTimeAsync(1000);
    two.keeper.change("second tab");
    await vi.advanceTimersByTimeAsync(1000);
    expect([text(), text("editor~other")]).toEqual(["second tab", "first tab"]);
    // The first tab is closed with a change that nobody had time to write.
    one.keeper.change("first tab, later");
    one.keeper.leave();
    expect([text(), text("editor~other")]).toEqual(["second tab", "first tab, later"]);
    const next = tab();
    await vi.advanceTimersByTimeAsync(1000);
    const { newest, other } = await next.keeper.open();
    expect([newest?.value, other?.value]).toEqual(["first tab, later", "second tab"]);
    expect([text(), text("editor~other")]).toEqual(["first tab, later", "second tab"]);
    // There and back again.
    const current = other && (await next.keeper.swap(other));
    expect([current?.value, text(), text("editor~other")]).toEqual(["first tab, later", "second tab", "first tab, later"]);
    await next.keeper.forget();
    expect([text(), text("editor~other")]).toEqual([undefined, undefined]);
  });
  it("of an older shape is left alone, and the other tab's version goes after two weeks", async () => {
    const { stored, tab } = twoTabs();
    stored.set("editor", { version: 0, at: Date.now(), value: "old shape" });
    expect(await tab().keeper.open()).toEqual({});
    stored.set("editor", { version: 1, at: Date.now(), value: "mine" });
    stored.set("editor~other", { version: 1, at: Date.now() - 15 * 86_400_000, value: "long ago" });
    expect((await tab().keeper.open()).other).toBeUndefined();
    expect(stored.has("editor~other")).toBe(false);
  });
  it("of the other tab is offered on three visits, and only once more after a choice", async () => {
    const { stored, tab, text } = twoTabs();
    const visit = async () => (await tab().keeper.open()).other?.value;
    stored.set("editor", { version: 1, at: Date.now(), value: "mine" });
    stored.set("editor~other", { version: 1, at: Date.now() - 1000, value: "theirs" });
    expect([await visit(), await visit(), await visit(), await visit()]).toEqual(["theirs", "theirs", "theirs", undefined]);
    expect([text(), stored.has("editor~other")]).toEqual(["mine", false]);

    stored.set("editor~other", { version: 1, at: Date.now() - 1000, value: "theirs" });
    const { keeper } = tab();
    const { other } = await keeper.open();
    if (other) await keeper.swap(other);
    expect([text(), await visit(), await visit()]).toEqual(["theirs", "mine", undefined]);
  });
  it("that a person began before the stored draft was read is kept when the page closes", async () => {
    const { stored, tab, text, hurry } = twoTabs();
    hurry("typed at once");
    expect([text(), text("editor~early")]).toEqual([undefined, "typed at once"]);
    await vi.advanceTimersByTimeAsync(3000);
    const { newest, other } = await tab().keeper.open();
    expect([newest?.value, other]).toEqual(["typed at once", undefined]);
    expect([text(), stored.size]).toEqual(["typed at once", 1]);
  });
  it("that a person began goes on when the page was only in the background for a moment", async () => {
    const { stored, tab, text, shelf } = twoTabs();
    const read = shelf.read;
    shelf.read = async (key) => {
      await new Promise((done) => setTimeout(done, 100));
      return read(key);
    };
    const { keeper } = tab();
    const opening = keeper.open();
    keeper.touch();
    keeper.change("typed", false);
    keeper.leave();
    await vi.advanceTimersByTimeAsync(100);
    expect(await opening).toEqual({});
    // It leaves again before the page has shown anything new.
    keeper.leave();
    expect([text(), stored.size]).toEqual(["typed", 1]);
    keeper.change("typed on", true);
    await vi.advanceTimersByTimeAsync(700);
    expect([text(), stored.size]).toEqual(["typed on", 1]);
  });
  it("that the page changed by itself at the start is nobody's work", async () => {
    const { stored, tab } = twoTabs();
    const { keeper } = tab();
    void keeper.open();
    keeper.change("sample", false);
    keeper.change("sample in French", false);
    keeper.leave();
    keeper.touch();
    keeper.change("sample in French", false);
    keeper.leave();
    expect(stored.size).toBe(0);
  });
  it("that was stored wins over what was typed before it came, and that is offered", async () => {
    const { stored, tab, text } = twoTabs();
    stored.set("editor", { version: 1, at: Date.now() - 1000, value: "saved work" });
    const { keeper } = tab();
    const opening = keeper.open();
    keeper.change("", false);
    keeper.touch();
    keeper.change("typed early", false);
    const { newest, other } = await opening;
    expect([newest?.value, other?.value, other?.early]).toEqual(["saved work", "typed early", true]);
    // Left alone, it is offered on the next visit too. After a choice it is not.
    const again = await tab().keeper.open();
    expect([again.newest?.value, again.other?.value, again.other?.early]).toEqual(["saved work", "typed early", true]);
    const next = tab();
    const { other: last } = await next.keeper.open();
    const current = last && (await next.keeper.swap(last));
    expect([current?.value, text()]).toEqual(["saved work", "typed early"]);
    expect((await tab().keeper.open()).other).toBeUndefined();
  });
  it("that was changed before a former page could read the stored draft is offered, too", async () => {
    const { stored, tab, text, hurry } = twoTabs();
    stored.set("editor", { version: 1, at: Date.now() - 1000, value: "saved work" });
    stored.set("editor~other", { version: 1, at: Date.now() - 2000, value: "older" });
    hurry("typed early");
    expect(text()).toBe("saved work");
    const { newest, other } = await tab().keeper.open();
    expect([newest?.value, other?.value, other?.early]).toEqual(["saved work", "typed early", true]);
    expect([...stored.keys()].sort()).toEqual(["editor", "editor~other"]);
  });
  it("is left alone where this device cannot even be asked for it", async () => {
    const { stored, tab, shelf } = twoTabs();
    shelf.read = async () => Promise.reject(new Error("private window"));
    const { keeper } = tab();
    const opening = keeper.open();
    keeper.touch();
    keeper.change("typed early", false);
    await expect(opening).rejects.toThrow("private window");
    keeper.leave();
    expect(stored.size).toBe(0);
  });
  it("that a page has just been given is not written again over a newer one", async () => {
    const { stored, tab, text } = twoTabs();
    const work = { version: 1, at: Date.now() - 1000, value: "first" };
    stored.set("editor", work);
    const { keeper } = tab();
    await keeper.open();
    // Another tab saves in this moment.
    stored.set("editor", { ...work, at: Date.now(), value: "newer" });
    keeper.change("first");
    keeper.leave();
    await vi.advanceTimersByTimeAsync(6000);
    expect(text()).toBe("newer");
    keeper.change("first, changed");
    await vi.advanceTimersByTimeAsync(700);
    expect(text()).toBe("first, changed");
  });
  it("is written again when the page has stored something else before it showed what it was given", async () => {
    const { shelf } = twoTabs();
    const draft = { pages: [{ words: ["one", "two"] }] };
    const wrote: unknown[] = [];
    shelf.read = async (key) => (key === "x" ? { version: 1, at: Date.now(), value: draft } : undefined);
    shelf.write = async (entries) => wrote.push(...entries.map(([, kept]) => (kept as { value: unknown }).value));
    const keeper = new Keeper<object>({ name: "x", version: 1, wait: 700, tell: () => undefined, shelf });
    await keeper.open();
    keeper.change(structuredClone(draft));
    await vi.advanceTimersByTimeAsync(100);
    expect(wrote).toEqual([]);
    // It takes a while to build the page, and shows its sample until then.
    const sample = { pages: [] };
    keeper.change(sample);
    await vi.advanceTimersByTimeAsync(700);
    keeper.change(structuredClone(draft));
    await vi.advanceTimersByTimeAsync(700);
    expect(wrote).toEqual([sample, draft]);
  });
  it("is not new just because the page built the same thing again", async () => {
    const { stored } = twoTabs();
    const wrote = vi.fn(async () => undefined);
    const files = [1, 2];
    const keeper = new Keeper<object>({ name: "x", version: 1, wait: 700, tell: () => undefined, shelf: { read: async () => undefined, write: wrote, replace: wrote } });
    await keeper.open();
    for (let render = 0; render < 5; render++) {
      keeper.change({ files, zoom: 2 });
      await vi.advanceTimersByTimeAsync(1000);
    }
    expect(wrote).toHaveBeenCalledTimes(1);
    expect(stored.size).toBe(0);
  });
});

describe("notes of a page that closes", () => {
  const place = (room = Number.POSITIVE_INFINITY) => {
    const kept = new Map<string, string>();
    const storage = {
      get length() {
        return kept.size;
      },
      key: (index: number) => [...kept.keys()][index] ?? null,
      getItem: (name: string) => kept.get(name) ?? null,
      setItem: (name: string, text: string) => {
        if (text.length > room) throw new Error("full");
        kept.set(name, text);
      },
      removeItem: (name: string) => void kept.delete(name),
    };
    return { kept, notes: new Notes(() => storage) };
  };

  it("come back as they were, and only plain things are noted", () => {
    const { kept, notes } = place();
    const value = { text: "ü 漢 \n", list: [1, null, { deep: true }], none: undefined };
    expect(notes.write({ id: "a", at: 5, entries: [["work", value]] })).toBe(true);
    expect(notes.read("work")).toEqual({ id: "a", at: 5, value });
    for (const strange of [new Date(0), new Blob(["x"]), new Map([[1, 2]]), new Uint8Array(3), [undefined], Number.NaN, BigInt(3), "x".repeat(500_001), Array.from({ length: 3 }, () => "x".repeat(200_000))])
      expect([notes.write({ id: "b", at: 6, entries: [["other", { strange }]] }), kept.size]).toEqual([false, 1]);
  });
  it("are made for all that belongs together, or for nothing", () => {
    const { kept, notes } = place(60);
    notes.write({ id: "a", at: 5, entries: [["names", "old"]] });
    notes.write({ id: "x", at: 9, entries: [["later", "newer than all"]] });
    // The second one does not fit any more. What was noted before is older than this and must not win over it.
    const entries = [["names", "new"], ["later", "not newer"], ["work", "x".repeat(60)]] as const;
    expect(notes.write({ id: "b", at: 7, entries })).toBe(false);
    expect([...kept.keys()]).toEqual([]);
    notes.write({ id: "x", at: 9, entries: [["later", "newer than all"]] });
    expect(notes.write({ id: "b", at: 7, entries: [["later", new Blob([])]] })).toBe(false);
    expect(notes.read("later")?.value).toBe("newer than all");
  });
  it("go when the database has the same or something newer, and stay when it does not", () => {
    const { notes } = place();
    const first = { id: "a", at: 5, entries: [["work", "one"]] } as const;
    const second = { id: "b", at: 5, entries: [["work", "two"]] } as const;
    notes.write(first);
    notes.write(second);
    notes.done(first);
    expect(notes.all()).toEqual([["work", { id: "b", at: 5, value: "two" }]]);
    notes.done({ id: "c", at: 4, entries: [["work", "older"]] });
    expect(notes.all()).toHaveLength(1);
    notes.done({ id: "c", at: 6, entries: [["elsewhere", ""]] });
    expect(notes.all()).toHaveLength(1);
    notes.done({ id: "c", at: 6, entries: [["work", "newer"]] });
    expect(notes.all()).toEqual([]);
  });
  it("know that something was removed", () => {
    const { notes } = place();
    notes.write({ id: "a", at: 5, entries: [["work", undefined]] });
    expect(notes.all()).toEqual([["work", { id: "a", at: 5 }]]);
    expect("value" in (notes.read("work") ?? {})).toBe(false);
  });
  it("mind neither strangers in the same place nor a browser that has none", () => {
    const { kept, notes } = place();
    kept.set("theme", "dark").set("loadout.last.work", '{"version":1,"at":5,"value":"an older kit"}').set("loadout.last.broken", "{");
    expect([notes.all(), notes.read("work"), notes.read("broken")]).toEqual([[], undefined, undefined]);
    notes.done({ id: "a", at: 1, entries: [["work", ""], ["broken", ""]] });
    expect([...kept.keys()]).toEqual(["theme"]);
    const nowhere = new Notes(() => {
      throw new Error("blocked");
    });
    expect([nowhere.write({ id: "a", at: 1, entries: [["work", "x"]] }), nowhere.read("work"), nowhere.all()]).toEqual([false, undefined, []]);
  });
});

describe("the language of a visit", () => {
  const visits: [address: string, picked: string | null, asked: string[], language: string][] = [
    ["", null, ["en-US", "en"], "en"],
    ["", null, ["de-AT", "de", "en"], "de"],
    ["", null, ["sv-SE", "sv", "pt-PT", "en"], "pt"],
    ["", null, ["sv-SE", "en-GB", "fr"], "en"],
    ["", null, ["eo", "la"], "en"],
    ["", null, [], "en"],
    ["", null, ["ZH-tw"], "zh"],
    ["", "tr", ["de"], "tr"],
    ["", "en", ["de"], "en"],
    ["", "klingon", ["ur-PK"], "ur"],
    ["?lang=ar", "tr", ["de"], "ar"],
    ["?theme=dark&lang=en", "tr", ["de"], "en"],
    ["?lang=xx", "ko", ["de"], "ko"],
    ["?lang=a", null, ["ja"], "ja"],
  ];
  it("goes by the address, then by what was picked, then by the browser", () => {
    for (const [address, picked, asked, language] of visits) expect(languageOf(address, picked, asked), `${address} ${picked} ${asked}`).toBe(language);
  });

  // The script in the page is a copy of that rule, because it runs before any other code is there.
  const arrive = (address: string, picked: string | null | Error, asked: string[]) => {
    const html = { dir: "ltr", dataset: {} as Record<string, string> };
    const calls: string[] = [];
    const window: { wordsEarly?: { lang: string } } = {};
    const localStorage = {
      getItem: () => {
        if (picked instanceof Error) throw picked;
        return picked;
      },
    };
    const get = (from: string) => {
      calls.push(from);
      return Promise.resolve({ ok: true, json: () => ({}) });
    };
    new Function("document", "location", "localStorage", "navigator", "fetch", "setTimeout", "window", callWords)({ documentElement: html }, { search: address }, localStorage, { languages: asked }, get, () => 0, window);
    return { language: window.wordsEarly?.lang ?? "en", dir: html.dir, hidden: "arriving" in html.dataset, calls };
  };
  it("is the same in the page, before the scripts", () => {
    for (const [address, picked, asked, language] of visits) {
      expect(arrive(address, picked, asked), `${address} ${picked} ${asked}`).toEqual({
        language,
        dir: /ar|ur/.test(language) ? "rtl" : "ltr",
        hidden: language !== "en",
        calls: language === "en" ? [] : [`/locales/${language}.json?look=new`, `/kit/locales/${language}.json?look=new`],
      });
    }
  });
  it("needs no storage", () => {
    expect(arrive("", new Error("blocked"), ["nl"]).language).toBe("nl");
  });
  it("has words for every language, from the app and from the kit", () => {
    for (const folder of ["public/locales", "public/kit/locales"]) {
      const files = readdirSync(folder).map((name) => name.replace(".json", ""));
      expect(["en", ...files].sort(), folder).toEqual(spoken.split(" ").sort());
    }
  });
});

describe("files", () => {
  it("takes what a file field with the same list would take", () => {
    expect(accepts(".png,.jpg", { name: "A.PNG", type: "" })).toBe(true);
    expect(accepts("image/*", { name: "photo", type: "image/heic" })).toBe(true);
    expect(accepts(".csv", { name: "data.xlsx", type: "" })).toBe(false);
    expect(accepts("", { name: "anything", type: "" })).toBe(true);
  });
  it("makes names that every system can store", () => {
    expect(fileName('Q3: "plan" / draft', "pdf")).toBe("Q3 plan draft.pdf");
    expect(fileName("  ...  ", ".png")).toBe("untitled.png");
    expect(fileName("مرحبا", "svg")).toBe("مرحبا.svg");
    expect(fileName("Take 1.WAV", "wav")).toBe("Take 1.wav");
    expect(fileName("notes.txt", "pdf")).toBe("notes.txt.pdf");
    expect(fileName("a".repeat(300), "txt").length).toBeLessThan(90);
  });
  it("writes sizes in the language of the page, not of the browser", () => {
    expect([readableSize(999), readableSize(4_200_000), readableSize(42_000_000)]).toEqual(["999 B", "4.2 MB", "42 MB"]);
    setDictionary("de", {});
    expect(readableSize(4_200_000)).toBe("4,2 MB");
    setDictionary("ar", {});
    expect(readableSize(42_000_000)).toBe("42 MB");
    setDictionary("en", {});
    expect(readableSize(4_200_000)).toBe("4.2 MB");
  });
});

describe("the saves of the classic design", () => {
  const stored = new Map<string, string>();
  const place = { getItem: (key: string) => stored.get(key) ?? null, setItem: (key: string, value: string) => void stored.set(key, value) };
  afterEach(() => {
    stored.clear();
    vi.unstubAllGlobals();
  });
  it("tells what is new or changed, until it is taken over", () => {
    vi.stubGlobal("localStorage", place);
    const one = { id: 1, name: "One" };
    const two = { id: 2, name: "Two" };
    const start = fromClassic("list", [one]);
    expect([start.news, start.first]).toEqual([[one], true]);
    expect(fromClassic("list", [one]).news).toEqual([one]);
    start.taken();
    expect(fromClassic("list", [one])).toMatchObject({ news: [], first: false });
    const changed = { ...one, name: "Uno" };
    const later = fromClassic("list", [changed, two]);
    expect(later.news).toEqual([changed, two]);
    later.taken();
    expect(fromClassic("list", [two, changed]).news).toEqual([]);
    expect(fromClassic("another list", [two]).first).toBe(true);
  });
  it("reads only", () => {
    vi.stubGlobal("localStorage", place);
    fromClassic("list", ["a"], String).taken();
    expect([...stored.keys()]).toEqual(["loadout.classic.list"]);
  });
  it("needs no storage and minds no broken entry", () => {
    vi.stubGlobal("localStorage", { getItem: () => "{broken", setItem: () => { throw new Error("full"); } });
    const { news, taken } = fromClassic("list", ["a"], String);
    taken();
    expect(news).toEqual(["a"]);
  });
  it("marks two texts differently, and the same text the same", () => {
    const texts = Array.from({ length: 20_000 }, (_, index) => `{"id":${index},"name":"Palette"}`);
    expect(new Set(texts.map(markOf)).size).toBe(texts.length);
    expect(markOf("שלום 👋")).toBe(markOf("שלום 👋"));
  });
});

describe("a headline as large as its longest word allows", () => {
  it("keeps its size where every word fits", () => {
    expect(sizeFor(44, 288, 288)).toBe(44);
    expect(sizeFor(44, 288, 288.4)).toBe(44);
    expect(sizeFor(44, 0, 300)).toBe(44);
  });
  it("shrinks until the longest word fits, never more than a hair too far", () => {
    for (const [size, room, width] of [[44, 288, 301], [42, 328, 471], [31.5, 200, 233]]) {
      const next = sizeFor(size, room, width);
      expect((width * next) / size).toBeLessThanOrEqual(room);
      expect((width * (next + 0.11)) / size).toBeGreaterThan(room);
    }
  });
  it("knows when the tail of one line stands on the dots of the next", () => {
    // Letters of 100 px in lines 90 px apart: a g reaches 22 px down, an ü 76 px up, an x 52 px.
    const sign = (left: number, line: number, up: number, down: number): Sign => ({ left, right: left + 50, line, up, down, size: 100 });
    expect(overlap([sign(0, 100, 52, 22), sign(0, 190, 76, 1)])).toBeCloseTo(0.08);
    expect(overlap([sign(0, 100, 52, 22), sign(0, 190, 52, 1)])).toBeCloseTo(-0.16);
    // Side by side, two lines apart, or without a tail there is nothing to touch.
    expect(overlap([sign(0, 100, 52, 22), sign(60, 190, 76, 1)])).toBe(-1);
    expect(overlap([sign(0, 100, 52, 22), sign(0, 280, 76, 1)])).toBe(-1);
    expect(overlap([sign(0, 100, 52, 1), sign(0, 190, 95, 1)])).toBe(-1);
    expect(overlap([])).toBe(-1);
  });
  it("stays readable: beyond that a word has to break after all", () => {
    expect(sizeFor(24, 100, 1000)).toBe(13.2);
    expect(sizeFor(30, 100, 1000, 40)).toBe(20);
    expect(sizeFor(72, 100, 1000)).toBe(20);
  });
});

describe("search", () => {
  const list = ["Download PNG", "Copy PNG", "Undo", "Größe ändern"];
  const search = (query: string) => find(list, query, (one) => [one]);
  it("needs every word and puts the best match first", () => {
    expect(search("png copy")).toEqual(["Copy PNG"]);
    expect(search("do")).toEqual(["Download PNG", "Undo"]);
    expect(search("")).toEqual(list);
    expect(search("nothing")).toEqual([]);
  });
  it("does not mind accents", () => {
    expect(search("grosse")).toEqual([]);
    expect(search("andern")).toEqual(["Größe ändern"]);
  });
});

describe("a translation that looks like an English text of the app", () => {
  afterEach(() => setDictionary("en", {}));

  it("is not translated once more", () => {
    setDictionary("de", { Payment: "Rate", Rate: "Zins", "{count} payment": "{count} Rate", "{count} payments": "{count} Raten", Raten: "Zinsen", Off: "Aus" });
    // Nobody has asked for it yet, so the page may still find the English word. The page's own asking does not count.
    expect(wordFor("Payment")).toBe("Rate");
    expect(isTranslated("Rate")).toBe(false);
    expect(t("Payment")).toBe("Rate");
    expect(isTranslated("Rate")).toBe(true);
    expect(plural(2, "{count} payment", "{count} payments")).toBe("2 Raten");
    expect(isTranslated("2 Raten")).toBe(true);
    expect(t("Rate")).toBe("Zins");
    expect(t("Off")).toBe("Aus");
    expect(isTranslated("Zins") || isTranslated("Aus")).toBe(false);
  });

  it("is shown as it is in a message, which may also come in English", () => {
    setDictionary("de", { Payment: "Rate", Rate: "Zins", Saved: "Gespeichert" });
    expect(said("Saved")).toBe("Gespeichert");
    expect(said("Payment")).toBe("Rate");
    expect(said(t("Payment"))).toBe("Rate");
    expect(said(said(t("Payment")))).toBe("Rate");
    expect(said("Anything else")).toBe("Anything else");
  });

  it("is forgotten with the language", () => {
    setDictionary("de", { Payment: "Rate", Rate: "Zins" });
    t("Payment");
    setDictionary("fr", { Payment: "Mensualité", Rate: "Taux" });
    expect(isTranslated("Rate")).toBe(false);
  });
});
