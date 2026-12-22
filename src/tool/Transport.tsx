"use client";
// The keys under the window: playback, what is heard, and how the sound is shown.
import { Pause, Play, Repeat, Square, ZoomIn, ZoomOut } from "lucide-react";
import { useCallback, useEffect, useRef } from "react";
import type { Sound } from "@/audio/settings";
import { t } from "@/i18n";
import { Choice, Switch } from "@/rack/Controls";
import { useFrames } from "@/rack/frames";
import { clock } from "@/rack/numbers";
import { useLocale } from "@/use-locale";
import { useBench } from "./bench";

export function PlayKey({ big }: { big?: boolean }) {
  useLocale();
  const { live, player, playing } = useBench();
  const on = playing.state !== "stopped";
  return (
    <button type="button" className={big ? "key big play" : "key square play"} aria-label={on ? t("Pause") : t("Play")} disabled={!live} onClick={() => player.toggle()}>
      {on ? <Pause size={22} aria-hidden="true" /> : <Play size={22} aria-hidden="true" />}
    </button>
  );
}

function LoopKey({ big }: { big?: boolean }) {
  const { live, player, playing } = useBench();
  const { loop } = playing;
  return (
    <button type="button" className={big ? "key big stop" : "key square"} aria-label={t("Loop")} title={t("Loop")} aria-pressed={loop} disabled={!live} onClick={() => player.listen({ loop: !loop })}>
      <Repeat size={20} aria-hidden="true" />
    </button>
  );
}

/** Runs without React, as often as the screen is drawn. */
export function Clock() {
  const { player, playing, seconds } = useBench();
  const digits = useRef<HTMLSpanElement>(null);
  const show = useCallback(() => {
    if (digits.current) digits.current.textContent = clock(player.position(), 1);
  }, [player]);
  useFrames(playing.state === "playing", show);
  // biome-ignore lint/correctness/useExhaustiveDependencies: a jump changes the clock while nothing plays
  useEffect(show, [show, playing.position, playing.state]);
  return (
    <span className="time" aria-hidden="true">
      <span ref={digits}>0:00.0</span> <small>/ {clock(seconds, 1)}</small>
    </span>
  );
}

/** The two ways of looking at the sound, and the zoom. */
function Looks() {
  const { take, live, view, zoom, mode, setMode } = useBench();
  const whole = view.to - view.from >= (take?.opened.seconds ?? 1) - 0.001;
  return (
    <div className="looks">
      <Choice
        label={t("View")}
        value={mode}
        set={setMode}
        options={[
          { value: "wave", name: t("Waveform") },
          { value: "spectrum", name: t("Spectrogram") },
        ]}
      />
      <button type="button" className="key square" aria-label={t("Zoom out")} title={t("Zoom out")} disabled={whole} onClick={() => zoom(0.5)}>
        <ZoomOut size={20} aria-hidden="true" />
      </button>
      <button type="button" className="key square" aria-label={t("Zoom in")} title={t("Zoom in")} disabled={!live} onClick={() => zoom(2)}>
        <ZoomIn size={20} aria-hidden="true" />
      </button>
    </div>
  );
}

/** Whether "What is removed" has anything to play: noise, hum or clicks. */
export const removes = ({ noise, cuts }: Sound): boolean => (noise.on && (noise.reduction > 0 || noise.clicks > 0)) || (cuts.on && cuts.hum > 0);
export const nothingRemoved = (): string => t("Nothing is removed yet. Switch the noise module on.");

export function Transport() {
  useLocale();
  const { live, player, playing, sound } = useBench();
  const { monitor, matched } = playing;
  return (
    <div className="transport">
      <div className="keys">
        <PlayKey big />
        <button type="button" className="key big stop" aria-label={t("Stop")} title={t("Stop")} disabled={!live} onClick={() => player.stop()}>
          <Square size={19} aria-hidden="true" />
        </button>
        <LoopKey big />
        <p className="clock glass" data-user-content="" data-ltr="">
          <Clock />
        </p>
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
        <LoopKey />
      </div>
      <div className="matching" data-monitor={monitor}>
        {monitor === "removed" && !removes(sound) ? (
          <p className="hint">{nothingRemoved()}</p>
        ) : (
          <Switch small on={matched} set={(on) => player.listen({ matched: on })}>
            <span>{t("Original as loud as the result")}</span>
          </Switch>
        )}
      </div>
      <Looks />
    </div>
  );
}
