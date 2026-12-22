"use client";
import type { Program } from "@/audio/settings";
import { t } from "@/i18n";
import { Choice } from "./Controls";

/** The kind of recording, in the words of the page. */
export function Kinds({ value, set }: { value: Program; set: (program: Program) => void }) {
  return (
    <Choice<Program>
      label={t("Kind of recording")}
      value={value}
      set={set}
      options={[
        { value: "voice", name: t("Voice") },
        { value: "music", name: t("Music") },
        { value: "soft", name: t("Soft") },
      ]}
    />
  );
}

/** What the knob does for it. */
export function aboutKind(program: Program): string {
  if (program === "voice") return t("Cleans strongly, quietens the gaps between words and mixes to one channel.");
  if (program === "music") return t("Leaves the noise alone. Takes out rumble and sets the loudness.");
  return t("Cleans a little, rounds off the highs and stays quieter.");
}
