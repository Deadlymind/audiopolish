// Ogg, the container of .opus files. The browser makes the packets; this puts
// them into pages with the exact length, so nothing is added at either end.
import { ascii, type Bytes, concat, crcOgg, pack, utf8 } from "./bytes";

/** Opus always counts in 48 kHz. */
export const opusRate = 48_000;

export type Packet = { bytes: Uint8Array; /** Samples per channel at 48 kHz. */ samples: number };

function page(serial: number, number: number, flags: number, position: number, packets: readonly Uint8Array[]): Bytes {
  const lengths: number[] = [];
  for (const packet of packets) {
    for (let left = packet.length; left >= 255; left -= 255) lengths.push(255);
    lengths.push(packet.length % 255);
  }
  const bytes = concat([pack(ascii("OggS"), [0, 1], [flags, 1], [position, -8], [serial, -4], [number, -4], [0, 4], [lengths.length, 1]), Uint8Array.from(lengths), ...packets]);
  const sum = crcOgg(bytes);
  for (let index = 0; index < 4; index += 1) bytes[22 + index] = sum >>> (8 * index);
  return bytes;
}

/**
 * @param skip samples the encoder puts before the sound; players leave them out
 * @param length samples of the sound itself at 48 kHz
 * @param rate sample rate of the original, for information
 */
export function oggOpus(packets: readonly Packet[], channels: number, skip: number, length: number, rate: number): Bytes[] {
  const serial = 0x61706c73;
  const head = pack(ascii("OpusHead"), [1, 1], [channels, 1], [skip, -2], [rate, -4], [0, 2], [0, 1]);
  const vendor = utf8("AudioPolish");
  const tags = pack(ascii("OpusTags"), [vendor.length, -4], vendor, [0, -4]);
  const pages = [page(serial, 0, 2, 0, [head]), page(serial, 1, 0, 0, [tags])];
  const end = skip + length;
  // What the encoder added after the last sample is left out.
  let needed = 0;
  let sum = 0;
  while (needed < packets.length && sum < end) {
    sum += packets[needed].samples;
    needed += 1;
  }
  let held: Uint8Array[] = [];
  let segments = 0;
  let position = 0;
  for (let index = 0; index < needed; index += 1) {
    const { bytes, samples } = packets[index];
    held.push(bytes);
    segments += Math.floor(bytes.length / 255) + 1;
    position += samples;
    const last = index === needed - 1;
    const next = last ? 0 : Math.floor(packets[index + 1].bytes.length / 255) + 1;
    if (last || held.length === 50 || segments + next > 255) {
      pages.push(page(serial, pages.length, last ? 4 : 0, last ? Math.min(position, end) : position, held));
      held = [];
      segments = 0;
    }
  }
  return pages;
}
