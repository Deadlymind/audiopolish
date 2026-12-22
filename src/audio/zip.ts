// A ZIP file that only collects: sound does not shrink any further.
import { type Bytes, concat, crcZip, pack, utf8 } from "./bytes";

/** `parts` may be bytes or files: only their length and checksum have to be known. */
export type Entry<T> = { name: string; parts: readonly T[]; size: number; sum: number; modified?: Date };

/** The format has 32 bits for sizes and places, and 16 for the number of files. */
export const mostZipped = 0xfff0_0000;

export const checksum = (parts: readonly Bytes[]): number => parts.reduce((sum, part) => crcZip(part, sum), 0);

/** Names must differ: the second "take.wav" becomes "take (2).wav". */
export function distinct(names: readonly string[]): string[] {
  const used = new Set<string>();
  return names.map((name) => {
    const dot = name.lastIndexOf(".");
    const stem = dot > 0 ? name.slice(0, dot) : name;
    const ending = dot > 0 ? name.slice(dot) : "";
    let result = name;
    for (let count = 2; used.has(result.toLowerCase()); count += 1) result = `${stem} (${count})${ending}`;
    used.add(result.toLowerCase());
    return result;
  });
}

export function zip<T>(entries: readonly Entry<T>[]): (T | Bytes)[] {
  const names = distinct(entries.map(({ name }) => name));
  const out: (T | Bytes)[] = [];
  const directory: Bytes[] = [];
  let offset = 0;
  entries.forEach(({ parts, size, sum, modified = new Date() }, index) => {
    const name = utf8(names[index]);
    const time = (modified.getHours() << 11) | (modified.getMinutes() << 5) | (modified.getSeconds() >> 1);
    const date = ((Math.max(1980, modified.getFullYear()) - 1980) << 9) | ((modified.getMonth() + 1) << 5) | modified.getDate();
    // Version, flag for UTF-8 names, stored as it is.
    const common = pack([20, -2], [0x800, -2], [0, -2], [time, -2], [date, -2], [sum, -4], [size, -4], [size, -4], [name.length, -2], [0, -2]);
    const head = concat([pack([0x04034b50, -4]), common, name]);
    directory.push(concat([pack([0x02014b50, -4], [20, -2]), common, pack([0, -2], [0, -2], [0, -2], [0, -4], [offset, -4]), name]));
    out.push(head, ...parts);
    offset += head.length + size;
  });
  const length = directory.reduce((sum, part) => sum + part.length, 0);
  return [...out, ...directory, pack([0x06054b50, -4], [0, -2], [0, -2], [entries.length, -2], [entries.length, -2], [length, -4], [offset, -4], [0, -2])];
}
