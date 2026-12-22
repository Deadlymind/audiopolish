// MP4 with one AAC track, the content of .m4a files. The browser makes the
// frames; this writes the index that players need.
import { ascii, type Bytes, concat, pack } from "./bytes";

type Field = Uint8Array | readonly [value: number, bytes: number];
const box = (name: string, ...fields: readonly Field[]): Bytes => {
  const body = pack(...fields);
  return concat([pack([body.length + 8, 4], ascii(name)), body]);
};
/** A box that begins with a version and flags. */
const full = (name: string, flags: number, ...fields: readonly Field[]): Bytes => box(name, [0, 1], [flags, 3], ...fields);
const zeros = (count: number) => new Uint8Array(count);
const matrix = pack([0x10000, 4], [0, 4], [0, 4], [0, 4], [0x10000, 4], [0, 4], [0, 4], [0, 4], [0x40000000, 4]);

/** The part of a descriptor after its tag: length and content. */
const descriptor = (tag: number, ...fields: readonly Field[]): Bytes => {
  const body = pack(...fields);
  return concat([pack([tag, 1], [0x80, 1], [0x80, 1], [0x80, 1], [body.length, 1]), body]);
};

/** AAC frames always hold 1024 samples. */
export const perFrame = 1024;

/**
 * @param frames one AAC frame each, without ADTS headers
 * @param config the AudioSpecificConfig that the encoder reported
 * @param length samples of the sound; what the encoder added at the end is hidden
 * @param skip samples before the sound that players leave out
 */
export function mp4Aac(frames: readonly Uint8Array[], config: Uint8Array, rate: number, channels: number, length: number, bitrate: number, skip = 0): Bytes[] {
  const total = frames.length * perFrame;
  const shown = Math.min(total - skip, length);
  const size = frames.reduce((sum, frame) => sum + frame.length, 0);
  const type = box("ftyp", ascii("M4A "), [0x200, 4], ascii("M4A mp42isom"));
  const entry = box(
    "mp4a",
    zeros(6),
    [1, 2],
    zeros(8),
    [channels, 2],
    [16, 2],
    zeros(4),
    [rate < 65_536 ? rate : 0, 2],
    [0, 2],
    full("esds", 0, descriptor(3, [1, 2], [0, 1], descriptor(4, [0x40, 1], [0x15, 1], [0, 3], [bitrate, 4], [bitrate, 4], descriptor(5, config)), descriptor(6, [2, 1]))),
  );
  const index = (offset: number) =>
    box(
      "moov",
      full("mvhd", 0, [0, 4], [0, 4], [rate, 4], [shown, 4], [0x10000, 4], [0x100, 2], zeros(10), matrix, zeros(24), [2, 4]),
      box(
        "trak",
        full("tkhd", 7, [0, 4], [0, 4], [1, 4], [0, 4], [shown, 4], zeros(8), [0, 2], [1, 2], [0x100, 2], [0, 2], matrix, [0, 4], [0, 4]),
        // Which part of the track is played: how long it is, and where it begins.
        box("edts", full("elst", 0, [1, 4], [shown, 4], [skip, 4], [0x10000, 4])),
        box(
          "mdia",
          full("mdhd", 0, [0, 4], [0, 4], [rate, 4], [total, 4], [0x55c4, 2], [0, 2]),
          full("hdlr", 0, [0, 4], ascii("soun"), zeros(12), ascii("Sound"), [0, 1]),
          box(
            "minf",
            full("smhd", 0, [0, 4]),
            box("dinf", full("dref", 0, [1, 4], full("url ", 1))),
            box(
              "stbl",
              full("stsd", 0, [1, 4], entry),
              full("stts", 0, [1, 4], [frames.length, 4], [perFrame, 4]),
              full("stsc", 0, [1, 4], [1, 4], [frames.length, 4], [1, 4]),
              full("stsz", 0, [0, 4], [frames.length, 4], ...frames.map((frame) => [frame.length, 4] as const)),
              full("stco", 0, [1, 4], [offset, 4]),
            ),
          ),
        ),
      ),
    );
  // The index says where the sound begins, and that depends on how long the index is.
  const offset = type.length + index(0).length + 8;
  return [type, index(offset), pack([size + 8, 4], ascii("mdat")), ...frames.map((frame) => Uint8Array.from(frame))];
}
