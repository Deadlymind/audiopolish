import { describe, expect, it } from "vitest";
import { across, atStake, isFresh, isOpen, type Item, itemOf, markOf, putBack, type Result } from "./items";
import { firstTreatment, mixedTo } from "./treatment";

const mark = markOf(firstTreatment);
const result = (change: Partial<Result> = {}): Result => ({ file: new File([], "a.wav"), sum: 0, loudness: -19, seconds: 5, parts: [{ from: 1, to: 6 }], made: mark, saved: false, ...change });
const own = (change: Partial<Item> = {}): Item => ({ ...itemOf({ file: new File([], "a.mp3") }, "a.mp3"), state: "ready", ...change });

describe("finished files", () => {
  it("stay when the settings change, and are up to date again when they change back", () => {
    const item = own({ result: result() });
    const louder = { ...firstTreatment, target: -17 };
    expect(isFresh(item, markOf(louder))).toBe(false);
    expect(isOpen(item, markOf(louder))).toBe(true);
    expect(isFresh(item, markOf({ ...louder, target: -19 }))).toBe(true);
    expect(isFresh(item, markOf(mixedTo(mixedTo(firstTreatment, false), true)))).toBe(true);
  });
  it("only care about settings that show in them", () => {
    const output = { ...firstTreatment.output, bitrate: 64 };
    expect(markOf({ ...firstTreatment, output })).toBe(mark);
    expect(markOf({ ...firstTreatment, output: { ...output, bits: 24 } })).not.toBe(mark);
    const opus = { ...output, kind: "opus" as const };
    expect(markOf({ ...firstTreatment, output: opus })).not.toBe(markOf({ ...firstTreatment, output: { ...opus, bitrate: 96 } }));
  });
  it("are worth a question before the page closes, until they are downloaded", () => {
    expect(atStake([own()], false)).toBe(false);
    expect(atStake([own()], true)).toBe(true);
    expect(atStake([own({ result: result() })], false)).toBe(true);
    expect(atStake([own({ result: result({ saved: true }) })], false)).toBe(false);
    const sample = { ...itemOf({ sample: "voice", gain: 0 }, "Take 1"), result: result() };
    expect(atStake([sample], true)).toBe(false);
  });
});

describe("removed recordings", () => {
  const all = [1, 2, 3, 4, 5].map((id) => ({ id }));
  const ids = (list: readonly { id: number }[]) => list.map(({ id }) => id);
  it("come back to their places", () => {
    const without = (...gone: number[]) => all.filter(({ id }) => !gone.includes(id));
    expect(ids(putBack(without(3), [all[2]], all))).toEqual([1, 2, 3, 4, 5]);
    expect(ids(putBack(without(1), [all[0]], all))).toEqual([1, 2, 3, 4, 5]);
    expect(ids(putBack([], all, all))).toEqual([1, 2, 3, 4, 5]);
    // Two were removed one after the other, and the first one returns first.
    expect(ids(putBack(without(2, 3), [all[1]], all))).toEqual([1, 2, 4, 5]);
    // New ones that arrived in the meantime stay behind them.
    expect(ids(putBack([{ id: 9 }], [all[0], all[1]], all))).toEqual([1, 2, 9]);
  });
  it("do not come back twice", () => {
    expect(ids(putBack(all, [all[2]], all))).toEqual([1, 2, 3, 4, 5]);
  });
});

describe("the same moment in both", () => {
  // Trimmed by a second at the start, and a pause shortened.
  const file = { parts: [{ from: 1, to: 3 }, { from: 5, to: 8 }], seconds: 5 };
  it("is found in either direction", () => {
    expect(across(file, "result", 6)).toBeCloseTo(3, 9);
    expect(across(file, "original", 3)).toBeCloseTo(6, 9);
    expect(across(file, "original", 0.5)).toBeCloseTo(1.5, 9);
  });
  it("is the splice where the moment was cut, and the beginning where nothing follows", () => {
    expect(across(file, "result", 4)).toBeCloseTo(2, 9);
    expect(across(file, "result", 0.2)).toBe(0);
    expect(across(file, "result", 9)).toBe(0);
  });
});
