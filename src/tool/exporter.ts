"use client";
import { useCallback, useState } from "react";
import type { FileKind } from "@/audio/settings";
import { wavSize } from "@/audio/wav";
import { Problem, type Written } from "@/engine/orders";
import { t } from "@/i18n";
import { fileName, readableSize, save, toast } from "@/kit";
import { kindNames } from "@/rack/Format";
import { stemOf, useBench } from "./bench";

const endings: Record<FileKind, [ending: string, type: string]> = { wav: ["wav", "audio/wav"], flac: ["flac", "audio/flac"], opus: ["opus", "audio/ogg"], aac: ["m4a", "audio/mp4"] };

export type Exporter = {
  /** From 0 to 1 while a file is written. */
  part: number | null;
  /** What was measured in the last file of this recording. */
  last: Written | null;
  name: string;
  like: { name: string; type: string };
  size: string;
  make: () => Promise<File | null>;
  download: () => Promise<boolean>;
  cancel: () => void;
};

export function useExporter(): Exporter {
  const { engine, take, live, sound, edit, output, title, seconds, weighed } = useBench();
  const [part, setPart] = useState<number | null>(null);
  const [last, setLast] = useState<{ take: number; written: Written } | null>(null);
  const { kind, bits, bitrate } = output;
  const [ending, type] = endings[kind];
  const stem = take ? stemOf(take.source) : "";
  const name = fileName(title ?? stem, ending, stem || "recording");
  const opened = take?.opened;
  const channels = sound.mono ? 1 : (opened?.channels ?? 1);
  const frames = Math.round(seconds * (opened?.rate ?? 44_100));
  const size = kind === "wav" ? readableSize(wavSize(frames, channels, bits)) : kind === "flac" ? t("less than {size}", { size: readableSize(wavSize(frames, channels, bits)) }) : t("about {size}", { size: readableSize((seconds * bitrate * 1000) / 8) });

  const make = useCallback(async (): Promise<File | null> => {
    if (!live) return null;
    setPart(0);
    try {
      const written = await engine.ask("write", { sound, edit, output }, { lane: "write", urgent: 2, progress: setPart });
      if (!written) return null;
      setLast({ take: take?.id ?? 0, written: { ...written, parts: [] } });
      return new File(written.parts, name, { type: written.type });
    } catch (error) {
      const encoder = error instanceof Problem && error.reason === "encoder";
      toast.error(t("The file could not be written."), { description: encoder ? t("This browser could not encode {kind}. Choose WAV or FLAC.", { kind: kindNames[kind] }) : t("Your settings are kept. Reload the page and try again.") });
      return null;
    } finally {
      setPart(null);
    }
  }, [engine, take, live, sound, edit, output, name, kind]);
  const download = useCallback(async () => {
    const file = await make();
    if (!file) return false;
    save(file, file.name);
    return true;
  }, [make]);
  // A cheap order in the same lane takes the place of the long one.
  const cancel = useCallback(() => void engine.ask("kinds", {}, { lane: "write" }), [engine]);
  return { part, last: live && weighed && last?.take === take?.id ? (last?.written ?? null) : null, name, like: { name, type }, size, make, download, cancel };
}
