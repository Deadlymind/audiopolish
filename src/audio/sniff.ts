// The sample rate of a compressed file, read from its first bytes. A browser
// decodes to the rate it is told, so asking for the real one avoids changing
// the sound before the work has even begun.

const rates = [96_000, 88_200, 64_000, 48_000, 44_100, 32_000, 24_000, 22_050, 16_000, 12_000, 11_025, 8000, 7350];

const text = (bytes: Uint8Array, at: number, count: number) => String.fromCharCode(...bytes.subarray(at, at + count));

/** Finds a short text in some bytes. -1 when it is not there. */
function find(bytes: Uint8Array, wanted: string, from = 0): number {
  const first = wanted.charCodeAt(0);
  for (let at = bytes.indexOf(first, from); at >= 0; at = bytes.indexOf(first, at + 1)) if (text(bytes, at, wanted.length) === wanted) return at;
  return -1;
}

/** Low rates in AAC often carry a second half of the spectrum: the sound then has twice the rate. */
const aac = (rate: number) => (rate <= 24_000 ? rate * 2 : rate);

/**
 * @param bytes the beginning of the file
 * @param more the end of the file, where MP4 often keeps its index
 */
export function sampleRateOf(bytes: Uint8Array, more: Uint8Array = new Uint8Array(0)): number | null {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (bytes.length < 16) return null;
  if (text(bytes, 0, 4) === "RIFF") {
    const at = find(bytes, "fmt ");
    return at > 0 && at + 16 <= bytes.length ? view.getUint32(at + 12, true) : null;
  }
  if (text(bytes, 0, 4) === "fLaC") return bytes.length > 21 ? (bytes[18] << 12) | (bytes[19] << 4) | (bytes[20] >> 4) : null;
  if (text(bytes, 0, 4) === "OggS") {
    if (find(bytes.subarray(0, 512), "OpusHead") >= 0) return 48_000;
    const at = find(bytes.subarray(0, 512), "\u0001vorbis");
    return at >= 0 ? view.getUint32(at + 12, true) : null;
  }
  // Matroska and WebM, as recorded by browsers: that is Opus.
  if (view.getUint32(0) === 0x1a45dfa3) return 48_000;
  if (text(bytes, 4, 4) === "ftyp") {
    for (const part of [bytes, more]) {
      const at = find(part, "mp4a");
      if (at >= 0 && at + 30 <= part.length) return aac((part[at + 28] << 8) | part[at + 29]);
      const lossless = find(part, "alac");
      if (lossless >= 0 && lossless + 30 <= part.length) return (part[lossless + 28] << 8) | part[lossless + 29];
    }
    return null;
  }
  // MP3 and raw AAC begin with frames, maybe after a tag with title and picture.
  const start = text(bytes, 0, 3) === "ID3" ? 10 + ((bytes[6] << 21) | (bytes[7] << 14) | (bytes[8] << 7) | bytes[9]) : 0;
  for (let at = start; at + 4 < bytes.length; at += 1) {
    if (bytes[at] !== 0xff || (bytes[at + 1] & 0xe0) !== 0xe0) continue;
    const layer = (bytes[at + 1] >> 1) & 3;
    if (layer === 0) {
      const rate = rates[(bytes[at + 2] >> 2) & 15];
      if ((bytes[at + 1] & 0xf0) === 0xf0 && rate) return aac(rate);
      continue;
    }
    const version = (bytes[at + 1] >> 3) & 3;
    const index = (bytes[at + 2] >> 2) & 3;
    const bitrate = bytes[at + 2] >> 4;
    if (version === 1 || index === 3 || bitrate === 15 || bitrate === 0) continue;
    return [44_100, 48_000, 32_000][index] / (version === 3 ? 1 : version === 2 ? 2 : 4);
  }
  return null;
}
