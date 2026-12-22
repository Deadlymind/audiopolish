import { describe, expect, it } from "vitest";
import { liftFor } from "@/rack/paint";
import { levelLines, middleOf } from "./draw";

const height = 324;
const { middle, half } = middleOf(height);

describe("the height of the wave", () => {
  it("fits the louder of recording and result", () => {
    // Peaks at -9 dB used to fill the middle third of the window.
    expect(liftFor(-9, -9.5)).toBeCloseTo(2.818, 3);
    expect(liftFor(-9, -1)).toBeCloseTo(1.122, 3);
    expect(liftFor(-4, undefined)).toBeCloseTo(1.585, 3);
  });
  it("never shrinks the wave, and leaves silence alone", () => {
    expect(liftFor(0.8, -3)).toBe(1);
    expect(liftFor(Number.NEGATIVE_INFINITY)).toBeCloseTo(100, 6);
  });
});

describe("the lines at the edge", () => {
  const at = (level: number, lift: number) => middle - 10 ** (level / 20) * lift * half;
  it("stand where a peak of that level ends", () => {
    const lines = levelLines(height, 1, -1);
    expect(lines.map(({ level }) => level)).toEqual([-6, -12, -1]);
    for (const { level, y } of lines) expect(y).toBeCloseTo(at(level, 1), 9);
    expect(lines.filter(({ ceiling }) => ceiling)).toHaveLength(1);
  });
  it("move with the height of the wave, and those outside are left out", () => {
    const lines = levelLines(height, liftFor(-9), -1);
    expect(lines.map(({ level }) => level)).toEqual([-12, -24]);
    expect(lines[0].y).toBeCloseTo(at(-12, liftFor(-9)), 9);
  });
  it("keep their numbers apart on a small screen", () => {
    // A phone: the lines at -6 and -12 dB are 27 pixels apart.
    const lines = levelLines(188, liftFor(-2.3), -1);
    expect(lines.map(({ level, named }) => [level, named])).toEqual([
      [-6, true],
      [-12, false],
    ]);
    expect(levelLines(230, liftFor(-2.3), -1).every(({ named }) => named)).toBe(true);
  });
  it("say nothing of a ceiling while the limiter is off", () => {
    expect(levelLines(height, 1, null).some(({ ceiling }) => ceiling)).toBe(false);
  });
});
