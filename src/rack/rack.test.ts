import { describe, expect, it } from "vitest";
import { polished } from "@/audio/settings";
import { handlesOf, lineOf, placeOf, valueAt } from "./graphs";
import { clock, digits, inDecibels, inHertz, inLufs, parsed, tied } from "./numbers";

describe("numbers", () => {
  it("are read the way people write them", () => {
    expect(parsed("−16,5")).toBe(-16.5);
    expect(parsed(" -16.5 LUFS")).toBe(-16.5);
    expect(parsed("2:05.5")).toBe(125.5);
    expect(parsed(".5")).toBe(0.5);
    expect(parsed("12 000")).toBe(12_000);
    expect(parsed("\u200e−١٦٫٥ LUFS")).toBe(-16.5);
    expect(parsed("۱:۰۵")).toBe(65);
    expect(parsed("-१६")).toBe(-16);
    expect(parsed("loud")).toBeNull();
    expect(parsed("")).toBeNull();
  });
  it("are written with a real minus sign and without a negative zero", () => {
    expect(digits(-16.04, 1)).toBe("−16.0");
    expect(digits(-0.01, 1)).toBe("0.0");
    expect(inLufs(Number.NEGATIVE_INFINITY)).toBe("−∞ LUFS");
    expect(inDecibels(-3.25, 1)).toMatch(/^−3\.[23] dB$/);
    expect(inHertz(12_500)).toBe("13 kHz");
    expect(inHertz(2500)).toBe("2.5 kHz");
    expect(inHertz(80)).toBe("80 Hz");
  });
  it("keep their unit beside them at the end of a line", () => {
    expect(tied("It needs 3 LU less: −19 LUFS, 24 dB per octave.")).toBe("It needs 3\u00a0LU less: −19\u00a0LUFS, 24\u00a0dB per octave.");
    expect(tied("In 4 steps, 60 to 90")).toBe("In 4 steps, 60 to 90");
  });
  it("show hours only for long recordings", () => {
    expect(clock(8.6)).toBe("0:08.60");
    expect(clock(59.999, 2)).toBe("1:00.00");
    expect(clock(3723.4, 1)).toBe("1:02:03.4");
    expect(clock(-1, 0)).toBe("0:00");
  });
});

describe("the line through the modules", () => {
  const sound = polished("voice", 100);
  it("is flat while nothing is on", () => {
    const off = polished("voice", 0);
    for (const kind of ["cuts", "gate", "level", "limiter"] as const) for (const place of [0, 0.3, 1]) expect(lineOf(kind, off, 0)(place)).toBeCloseTo(0, 9);
  });
  it("falls at the low cut by 3 dB, and further below it", () => {
    const line = lineOf("cuts", sound, 0);
    expect(line(placeOf("cuts", sound.cuts.low))).toBeCloseTo(-3, 1);
    expect(line(placeOf("cuts", sound.cuts.low / 2))).toBeLessThan(-20);
    expect(line(placeOf("cuts", 1000))).toBeCloseTo(0, 1);
  });
  it("bends down where the limiter begins", () => {
    const line = lineOf("limiter", sound, 0);
    expect(line(placeOf("limiter", -6))).toBe(0);
    expect(line(placeOf("limiter", 5))).toBeCloseTo(-6, 1);
  });
  it("finds the way from values to places and back", () => {
    for (const [kind, value] of [["cuts", 440], ["gate", -31], ["limiter", -1]] as const) expect(valueAt(kind, placeOf(kind, value))).toBeCloseTo(value, 6);
  });
  it("moves with its points", () => {
    const [low, high] = handlesOf("cuts", sound, 0);
    expect(low.move(sound, { place: placeOf("cuts", 200), gain: 0 }).cuts.low).toBe(200);
    // At either end of the paper a cut is off.
    expect(low.move(sound, { place: 0, gain: 0 }).cuts.low).toBe(0);
    expect(high.move(sound, { place: 1, gain: 0 }).cuts.high).toBe(0);
    const [level] = handlesOf("level", sound, 6);
    expect(level.move(sound, { place: 0.5, gain: 8 }).level.target).toBeCloseTo(sound.level.target + 2, 6);
    const [range, threshold] = handlesOf("gate", sound, 0);
    expect(range.nudge(sound, -3).gate.range).toBe(sound.gate.range + 3);
    expect(threshold.nudge(sound, 2)).toMatchObject({ byHand: true, gate: { on: true, threshold: sound.gate.threshold + 1 } });
  });
  it("keeps the two points of a gate apart that has nothing to shut out", () => {
    const [range, threshold] = handlesOf("gate", polished("voice", 0), 0);
    expect(threshold.place - range.place).toBeGreaterThan(0.2);
  });
});
