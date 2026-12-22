// What the editor shows before its engine runs: the sample, treated the way the
// editor opens it. The same engine computes it, once, while the site is built.
import { wholeOf } from "@/audio/settings";
import { finish } from "@/engine/steps";
import { Studio } from "@/engine/studio";
import { type First, firstSound, packed } from "./preview";

let known: First | null = null;
export function firstTake(): First {
  if (known) return known;
  const studio = new Studio();
  const { low, high, levels: _, ...opened } = finish(studio.open({ source: { sample: "voice" }, most: 10_000_000 }));
  const project = { sound: firstSound({ sample: "voice" }, opened.facts), edit: wholeOf(opened.seconds) };
  const { after, before, noise, clicks, parts, seconds, levels, shape } = finish(studio.weigh(project));
  known = {
    project,
    opened: { ...opened, blocks: low.length, wave: packed({ low, high }) },
    weighed: { after, before, noise, clicks, parts, seconds, levels: Array.from(levels, (value) => Number(value.toFixed(4))), wave: packed(shape) },
  };
  return known;
}
