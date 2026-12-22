import { afterEach, describe, expect, it, vi } from "vitest";
import { answers, appOf, apps, besidesOf, groups, kindsOf, originOf, takersOf } from "./apps";
import { everyKey } from "./commands";
import { readLetter, readTicket } from "./handoff";
import { amend, back, begin, change, forward } from "./history";
import { accepts } from "./intake";
import { Keeper, type News, type Pocket, type Shelf } from "./keep";
import { matches, printed, type Stroke } from "./keys";
import { fileName } from "./save";
import { find } from "./search";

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

  it("sends files only to apps that can take them", () => {
    const [pdf, press] = ["pdfkit", "imagepress"].map((id) => appOf(id));
    if (!pdf || !press) throw new Error("an app is missing");
    expect([answers(press, "shotframe.deadlymind.com"), answers(pdf, "formforge.localhost")]).toEqual([true, true]);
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
      write: async (entries) => entries.forEach(([key, value]) => stored.set(key, value)),
      replace: async (key, value, aside) => {
        if (stored.has(key)) stored.set(aside, stored.get(key));
        stored.set(key, value);
      },
      remove: async (keys) => keys.forEach((key) => stored.delete(key)),
    };
    const pockets = new Map<string, { at: number }>();
    const pocket: Pocket = {
      read: (name) => pockets.get(name),
      write: (name, copy) => pockets.set(name, structuredClone(copy)),
      remove: (name, at) => (at === undefined || pockets.get(name)?.at === at) && pockets.delete(name),
    };
    const tabs: Keeper<string>[] = [];
    const tab = () => {
      const news: News[] = [];
      const keeper: Keeper<string> = new Keeper<string>({
        name: "editor",
        version: 1,
        wait: 700,
        shelf,
        pocket,
        tell: (one) => news.push(one),
        announce: (name) => tabs.filter((other) => other !== keeper).forEach((other) => other.heard(name)),
      });
      tabs.push(keeper);
      return { keeper, news };
    };
    const text = (key = "editor") => (stored.get(key) as { value: string } | undefined)?.value;
    return { stored, tab, text, shelf, pockets };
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
    const { tab, text, pockets } = twoTabs();
    const { keeper } = tab();
    void keeper.open();
    keeper.change("sample", false);
    keeper.touch();
    keeper.change("typed at once", false);
    keeper.leave();
    expect(text()).toBeUndefined();
    await vi.advanceTimersByTimeAsync(3000);
    expect((await tab().keeper.open()).newest?.value).toBe("typed at once");
    expect([text(), pockets.size]).toEqual(["typed at once", 0]);
  });
  it("that the page changed by itself at the start is nobody's work", async () => {
    const { tab, pockets } = twoTabs();
    const { keeper } = tab();
    void keeper.open();
    keeper.change("sample", false);
    keeper.change("sample in French", false);
    keeper.leave();
    keeper.touch();
    keeper.change("sample in French", false);
    keeper.leave();
    expect(pockets.size).toBe(0);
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
  it("is found in the pocket when the page closed before the shelf had it", async () => {
    const { tab, text, shelf, pockets } = twoTabs();
    const { keeper, news } = tab();
    await keeper.open();
    await vi.advanceTimersByTimeAsync(2000);
    keeper.change("first");
    await vi.advanceTimersByTimeAsync(700);
    keeper.change("first and last");
    const write = shelf.write;
    shelf.write = async () => Promise.reject(new Error("closing"));
    keeper.leave();
    await vi.advanceTimersByTimeAsync(10);
    expect([text(), news.at(-1)?.refused]).toEqual(["first", true]);
    shelf.write = write;
    const { newest, other } = await tab().keeper.open();
    expect([newest?.value, other]).toEqual(["first and last", undefined]);
    expect([text(), pockets.size]).toEqual(["first and last", 0]);
  });
  it("leaves nothing in the pocket once the shelf has it, and is not offered twice", async () => {
    const { tab, pockets } = twoTabs();
    const { keeper } = tab();
    await keeper.open();
    keeper.change("mine");
    keeper.leave();
    const [copy] = pockets.values();
    await vi.advanceTimersByTimeAsync(10);
    expect(pockets.size).toBe(0);
    // The browser was gone before it could be removed.
    pockets.set("editor", copy);
    const { newest, other } = await tab().keeper.open();
    expect([newest?.value, other, pockets.size]).toEqual(["mine", undefined, 0]);
  });
  it("of both tabs is kept when one closes before the shelf has its version", async () => {
    const { tab, shelf } = twoTabs();
    const [one, two] = [tab(), tab()];
    await one.keeper.open();
    await two.keeper.open();
    await vi.advanceTimersByTimeAsync(2000);
    one.keeper.change("first tab");
    two.keeper.change("second tab");
    await two.keeper.write();
    const write = shelf.write;
    shelf.write = async () => Promise.reject(new Error("closing"));
    await vi.advanceTimersByTimeAsync(5);
    one.keeper.leave();
    shelf.write = write;
    const { newest, other } = await tab().keeper.open();
    expect([newest?.value, other?.value]).toEqual(["first tab", "second tab"]);
  });
  it("is not new just because the page built the same thing again", async () => {
    const { stored } = twoTabs();
    const wrote = vi.fn(async () => undefined);
    const files = [1, 2];
    const keeper = new Keeper<object>({ name: "x", version: 1, wait: 700, tell: () => undefined, shelf: { read: async () => undefined, write: wrote, replace: wrote, remove: wrote } });
    await keeper.open();
    for (let render = 0; render < 5; render++) {
      keeper.change({ files, zoom: 2 });
      await vi.advanceTimersByTimeAsync(1000);
    }
    expect(wrote).toHaveBeenCalledTimes(1);
    expect(stored.size).toBe(0);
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
