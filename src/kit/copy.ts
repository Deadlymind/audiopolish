"use client";
// The clipboard, for texts and pictures.
import { k } from "./i18n";
import { toast } from "./toast";

/**
 * Copies a text or a PNG picture and says so. A picture may still be in the
 * making: Safari only allows a copy during the click that asked for it.
 */
export async function copy(content: string | Blob | Promise<Blob>, message = k("Copied")): Promise<boolean> {
  let failed: unknown;
  try {
    if (typeof content === "string") await navigator.clipboard.writeText(content);
    else {
      const picture = Promise.resolve(content);
      picture.catch((error) => {
        failed = error ?? new Error("no picture");
      });
      await navigator.clipboard.write([new ClipboardItem({ "image/png": picture })]);
    }
    toast.success(message, { id: "copied", duration: 2500 });
    return true;
  } catch {
    if ((failed as Error | undefined)?.name === "AbortError") return false;
    if (failed) toast.error(k("The file could not be made."), { id: "copied" });
    else toast.error(k("The browser did not allow copying."), { id: "copied", description: k("Click the page once and try again.") });
    return false;
  }
}
