// Where the editor keeps its work on this device. The recording is written once,
// the settings whenever they change.
import { removeKey } from "@/kit";
import { expectOwn } from "./expects";

export const recordingKey = "recording";
export const settingsKey = "treatment";
export const batchKey = "many-treatment";
/** Larger recordings are not kept: writing them would take longer than opening them again. */
export const mostKept = 300_000_000;

export async function forgetWork(): Promise<void> {
  expectOwn("editor", false);
  for (const key of [recordingKey, settingsKey, batchKey, "incoming", "incoming-many", "incoming-treatment"]) await removeKey(key);
}
