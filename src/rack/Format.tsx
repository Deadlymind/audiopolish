"use client";
import type { FileKind, Output } from "@/audio/settings";
import { t } from "@/i18n";
import { useLocale } from "@/use-locale";
import { Choice } from "./Controls";

export const kindNames: Record<FileKind, string> = { wav: "WAV", flac: "FLAC", opus: "Opus", aac: "M4A" };
const rates = [64, 96, 128, 192, 256] as const;

/** Kind of file, and how exact or how small it is. */
export function Format({ output, set, kinds }: { output: Output; set: (change: Partial<Output>) => void; kinds: readonly FileKind[] }) {
  useLocale();
  const { kind, bits, bitrate } = output;
  return (
    <>
      <Choice<FileKind> label={t("File type")} value={kind} set={(next) => set({ kind: next })} options={kinds.map((value) => ({ value, name: kindNames[value] }))} />
      {kind === "wav" || kind === "flac" ? (
        <Choice<16 | 24>
          label={t("Bit depth")}
          value={bits}
          set={(next) => set({ bits: next })}
          options={[
            { value: 16, name: t("16 bits") },
            { value: 24, name: t("24 bits") },
          ]}
        />
      ) : (
        <label className="naming">
          <span>{t("Data rate")}</span>
          <select value={bitrate} onChange={(event) => set({ bitrate: Number(event.currentTarget.value) })}>
            {rates.map((rate) => (
              <option key={rate} value={rate}>
                {t("{value} kbit/s", { value: rate })}
              </option>
            ))}
          </select>
        </label>
      )}
    </>
  );
}
