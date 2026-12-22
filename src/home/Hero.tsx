"use client";
import { FolderOpen } from "lucide-react";
import { useCallback } from "react";
import { meterStep } from "@/audio/grains";
import { targetOf } from "@/audio/settings";
import { leaveForEditor } from "@/engine/incoming";
import { t } from "@/i18n";
import { toast, useCommands } from "@/kit";
import { Switch } from "@/rack/Controls";
import { Ears } from "@/rack/Ears";
import { Dial } from "@/rack/Knob";
import { Needle } from "@/rack/Needle";
import { inLufs } from "@/rack/numbers";
import { useLocale } from "@/use-locale";
import { useDemo } from "./demo";
import { PlaySample } from "./PlaySample";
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
  const { first, sound, turn, now, before, weighed, player, playing, listen, opened, edit } = useDemo();
  const original = playing.monitor === "original";
  const { loudness, noise } = (original ? before : now) ?? first;
  const moving = playing.state === "playing";
  const live = useCallback(() => {
    const meters = original ? weighed?.meters.before : weighed?.meters.after;
    return meters?.loudness[Math.min(meters.loudness.length - 1, Math.floor(player.position() / meterStep))] ?? -80;
  }, [weighed, original, player]);
  useCommands([
    { id: "play", title: playing.state === "stopped" ? t("Play the sample") : t("Pause"), group: t("Listen"), keys: "space", run: () => player.toggle(), when: Boolean(opened) },
    { id: "bypass", title: t("Bypass effects"), group: t("Listen"), run: () => listen(original ? "result" : "original"), when: Boolean(opened) },
  ]);
  const { amount, level } = sound;
  return (
    <section className="hero">
      <div className="plate eared unit">
        <Ears />
        <h1 className="engraved">Turn it up, the noise goes down.</h1>
        <Scope />
        <div className="needles">
          <Needle label={t("Loudness")} text={inLufs(loudness)} unit="LUFS" low={-42} high={-4} marks={[-40, -30, -20, -10]} goal={level.own ? level.target : targetOf("voice", true)} value={loudness} live={moving ? live : null} />
          <Needle label={t("Noise")} text={inLufs(noise, -100)} unit="LUFS" low={-82} high={-22} marks={[-80, -60, -40]} value={noise} />
        </div>
        <div className="polish">
          <Dial value={amount} set={turn} />
        </div>
        {/* Last, as on a phone: there the page grows downwards while it arrives, and nothing has to make room. */}
        <div className="unit-keys">
          <PlaySample name={t("Play")} />
          <Switch on={original} set={(on) => listen(on ? "original" : "result")} disabled={!opened}>
            <span>{t("Bypass")}</span>
          </Switch>
          <OpenButton pick={pick} />
        </div>
      </div>
      <div className="lead">
        <p>AudioPolish takes hum, hiss and clicks out of a recording, brings it to the loudness you need and saves it as a new file. All of it happens on this device.</p>
        <p>
          <span>The sample is spoken by a small synthesizer into a bad microphone.</span>{" "}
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
