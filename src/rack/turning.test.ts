import { describe, expect, it } from "vitest";
import { angleOf, follow, grab, onScale, type Spot, valueAt } from "./turning";

/** A place at an angle from twelve o'clock. */
const at = (degrees: number, radius: number): Spot => ({ x: radius * Math.sin((degrees * Math.PI) / 180), y: radius * Math.cos((degrees * Math.PI) / 180) });
/** Drags in small steps, the way a hand does. */
function drag(value: number, from: Spot, way: (part: number) => Spot, fine = false): number {
  let hold = grab(from, value);
  for (let step = 1; step <= 40; step += 1) hold = follow(hold, way(step / 40), fine);
  return hold.value;
}
const straight = (from: Spot, across: number, up: number) => (part: number) => ({ x: from.x + across * part, y: from.y + up * part });

describe("the big knob in the hand", () => {
  it("goes up when the hand goes up, wherever it is held", () => {
    // On the right half this used to turn it down, and through the middle nothing happened.
    for (let degrees = -180; degrees < 180; degrees += 15) {
      for (const radius of [0, 0.06, 0.16, 0.24, 0.31]) {
        const from = at(degrees, radius);
        expect(drag(50, from, straight(from, 0, 0.2))).toBeGreaterThan(56);
        expect(drag(50, from, straight(from, 0, -0.2))).toBeLessThan(44);
      }
    }
  });
  it("moves by as much as the hand, one width from end to end", () => {
    const from = at(80, 0.2);
    expect(drag(30, from, straight(from, 0, 0.25))).toBeCloseTo(55, 6);
    expect(drag(30, from, straight(from, 0, 0.25), true)).toBeCloseTo(35, 6);
    expect(drag(90, from, straight(from, 0, 0.5))).toBe(100);
  });
  it("turns with a hand that goes around it", () => {
    for (const start of [-90, -45, 0, 45]) expect(drag(20, at(start, 0.3), (part) => at(start + 81 * part, 0.3))).toBeCloseTo(50, 6);
    for (const start of [0, 45, 180]) expect(drag(70, at(start, 0.28), (part) => at(start - 81 * part, 0.28))).toBeCloseTo(40, 6);
    // Across the lowest point, where the angle jumps.
    expect(drag(20, at(170, 0.3), (part) => at(170 + 81 * part, 0.3))).toBeCloseTo(50, 6);
  });
  it("stays still when it is only touched", () => {
    const from = at(30, 0.25);
    expect(drag(62, from, straight(from, 0.006, -0.008))).toBe(62);
  });
});

describe("the scale around it", () => {
  it("gives the number that is clicked", () => {
    for (const number of [0, 20, 40, 60, 80, 100]) {
      const angle = angleOf(number / 100);
      for (const aside of [-6, 0, 6]) expect(valueAt(at(angle + aside, 0.47))).toBe(number);
    }
    expect(valueAt(at(angleOf(0.7), 0.4))).toBe(70);
    expect(valueAt(at(angleOf(0.33), 0.4))).toBe(33);
  });
  it("is open below", () => {
    expect(valueAt(at(180, 0.45))).toBeNull();
    expect(valueAt(at(-155, 0.45))).toBeNull();
  });
  it("begins where the knob ends", () => {
    expect(onScale(at(0, 0.3))).toBe(false);
    expect(onScale(at(0, 0.36))).toBe(true);
  });
});
