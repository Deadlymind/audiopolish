import { describe, expect, it } from "vitest";
import { finish } from "@/engine/steps";
import { Studio } from "@/engine/studio";
import { firstTake } from "./first";
import { previewOf } from "./preview";

describe("the editor before its engine runs", () => {
  const first = firstTake();
  const { take, weighed } = previewOf(JSON.parse(JSON.stringify(first)));
  const studio = new Studio();
  const opened = finish(studio.open({ source: { sample: "voice" }, most: 10_000_000 }));
  const answer = finish(studio.weigh(first.project));

  it("shows the numbers the engine will find", () => {
    expect(take.id).toBe(0);
    expect(take.opened.seconds).toBe(opened.seconds);
    expect(weighed.after.loudness).toBeCloseTo(answer.after.loudness, 6);
    expect(weighed.before.peak).toBeCloseTo(answer.before.peak, 6);
    expect(weighed.clicks).toEqual(answer.clicks);
    expect(first.project.sound.amount).toBe(70);
  });
  it("draws the same outline, never a smaller one", () => {
    for (const [seen, real] of [[take.opened, opened], [weighed.shape, answer.shape]] as const) {
      expect(seen.low).toHaveLength(real.low.length);
      for (let index = 0; index < real.low.length; index += 1) {
        expect(seen.low[index]).toBeLessThanOrEqual(real.low[index] + 0.003);
        expect(seen.high[index]).toBeGreaterThanOrEqual(real.high[index] - 0.003);
      }
      expect(Math.max(...seen.high)).toBeCloseTo(Math.max(...real.high), 2);
    }
  });
  it("is small enough to come with the page", () => {
    expect(JSON.stringify(first).length).toBeLessThan(12_000);
  });
});
