// What the unit shows before its engine runs: the sample as it was recorded.
// The same engine computes it, once, while the site is built.
import { deflateSync } from "node:zlib";
import { crcZip } from "@/audio/bytes";
import { clamp } from "@/audio/pcm";
import { polished, wholeOf } from "@/audio/settings";
import { finish } from "@/engine/steps";
import { Studio } from "@/engine/studio";
import { liftFor, palette } from "@/rack/paint";
import { columnsOf, look, type View, viewOf } from "./views";

export type First = Pick<View, "loudness" | "noise"> & { /** Outline of the wave, 360 wide and 100 high. */ wave: string };

let known: { view: View; wave: string } | null = null;
function recorded(): { view: View; wave: string } {
  if (known) return known;
  const studio = new Studio();
  const opened = finish(studio.open({ source: { sample: "voice" }, most: 10_000_000 }));
  const sound = polished("voice", 0, opened.facts);
  const weighed = finish(studio.weigh({ sound, edit: wholeOf(opened.seconds) }));
  const view = viewOf(0, sound, weighed, finish(studio.picture({ sound, look })), opened.rate, look);
  const columns = columnsOf(opened, opened.rate, look.from, look.to, 360);
  const height = 50 * liftFor(view.peak);
  const edge = (side: 0 | 1) => Array.from({ length: 360 }, (_, column) => `${column + 0.5} ${clamp(50 - columns[column * 2 + side] * height, 0, 100).toFixed(1)}`);
  known = { view, wave: `M${edge(1).join("L")}L${edge(0).reverse().join("L")}Z` };
  return known;
}

export function firstState(): First {
  const { view, wave } = recorded();
  return { loudness: view.loudness, noise: view.noise, wave };
}

/** The frequencies of the sample as a PNG with 32 colours. */
export function firstPicture(): Uint8Array<ArrayBuffer> {
  const { width, height } = look;
  const { picture } = recorded().view;
  const step = 8;
  const colours = palette();
  const table = Buffer.from(Array.from({ length: 256 / step }, (_, index) => colours[index * step + step / 2]).flatMap((colour) => [colour & 255, (colour >> 8) & 255, (colour >> 16) & 255]));
  const rows = Buffer.alloc((width + 1) * height);
  for (let y = 0; y < height; y += 1) for (let x = 0; x < width; x += 1) rows[y * (width + 1) + 1 + x] = picture[y * width + x] / step;
  const number = (value: number) => {
    const bytes = Buffer.alloc(4);
    bytes.writeUInt32BE(value);
    return bytes;
  };
  const chunk = (name: string, data: Buffer) => {
    const body = Buffer.concat([Buffer.from(name), data]);
    return Buffer.concat([number(data.length), body, number(crcZip(body))]);
  };
  // 8 bits per pixel, colours from a table.
  const head = Buffer.concat([number(width), number(height), Buffer.from([8, 3, 0, 0, 0])]);
  return new Uint8Array(Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk("IHDR", head), chunk("PLTE", table), chunk("IDAT", deflateSync(rows, { level: 9 })), chunk("IEND", Buffer.alloc(0))]));
}
