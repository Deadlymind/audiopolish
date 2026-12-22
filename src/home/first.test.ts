import { inflateSync } from "node:zlib";
import { describe, expect, it } from "vitest";
import { polished, wholeOf } from "@/audio/settings";
import { finish } from "@/engine/steps";
import { Studio } from "@/engine/studio";
import { firstPicture, firstState } from "./first";
import { between, faults, levelOf, look, viewOf } from "./views";

const studio = new Studio();
const opened = finish(studio.open({ source: { sample: "voice" }, most: 10_000_000 }));
const views = [0, 70, 100].map((amount) => {
  const sound = polished("voice", amount, opened.facts);
  return viewOf(amount, sound, finish(studio.weigh({ sound, edit: wholeOf(opened.seconds) })), finish(studio.picture({ sound, look })), opened.rate, look);
});
const [plain, , full] = views;

describe("the unit before its engine runs", () => {
  it("shows the sample as it was recorded", () => {
    const { loudness, noise, wave } = firstState();
    expect(loudness).toBeCloseTo(opened.facts.loudness, 6);
    expect(noise).toBeCloseTo(plain.noise, 6);
    expect(wave).toMatch(/^M0\.5 [\d.]+L[\d. L]+Z$/);
  });
  it("has a picture that every browser can read, and that loads quickly", () => {
    const png = Buffer.from(firstPicture());
    expect(png.subarray(1, 4).toString()).toBe("PNG");
    expect([png.readUInt32BE(16), png.readUInt32BE(20)]).toEqual([look.width, look.height]);
    expect(png.length).toBeLessThan(40_000);
    const at = png.indexOf("IDAT");
    expect(inflateSync(png.subarray(at + 4, at + 4 + png.readUInt32BE(at - 4)))).toHaveLength((look.width + 1) * look.height);
  });
});

describe("turning the knob", () => {
  it("takes away hum, hiss and click", () => {
    for (const fault of faults) expect(levelOf(full.picture, fault) - levelOf(plain.picture, fault)).toBeLessThan(-25);
    const [hum] = faults;
    expect(levelOf(full.picture, hum)).toBeLessThan(-99);
  });
  it("makes the noise quieter and the voice louder", () => {
    expect(full.noise).toBeLessThan(plain.noise - 20);
    expect(full.loudness).toBeGreaterThan(plain.loudness + 10);
  });
  it("glides between the computed positions", () => {
    const middle = between(views, 35);
    expect(middle?.loudness).toBeCloseTo((views[0].loudness + views[1].loudness) / 2, 6);
    expect(between(views, 70)).toBe(views[1]);
    expect(between([], 50)).toBeNull();
  });
});
