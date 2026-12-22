import { describe, expect, it } from "vitest";
import { appOf, apps, besidesOf, groups, kindsOf, originOf, takersOf } from "./apps";
import { readLetter, readTicket } from "./handoff";
import { back, begin, change, forward } from "./history";
import { accepts } from "./intake";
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
