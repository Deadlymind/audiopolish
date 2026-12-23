"use client";
// Downloads, and what to do next with the file.
import { locale } from "../i18n";
import { type App, takersOf } from "./apps";
import { sendTo } from "./handoff";
import { k } from "./i18n";
import { toast } from "./toast";

let current = "";
/** The app this page belongs to. Set once, by <Kit>. */
export const setCurrentApp = (id: string): void => {
  current = id;
};
export const currentApp = (): string => current;

/** A safe file name: no path characters, no control characters, not too long. */
export function fileName(title: string, ending: string, fallback = "untitled"): string {
  const last = ending.replace(/^\./, "");
  // The name of an opened file often serves as the title: "Take 1.wav" stays "Take 1.wav".
  const bare = title.toLowerCase().endsWith(`.${last.toLowerCase()}`) ? title.slice(0, -last.length - 1) : title;
  const clean = bare
    .normalize("NFC")
    // biome-ignore lint/suspicious/noControlCharactersInRegex: control characters are what this removes
    .replace(/[\u0000-\u001f\u007f<>:"/\\|?*]+/g, " ")
    .replace(/\s+/g, " ")
    .replace(/^[. ]+|[. ]+$/g, "")
    .slice(0, 80)
    .trim();
  return `${clean || fallback}.${last}`;
}

/** "4.2 MB", in the language the page shows. Not in the browser's own: until the words have arrived the page is English, and React compares it with what the server wrote. */
export const readableSize = (bytes: number): string => {
  const units = ["B", "KB", "MB", "GB"];
  const step = Math.min(units.length - 1, bytes < 1000 ? 0 : Math.floor(Math.log10(bytes) / 3));
  const value = bytes / 1000 ** step;
  return `${value.toLocaleString(`${locale()}-u-nu-latn`, { maximumFractionDigits: step && value < 10 ? 1 : 0 })} ${units[step]}`;
};

function download(blob: Blob, name: string): void {
  const address = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = address;
  link.download = name;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(address), 60_000);
}

/** Hands files to another app, and explains itself when that does not work out. */
export async function deliver(app: App, files: File[] | Promise<File[]>): Promise<void> {
  try {
    const result = await sendTo(app, files, current);
    if (result === "blocked") toast.error(k("The browser blocked the new tab."), { description: k("Allow pop-ups for this site, or save the file and open it in {app}.", { app: app.name }) });
    if (result === "silent") toast.error(k("{app} did not answer.", { app: app.name }), { description: k("Save the file and open it there instead.") });
  } catch (error) {
    // Someone who stopped it knows.
    if ((error as Error | undefined)?.name !== "AbortError") toast.error(k("The file could not be made."));
  }
}

/**
 * Saves a file to the device. The message that follows offers the apps that
 * can take the next step with it; `quiet` leaves the message out.
 */
export function save(blob: Blob, name: string, options: { quiet?: boolean; next?: readonly string[] } = {}): void {
  download(blob, name);
  if (options.quiet) return;
  const file = new File([blob], name, { type: blob.type });
  const takers = takersOf(file, current);
  const wanted = options.next ? options.next.flatMap((id) => takers.filter(({ app }) => app.id === id)) : takers.slice(0, 2);
  toast.success(k("Saved {name}", { name }), {
    id: "saved",
    description: readableSize(blob.size),
    duration: wanted.length ? 12_000 : 5000,
    more: wanted.length ? (
      <span className="k-next">
        {wanted.slice(0, 3).map(({ app, does }) => (
          <button key={app.id} type="button" onClick={() => void deliver(app, [file])}>
            <img src={`/kit/icons/${app.id}.svg`} alt="" width={20} height={20} />
            {k(does)}
          </button>
        ))}
      </span>
    ) : undefined,
  });
}
