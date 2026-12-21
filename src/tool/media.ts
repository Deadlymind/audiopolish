export function download(blob: Blob, name: string) {
  if (!blob.size)
    throw Error("The browser returned an empty file. Try another format.");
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
export function wavName(name: string) {
  const stem = name
    .trim()
    .replace(/(?:\.wav)+$/i, "")
    .replace(/[\\/:*?"<>|\u0000-\u001f]/g, "-")
    .replace(/^[. ]+|[. ]+$/g, "");
  return (stem || "polished") + ".wav";
}
export const message = (e: unknown) =>
  e instanceof Error ? e.message : "The browser could not process that file.";
