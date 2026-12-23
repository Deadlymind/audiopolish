"use client";
// Every way a file can reach an app, in one place: the file picker, a drop
// anywhere on the page, a paste, "Open with" on the device, the share menu of
// a phone, and another Loadout app.
import { type ReactNode, useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import type { App } from "./apps";
import { receive } from "./handoff";
import { useKitText } from "./i18n";
import { isWriting } from "./keys";
import { toast } from "./toast";

export type How = "picked" | "dropped" | "pasted" | "opened" | "shared" | "sent";
export type Intake = {
  /** Ask for a file. Call it from a click. */
  pick: () => void;
  /** Put this somewhere on the page: the hidden file field and the veil that shows while dragging. */
  field: ReactNode;
  dragging: boolean;
};
type Options = {
  /** Endings and types, as for a file field: ".png,.jpg,image/*". */
  accept: string;
  /** Several at once, and whole folders when they are dropped. */
  multiple?: boolean;
  onFiles: (files: File[], how: How, from?: App) => void;
  /** What the veil says while a file is over the page: "Drop to add it to the video". */
  dropText: string;
  /** Take pasted files too. On by default. */
  paste?: boolean;
  /** False while the app cannot take files. */
  enabled?: boolean;
};

/** Whether a file field with this accept list would take the file. */
export function accepts(accept: string, file: { name: string; type: string }): boolean {
  const list = accept
    .split(",")
    .map((entry) => entry.trim().toLowerCase())
    .filter(Boolean);
  if (!list.length) return true;
  const fileName = file.name.toLowerCase();
  const type = file.type.toLowerCase();
  return list.some((entry) => (entry.startsWith(".") ? fileName.endsWith(entry) : entry.endsWith("/*") ? type.startsWith(entry.slice(0, -1)) : type === entry));
}

/** Files that a system puts into folders for itself. */
const own = /^(\.|__MACOSX$|Thumbs\.db$|desktop\.ini$)/i;
const most = 2000;

/** All files of dropped folders, in the order of their names. */
async function inside(entries: readonly FileSystemEntry[]): Promise<File[]> {
  const files: File[] = [];
  const walk = async (entry: FileSystemEntry): Promise<void> => {
    if (files.length >= most || own.test(entry.name)) return;
    if (entry.isFile) {
      files.push(await new Promise<File>((done, failed) => (entry as FileSystemFileEntry).file(done, failed)));
      return;
    }
    const reader = (entry as FileSystemDirectoryEntry).createReader();
    const list: FileSystemEntry[] = [];
    // A reader hands out a hundred at a time, and nothing once it is through.
    for (;;) {
      const some = await new Promise<FileSystemEntry[]>((done, failed) => reader.readEntries(done, failed));
      if (!some.length) break;
      list.push(...some);
    }
    list.sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));
    for (const one of list) await walk(one);
  };
  for (const entry of entries) await walk(entry);
  return files;
}

const carriesFiles = (event: DragEvent) => [...(event.dataTransfer?.types ?? [])].includes("Files");
type Launch = { files: readonly { getFile: () => Promise<File> }[] };
type LaunchWindow = Window & { launchQueue?: { setConsumer: (take: (launch: Launch) => void) => void } };

/** Files that the service worker kept from the phone's share menu. */
async function shared(): Promise<File[]> {
  const cache = await caches.open("loadout-shared");
  const files: File[] = [];
  for (const request of await cache.keys()) {
    const response = await cache.match(request);
    if (response) {
      const blob = await response.blob();
      files.push(new File([blob], decodeURIComponent(response.headers.get("x-name") ?? "file"), { type: blob.type }));
    }
    await cache.delete(request);
  }
  return files;
}

