"use client";
import { Pause, Play } from "lucide-react";
import { t } from "@/i18n";
import { useLocale } from "@/use-locale";
import { useDemo } from "./demo";

/** Starts and stops the sample. Every section that changes the sound has one within reach. */
export function PlaySample({ name, before }: { /** What it says while nothing plays. */ name: string; /** Runs before playback starts. */ before?: () => void }) {
  useLocale();
  const { opened, player, playing } = useDemo();
  const on = playing.state !== "stopped";
  return (
    <button
      type="button"
      className="key big listen"
      disabled={!opened}
      onClick={() => {
        if (!on) before?.();
        player.toggle();
      }}
    >
      {on ? <Pause size={20} aria-hidden="true" /> : <Play size={20} aria-hidden="true" />}
      {on ? t("Pause") : name}
    </button>
  );
}
