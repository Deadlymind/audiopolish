"use client";
import { Pause, Play, Repeat, Square } from "lucide-react";
import { useCallback, useEffect, useRef } from "react";
import { t } from "@/i18n";
import { Choice, Switch } from "@/rack/Controls";
import { useFrames } from "@/rack/frames";
import { clock } from "@/rack/numbers";
import { useLocale } from "@/use-locale";
import { useBench } from "./bench";

export function PlayKey({ big }: { big?: boolean }) {
  useLocale();
  const { take, player, playing } = useBench();
  const on = playing.state !== "stopped";
  return (
    <button type="button" className={big ? "key big play" : "key square play"} aria-label={on ? t("Pause") : t("Play")} disabled={!take} onClick={() => player.toggle()}>
      {on ? <Pause size={22} aria-hidden="true" /> : <Play size={22} aria-hidden="true" />}
    </button>
  );
}

/** Runs without React, as often as the screen is drawn. */
function Clock() {
  const { player, playing, seconds } = useBench();
  const digits = useRef<HTMLSpanElement>(null);
  const show = useCallback(() => {
    if (digits.current) digits.current.textContent = clock(player.position(), 1);
  }, [player]);
  useFrames(playing.state === "playing", show);
  // biome-ignore lint/correctness/useExhaustiveDependencies: a jump changes the clock while nothing plays
  useEffect(show, [show, playing.position, playing.state]);
  return (
    <p className="clock glass" data-user-content="" data-ltr="" aria-hidden="true">
      <span ref={digits}>0:00.0</span> <small>/ {clock(seconds, 1)}</small>
    </p>
  );
}

export function Transport() {
  useLocale();
  const { take, player, playing, sound, weighed } = useBench();
  const { monitor, loop, matched } = playing;
  const nothing = !sound.noise.on && !(weighed?.clicks.length ?? 0);
  return (
    <div className="transport">
      <div className="keys">
        <PlayKey big />
        <button type="button" className="key big stop" aria-label={t("Stop")} title={t("Stop")} disabled={!take} onClick={() => player.stop()}>
          <Square size={19} aria-hidden="true" />
        </button>
        <button type="button" className="key big stop" aria-label={t("Loop")} title={t("Loop")} aria-pressed={loop} disabled={!take} onClick={() => player.listen({ loop: !loop })}>
          <Repeat size={20} aria-hidden="true" />
        </button>
        <Clock />
      </div>
      <div className="listening">
        <Choice
          label={t("What you hear")}
          value={monitor}
          set={(next) => player.listen({ monitor: next })}
          options={[
            { value: "result", name: t("Result") },
            { value: "original", name: t("Original") },
            { value: "removed", name: t("What is removed") },
          ]}
        />
        {monitor === "removed" && nothing ? (
          <p className="hint">{t("Nothing is removed yet. Switch the noise module on.")}</p>
        ) : (
          <Switch small on={matched} set={(on) => player.listen({ matched: on })}>
            <span>{t("Original as loud as the result")}</span>
          </Switch>
        )}
      </div>
    </div>
  );
}