export function useIntake({ accept, multiple = false, onFiles, dropText, paste = true, enabled = true }: Options): Intake {
  const k = useKitText();
  const input = useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = useState(false);
  const [waiting, setWaiting] = useState<App | null>(null);
  const take = useRef<(files: File[], how: How, from?: App) => void>(() => undefined);

  // Set as soon as the page answers to anybody: a file chosen a moment before the other effects have run would be lost.
  useLayoutEffect(() => {
    take.current = (all, how, from) => {
      if (!enabled || !all.length) return;
      const good = all.filter((file) => accepts(accept, file));
      if (!good.length) {
        toast.error(k("{name} is not a file this app can open.", { name: all[0].name || "?" }), { description: k("It opens {list}.", { list: accept.split(",").filter((entry) => entry.trim().startsWith(".")).map((entry) => entry.trim().slice(1).toUpperCase()).join(", ") }) });
        return;
      }
      const bad = all.filter((file) => !good.includes(file)).map((file) => file.name);
      if (multiple && bad.length) toast(k("Not every file could be opened."), { description: k("Left out: {names}", { names: `${bad.slice(0, 3).join(", ")}${bad.length > 3 ? " …" : ""}` }) });
      if (!multiple && good.length > 1) toast(k("Only {name} was opened.", { name: good[0].name }), { description: k("This app takes one file at a time.") });
      onFiles(multiple ? good : good.slice(0, 1), how, from);
    };
  });

  useEffect(() => {
    let depth = 0;
    const enter = (event: DragEvent) => {
      if (!carriesFiles(event)) return;
      depth += 1;
      setDragging(true);
    };
    const over = (event: DragEvent) => {
      // Without this the browser would leave the page and open the file itself.
      if (carriesFiles(event)) event.preventDefault();
    };
    const leave = (event: DragEvent) => {
      if (!carriesFiles(event)) return;
      depth = Math.max(0, depth - 1);
      if (!depth) setDragging(false);
    };
    const drop = (event: DragEvent) => {
      depth = 0;
      setDragging(false);
      if (!carriesFiles(event) || event.defaultPrevented) return;
      event.preventDefault();
      // Both have to be read before the event is over.
      const files = [...(event.dataTransfer?.files ?? [])];
      const entries = [...(event.dataTransfer?.items ?? [])].flatMap((item) => (item.kind === "file" ? (item.webkitGetAsEntry?.() ?? []) : []));
      if (!multiple || !entries.some((entry) => entry.isDirectory)) take.current(files, "dropped");
      else
        void inside(entries)
          .catch(() => [])
          .then((found) => take.current(found.length ? found : files, "dropped"));
    };
    const pasted = (event: ClipboardEvent) => {
      const files = [...(event.clipboardData?.files ?? [])];
      if (!paste || !files.length || event.defaultPrevented) return;
      // Copied cells carry both text and a picture of them: while writing, the text wins.
      if (isWriting(event.target) && event.clipboardData?.types.includes("text/plain")) return;
      event.preventDefault();
      take.current(files, "pasted");
    };
    window.addEventListener("dragenter", enter);
    window.addEventListener("dragover", over);
    window.addEventListener("dragleave", leave);
    window.addEventListener("drop", drop);
    window.addEventListener("paste", pasted);
    return () => {
      window.removeEventListener("dragenter", enter);
      window.removeEventListener("dragover", over);
      window.removeEventListener("dragleave", leave);
      window.removeEventListener("drop", drop);
      window.removeEventListener("paste", pasted);
    };
  }, [paste, multiple]);

  useEffect(() => {
    (window as LaunchWindow).launchQueue?.setConsumer((launch) => {
      if (launch.files.length) void Promise.all(launch.files.map((handle) => handle.getFile())).then((files) => take.current(files, "opened"));
    });
    const address = new URL(location.href);
    if (address.searchParams.has("shared")) {
      address.searchParams.delete("shared");
      history.replaceState(history.state, "", address);
      void shared().then((files) => take.current(files, "shared"));
    }
    return receive((files, from) => take.current(files, "sent", from), setWaiting);
  }, []);

  const pick = useCallback(() => input.current?.click(), []);
  const field = (
    <>
      <input
        ref={input}
        type="file"
        hidden
        accept={accept}
        multiple={multiple}
        onChange={(event) => {
          const files = [...(event.currentTarget.files ?? [])];
          // The same file can then be picked twice in a row.
          event.currentTarget.value = "";
          take.current(files, "picked");
        }}
      />
      {dragging && enabled ? (
        <div className="k-veil" aria-hidden="true">
          <p>{dropText}</p>
        </div>
      ) : null}
      {waiting ? (
        <div className="k-waiting" role="status">
          {k("Waiting for the file from {app}", { app: waiting.name })}
        </div>
      ) : null}
    </>
  );
  return { pick, field, dragging };
}
