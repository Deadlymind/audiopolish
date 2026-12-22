import { describe, expect, it } from "vitest";
import { findPauses, joined, keptParts, lengthOfParts, restored, shortened, toRecording, toResult, trimmed, without } from "./edits";
import { wholeOf } from "./settings";

const levels = (...parts: [number, number][]) => Float32Array.from(parts.flatMap(([level, seconds]) => new Array<number>(Math.round(seconds * 100)).fill(level)));
const rounded = (stretches: { from: number; to: number }[]) => stretches.map(({ from, to }) => [Math.round(from * 100) / 100, Math.round(to * 100) / 100]);

describe("kept parts", () => {
  it("keeps everything when nothing was cut", () => {
    expect(keptParts(wholeOf(10), [])).toEqual([{ from: 0, to: 10 }]);
  });
  it("leaves out what was cut, also across the ends of the selection", () => {
    const edit = { ...wholeOf(10), start: 1, end: 9, gone: [{ from: 0.5, to: 2 }, { from: 4, to: 5 }, { from: 4.5, to: 6 }, { from: 8.5, to: 9.5 }] };
    expect(keptParts(edit, [])).toEqual([{ from: 2, to: 4 }, { from: 6, to: 8.5 }]);
    expect(lengthOfParts(keptParts(edit, []))).toBe(4.5);
  });
  it("keeps a moment even when everything was cut", () => {
    expect(keptParts({ ...wholeOf(4), gone: [{ from: 0, to: 4 }] }, [])).toEqual([{ from: 4, to: 4 }]);
  });
  it("shortens long pauses in the middle and leaves short ones", () => {
    const pauses = [{ from: 1, to: 3 }, { from: 5, to: 5.4 }];
    expect(shortened(pauses, 0.5)).toEqual([{ from: 1.25, to: 2.75 }]);
    expect(shortened(pauses, 0)).toEqual([]);
    expect(lengthOfParts(keptParts({ ...wholeOf(8), pause: 0.5 }, pauses))).toBe(6.5);
  });
  it("finds the way between the recording and the result, forwards and backwards", () => {
    const parts = [{ from: 1, to: 3 }, { from: 5, to: 6 }];
    expect(toResult(parts, 2)).toBe(1);
    expect(toResult(parts, 4)).toBe(2);
    expect(toResult(parts, 5.5)).toBe(2.5);
    expect(toResult(parts, 99)).toBe(3);
    expect(toRecording(parts, 2.5)).toBe(5.5);
    expect(toResult(parts, 5.5, true)).toBe(0.5);
    expect(toRecording(parts, 0.5, true)).toBe(5.5);
    for (const moment of [0, 0.4, 1.99, 2.7]) expect(toResult(parts, toRecording(parts, moment))).toBeCloseTo(moment, 9);
  });
  it("joins overlapping cuts and puts them back", () => {
    expect(joined([{ from: 3, to: 4 }, { from: 1, to: 2 }, { from: 1.5, to: 3 }, { from: 7, to: 7 }])).toEqual([{ from: 1, to: 4 }]);
    expect(without([{ from: 1, to: 2 }], { from: 1.5, to: 3 })).toEqual([{ from: 1, to: 3 }]);
    expect(restored([{ from: 1, to: 2 }, { from: 5, to: 6 }], { from: 1.4, to: 1.5 })).toEqual([{ from: 5, to: 6 }]);
  });
});

describe("pauses", () => {
  it("finds them between words, with a little air on both sides", () => {
    expect(rounded(findPauses(levels([-60, 1], [-25, 0.5], [-60, 0.8], [-28, 1], [-60, 0.1], [-25, 0.5], [-61, 2])))).toEqual([[0, 0.94], [1.56, 2.24], [3.96, 5.9]]);
  });
  it("is not disturbed by a click", () => {
    expect(rounded(findPauses(levels([-25, 1], [-60, 0.5], [-10, 0.01], [-60, 0.5], [-25, 1])))).toEqual([[1.06, 1.95]]);
  });
  it("finds none in even sound", () => {
    expect(findPauses(levels([-20, 5]))).toEqual([]);
    expect(findPauses(levels([-200, 5]))).toEqual([]);
  });
  it("trims silence around the sound and leaves some air", () => {
    const { from, to } = trimmed(levels([-70, 1], [-20, 2], [-70, 1.5])) ?? { from: 0, to: 0 };
    expect(from).toBeCloseTo(0.92, 5);
    expect(to).toBeCloseTo(3.08, 5);
    expect(trimmed(levels([-130, 3]))).toBeNull();
  });
});
