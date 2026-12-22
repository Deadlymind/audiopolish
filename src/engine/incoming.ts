// What the home page and the page for many files hand to the editor: files, or
// the sample with the settings a visitor made.
import type { Edit, Sound } from "@/audio/settings";
import { readKey, removeKey, writeKey } from "@/kit";
import { expectOwn } from "./expects";
import type { SampleName } from "./orders";

export type Incoming = { file?: File; sample?: SampleName; sound?: Sound; edit?: Edit };
const editor = "incoming";
const batch = "incoming-many";

/** False when this device refuses to store anything. Then the page has to be opened without it. */
const leave = async (key: string, value: unknown): Promise<boolean> => {
  try {
    await writeKey(key, value);
    return true;
  } catch {
    return false;
  }
};
const collect = async <T>(key: string): Promise<T | null> => {
  try {
    const value = await readKey<T>(key);
    if (value === undefined) return null;
    await removeKey(key);
    return value;
  } catch {
    return null;
  }
};

export function leaveForEditor(what: Incoming): Promise<boolean> {
  expectOwn("editor", true);
  return leave(editor, what);
}
export const collectForEditor = (): Promise<Incoming | null> => collect<Incoming>(editor);
export function leaveForBatch(files: File[]): Promise<boolean> {
  expectOwn("batch", true);
  return leave(batch, files);
}
export const collectForBatch = (): Promise<File[] | null> => collect<File[]>(batch);

/** File types for the picker, the drop area and "Open with". */
export const soundFiles = ".wav,.mp3,.m4a,.aac,.ogg,.oga,.opus,.flac,.webm,.mp4,audio/*";

const treatment = "incoming-treatment";
export const leaveTreatment = (sound: Sound): Promise<boolean> => leave(treatment, sound);
export const collectTreatment = (): Promise<Sound | null> => collect<Sound>(treatment);
