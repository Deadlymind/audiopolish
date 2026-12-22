import type { Facts } from "@/audio/settings";
import { t } from "@/i18n";
import { mostSamples } from "./decode";
import type { Trouble } from "./orders";

/** What is out of the ordinary with a recording. Without these words its result would be a riddle. */
export function remarkOn({ loudness, side }: Pick<Facts, "loudness" | "side">, mono: boolean): string | null {
  if (!Number.isFinite(loudness)) return t("There is no sound in this recording.");
  if (!mono || side === null) return null;
  return side ? t("Only the right side is used: together the two sides cancel each other out.") : t("Only the left side is used: together the two sides cancel each other out.");
}

/** Why a recording could not be opened, and what to do about it. */
export function reasonFor(reason: Trouble, name: string): [what: string, next: string] {
  const file = name || t("The recording");
  if (reason === "short") return [t("{name} is too short.", { name: file }), t("There has to be at least a tenth of a second of sound.")];
  if (reason === "long") return [t("{name} is too long for this device.", { name: file }), t("There is room for {minutes} minutes in mono or half of that in stereo. Split the recording and open the parts.", { minutes: Math.floor(mostSamples() / 44_100 / 60) })];
  if (reason === "unreadable") return [t("This browser cannot read {name}.", { name: file }), t("The file may be damaged, or of a kind the browser does not know. Save it as WAV, FLAC or MP3 and open it again.")];
  if (reason === "encoder") return [t("This browser could not write {name}.", { name: file }), t("Choose WAV or FLAC and try again.")];
  return [t("{name} could not be opened.", { name: file }), t("Reload the page and try again.")];
}
