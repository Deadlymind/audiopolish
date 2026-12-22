"use client";
import { FolderOpen, Pause, Play } from "lucide-react";
import { useCallback } from "react";
import { meterStep } from "@/audio/grains";
import { leaveForEditor } from "@/engine/incoming";
import { t } from "@/i18n";
import { toast, useCommands } from "@/kit";
import { Switch } from "@/rack/Controls";
import { Ears } from "@/rack/Ears";
import { Knob } from "@/rack/Knob";
import { Needle } from "@/rack/Needle";
import { inLufs } from "@/rack/numbers";
import { useLocale } from "@/use-locale";
import { useDemo } from "./demo";
import { Scope } from "./Scope";

export function OpenButton({ pick }: { pick: () => void }) {
  return (
    <button type="button" className="key main big" onClick={pick}>
      <FolderOpen size={20} aria-hidden="true" />
      Open a recording
    </button>
  );
}

export function Hero({ pick }: { pick: () => void }) {
  useLocale();
  const { sound, turn, now, before, weighed, player, playing, listen, opened, edit } = useDemo();
  const original = playing.monitor === "original";
  const view = original ? before : now;
  const moving = playing.state === "playing";
  const live = useCallback(() => {
    const meters = original ? weighed?.meters.before : weighed?.meters.after;
    return meters?.loudness[Math.min(meters.loudness.length - 1, Math.floor(player.position() / meterStep))] ?? -80;
  }, [weighed, original, player]);
  const toggle = () => player.toggle();
  useCommands([
    { id: "play", title: moving ? t("Pause") : t("Play the sample"), group: t("Listen"), keys: "space", run: toggle, when: Boolean(opened) },
    { id: "bypass", title: t("Bypass effects"), group: t("Listen"), run: () => listen(original ? "result" : "original"), when: Boolean(opened) },
  ]);
  const amount = sound.amount;
  return (
    <section className="hero">
      <div className="plate eared unit">
        <Ears />
        <h1 className="engraved">Turn it up, the noise goes down.</h1>
        <Scope />
        <div className="unit-keys">
          <button type="button" className="key big" disabled={!opened} onClick={toggle}>
            {moving ? <Pause size={20} aria-hidden="true" /> : <Play size={20} aria-hidden="true" />}
            {moving ? t("Pause") : t("Play")}
          </button>
          <Switch on={original} set={(on) => listen(on ? "original" : "result")} disabled={!opened}>
            <span>{t("Bypass")}</span>
          </Switch>
          <OpenButton pick={pick} />
        </div>
        <div className="needles">
          <Needle label={t("Loudness")} text={inLufs(view?.loudness ?? -80)} unit="LUFS" low={-42} high={-4} marks={[-40, -30, -20, -10]} goal={-16} value={view?.loudness ?? -80} live={moving ? live : null} />
          <Needle label={t("Noise")} text={inLufs(view?.noise ?? -80)} unit="LUFS" low={-82} high={-22} marks={[-80, -60, -40]} value={view?.noise ?? -80} />
        </div>
        <div className="polish">
          <Knob value={amount} set={turn} label={t("Polish")} text={t("{value} percent", { value: amount })} />
          <p className="engraved" aria-hidden="true">
            {t("Polish")}
          </p>
        </div>
      </div>
      <div className="lead">
        <p>AudioPolish takes hum, hiss and clicks out of a recording, brings it to the loudness you need and saves it as a new file. All of it happens on this device.</p>
        <p>
          The sample is spoken by a small synthesizer into a bad microphone.{" "}
          <a
            href="/editor/"
            onClick={(event) => {
              if (event.metaKey || event.ctrlKey || event.shiftKey) return;
              event.preventDefault();
              void leaveForEditor({ sample: "voice", sound, edit }).then((kept) => {
                if (!kept) toast.error(t("This browser stores nothing, so the editor opens with its own settings."));
                location.href = "/editor/";
              });
            }}
          >
            Open it in the editor
          </a>
        </p>
      </div>
    </section>
  );
}
