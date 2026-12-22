// Bytes for file formats: a growing list with the usual number types, and the
// checksums that FLAC, Ogg and ZIP ask for.

export type Bytes = Uint8Array<ArrayBuffer>;

export const ascii = (text: string): Bytes => Uint8Array.from(text, (letter) => letter.charCodeAt(0));
export const utf8 = (text: string): Bytes => new TextEncoder().encode(text) as Bytes;

export function concat(parts: readonly Uint8Array[]): Bytes {
  const whole = new Uint8Array(parts.reduce((sum, part) => sum + part.length, 0));
  let at = 0;
  for (const part of parts) {
    whole.set(part, at);
    at += part.length;
  }
  return whole;
}

/** Numbers one after the other, each written with a given number of bytes. Negative counts are little-endian. */
export function pack(...fields: readonly (Uint8Array | readonly [value: number, bytes: number])[]): Bytes {
  return concat(
    fields.map((field) => {
      if (field instanceof Uint8Array) return field;
      const [value, bytes] = field;
      const size = Math.abs(bytes);
      const part = new Uint8Array(size);
      let rest = value;
      for (let index = 0; index < size; index += 1) {
        const byte = ((rest % 256) + 256) % 256;
        part[bytes < 0 ? index : size - 1 - index] = byte;
        rest = (rest - byte) / 256;
      }
      return part;
    }),
  );
}

/** Table for a checksum of up to 32 bits whose highest bit goes first. */
function table(polynomial: number, bits: number): Uint32Array {
  const top = 2 ** (bits - 1);
  const all = 2 ** bits;
  return Uint32Array.from({ length: 256 }, (_, byte) => {
    let value = byte * 2 ** (bits - 8);
    for (let step = 0; step < 8; step += 1) value = value >= top ? Number(BigInt.asUintN(bits, (BigInt(value) << 1n) ^ BigInt(polynomial))) : (value * 2) % all;
    return value;
  });
}
const table8 = table(0x07, 8);
const table16 = table(0x8005, 16);
const table32 = table(0x04c11db7, 32);

export function crc8(bytes: Uint8Array): number {
  let sum = 0;
  for (const byte of bytes) sum = table8[sum ^ byte];
  return sum;
}
export function crc16(bytes: Uint8Array): number {
  let sum = 0;
  for (let at = 0; at < bytes.length; at += 1) sum = ((sum << 8) & 0xffff) ^ table16[(sum >> 8) ^ bytes[at]];
  return sum;
}
/** The variant of Ogg: highest bit first, starting at zero. */
export function crcOgg(bytes: Uint8Array): number {
  let sum = 0;
  for (let at = 0; at < bytes.length; at += 1) sum = (sum << 8) ^ table32[(sum >>> 24) ^ bytes[at]];
  return sum >>> 0;
}

const zipTable = Uint32Array.from({ length: 256 }, (_, byte) => {
  let value = byte;
  for (let step = 0; step < 8; step += 1) value = value & 1 ? (value >>> 1) ^ 0xedb88320 : value >>> 1;
  return value;
});
/** The variant of ZIP and PNG. Give the last sum to go on with more bytes. */
export function crcZip(bytes: Uint8Array, sum = 0): number {
  let value = ~sum;
  for (let at = 0; at < bytes.length; at += 1) value = zipTable[(value ^ bytes[at]) & 255] ^ (value >>> 8);
  return ~value >>> 0;
}
