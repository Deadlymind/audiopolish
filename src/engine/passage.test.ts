import { describe, expect, it } from "vitest";
import { passageFrom } from "./passage";

const part = { from: 12.1, to: 13.43 };

describe("a run of the playback", () => {
  it("stays in the marked part when a setting changes just before its end", () => {
    // The knob is moved at 0:13.35, and the new sound is heard a tenth of a second later.
    const { from, to, back } = passageFrom(13.475, 36.87, part, true, true);
    expect(from).toBeCloseTo(12.145, 6);
    expect({ to, back }).toEqual({ to: 13.43, back: 12.1 });
  });
  it("stays in a part that is shorter than the time a change takes", () => {
    const { from, to } = passageFrom(5.13, 36.87, { from: 5, to: 5.05 }, true, true);
    expect(from).toBeGreaterThanOrEqual(5);
    expect(from).toBeLessThan(5.05);
    expect(to).toBe(5.05);
  });
  it("ends with the part when nothing is repeated", () => {
    expect(passageFrom(13.475, 36.87, part, false, true)).toEqual({ from: 13.43, to: 13.43, back: 12.1 });
    expect(passageFrom(12.7, 36.87, part, false, true)).toEqual({ from: 12.7, to: 13.43, back: 12.1 });
  });
  it("plays the rest when somebody goes to a place behind the part, unless it is repeated", () => {
    expect(passageFrom(20, 36.87, part, false)).toEqual({ from: 20, to: null, back: 0 });
    expect(passageFrom(20, 36.87, part, true)).toEqual({ from: 12.1, to: 13.43, back: 12.1 });
  });
  it("runs into the part from before it", () => {
    expect(passageFrom(3, 36.87, part, true)).toEqual({ from: 3, to: 13.43, back: 12.1 });
  });
  it("starts the whole recording over in a loop, and ends it otherwise", () => {
    expect(passageFrom(8.65, 8.6, null, true, false).from).toBe(0);
    expect(passageFrom(8.65, 8.6, null, true, true).from).toBeCloseTo(0.05, 6);
    expect(passageFrom(8.65, 8.6, null, false, true)).toEqual({ from: 8.6, to: null, back: 0 });
  });
});
