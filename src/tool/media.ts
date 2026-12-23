// Keep app validation distinct from browser-specific exceptions. The editor
// translates these messages when displaying them, including after a switch.
export class AudioError extends Error {}

export class DurationError extends AudioError {
  constructor(readonly limit: number) {
    super(`Choose audio between 0.1 and ${limit} seconds long.`);
  }
}

export function download(blob: Blob, name: string) {
  if (!blob.size)
    throw new AudioError("The browser returned an empty file. Try another format.");
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 30000);
}
export const clamp = (n: number, min = 0, max = 1) =>
  Math.max(min, Math.min(max, n));
export function timecode(t: number, digits = 3) {
  const scale = 10 ** digits;
  const ticks = Math.round(t * scale);
  const seconds = Math.floor(ticks / scale);
  return (
    Math.floor(seconds / 60) +
    ":" +
    String(seconds % 60).padStart(2, "0") +
    "." +
    String(ticks % scale).padStart(digits, "0")
  );
}
export function wavStem(name: string) {
  return name
    .trim()
    .replace(/(?:\.wav)+$/i, "")
    .replace(/[\\/:*?"<>|\u0000-\u001f]/g, "-")
    .replace(/^[. ]+|[. ]+$/g, "");
}
export function wavName(name: string, fallback = "polished") {
  return (wavStem(name) || wavStem(fallback)) + ".wav";
}
export const message = (
  e: unknown,
  fallback = "The browser could not process that file.",
) => e instanceof AudioError ? e : new AudioError(fallback);
