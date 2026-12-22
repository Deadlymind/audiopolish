"use client";
// The modules of the rack, in the order the sound passes them.
import { type ReactNode, useMemo } from "react";
import { type Hum, limits, ownMono, type Program, polished, type Sound, targets } from "@/audio/settings";
import { useNewest } from "@/engine/newest";
import { plural, t } from "@/i18n";
import { Choice, Control, Switch } from "@/rack/Controls";
import { useSize } from "@/rack/frames";
import { Graph, type Material } from "@/rack/Graph";
import type { GraphKind } from "@/rack/graphs";
import { Knob } from "@/rack/Knob";
import { clock, digits, inDecibels, inLufs } from "@/rack/numbers";
import { spectrumOf } from "@/rack/paint";
import { useLocale } from "@/use-locale";
import { useBench } from "./bench";

export const panels = ["polish", "noise", "cuts", "gate", "level", "limiter", "lengths"] as const;
export type Panel = (typeof panels)[number];

function Module({ id, name, on, set, children }: { id: Panel; name: string; on?: boolean; set?: (on: boolean) => void; children: ReactNode }) {
  return (
    <section className="module plate" data-panel={id} aria-labelledby={`${id}-title`}>
      <header>
        <h2 className="engraved" id={`${id}-title`}>
          {name}
        </h2>
        {set && <Switch small on={Boolean(on)} set={set} label={name} />}
      </header>
      {children}
    </section>
  );
}

/** The same settings with one module changed by hand. */
function useSetting() {
  const { changeSound } = useBench();
  return <K extends "noise" | "cuts" | "gate" | "level" | "limiter">(module: K, part: Partial<Sound[K]>, label = `${module}.${Object.keys(part).join()}`) => changeSound((now) => ({ ...now, byHand: true, [module]: { ...now[module], ...part } }), label);
}

function Drawing({ kind, material, gain }: { kind: GraphKind; material: Material; gain: number }) {
  const { sound, changeSound } = useBench();
  const [frame, { width }] = useSize<HTMLDivElement>();
  return (
    <div className="drawing" ref={frame}>
      <Graph kind={kind} sound={sound} gain={gain} change={changeSound} material={material} width={width} height={128} />
    </div>
  );
}

function Polish() {
  const { take, sound, changeSound } = useBench();
  const { program, amount } = sound;
  const facts = take?.opened.facts;
  const turn = (next: Program, to: number) =>
    changeSound((now) => {
      const fresh = polished(next, to, facts, now.noise.quiet);
      // Mono or stereo is chosen with the file. A choice made there stays.
      return ownMono(now) ? { ...fresh, mono: now.mono } : fresh;
    }, "polish");
  return (
    <Module id="polish" name={t("Polish")}>
      <Knob value={amount} set={(to) => turn(program, to)} label={t("Polish")} text={t("{value} percent", { value: amount })} />
      <Choice
        label={t("Kind of recording")}
        value={program}
        set={(next) => turn(next, amount || 70)}
        options={[
          { value: "voice", name: t("Voice") },
          { value: "music", name: t("Music") },
          { value: "soft", name: t("Soft") },
        ]}
      />
      <p className="hint">{sound.byHand ? t("Changed by hand. Turning the knob sets all modules again.") : amount ? t("Sets all modules together.") : t("Turn the knob up to polish the recording.")}</p>
    </Module>
  );
}

function Noise() {
  const { take, sound, changeSound, weighed } = useBench();
  const set = useSetting();
  const { noise } = sound;
  const found = take?.opened.facts.quiet ?? null;
  const quiet = noise.quiet ?? found;
  const count = weighed?.clicks.length ?? 0;
  return (
    <Module id="noise" name={t("Noise")} on={noise.on} set={(on) => set("noise", { on, reduction: on && !noise.reduction ? 18 : noise.reduction })}>
      <Control label={t("Reduction")} value={noise.reduction} set={(reduction) => set("noise", { reduction, on: true })} min={limits.reduction[0]} max={limits.reduction[1]} step={limits.reduction[2]} decimals={1} unit="dB" />
      <Control label={t("Sensitivity")} value={noise.sensitivity} set={(sensitivity) => set("noise", { sensitivity })} min={limits.sensitivity[0]} max={limits.sensitivity[1]} step={limits.sensitivity[2]} decimals={1} unit="dB" />
      <Control
        label={t("Click repair")}
        value={noise.clicks}
        set={(clicks) => set("noise", { clicks })}
        min={0}
        max={100}
        none={{ value: 0, word: t("Off") }}
      />
      <p className="hint">{quiet ? t("Learned from {from} to {to}.", { from: clock(quiet.from, 1), to: clock(quiet.to, 1) }) : t("No quiet stretch was found. Mark one on the wave, then choose “Learn the noise here”.")}</p>
      {count > 0 && <p className="hint">{plural(count, "{count} click repaired.", "{count} clicks repaired.")}</p>}
      {noise.quiet && found && (
        <button type="button" className="plain" onClick={() => changeSound((now) => ({ ...now, noise: { ...now.noise, quiet: null } }), "noise.quiet")}>
          {t("Use the quietest stretch")}
        </button>
      )}
    </Module>
  );
}

function Cuts({ material }: { material: Material }) {
  const { sound } = useBench();
  const set = useSetting();
  const { cuts } = sound;
  return (
    <Module id="cuts" name={t("Cuts")} on={cuts.on} set={(on) => set("cuts", { on })}>
      <Drawing kind="cuts" material={material} gain={0} />
      <Control label={t("Low cut")} value={cuts.low} set={(low) => set("cuts", { low, on: true })} min={0} max={limits.low[1]} unit="Hz" none={{ value: 0, word: t("Off") }} fader={false} />
      <Control label={t("High cut")} value={cuts.high || limits.high[1]} set={(high) => set("cuts", { high: high >= limits.high[1] ? 0 : high, on: true })} min={limits.high[0]} max={limits.high[1]} step={10} unit="Hz" none={{ value: limits.high[1], word: t("Off") }} fader={false} />
      <div className="row">
        <span id="hum-label">{t("Mains hum")}</span>
        <Choice<Hum>
          label={t("Mains hum")}
          value={cuts.on ? cuts.hum : 0}
          set={(hum) => set("cuts", { hum, on: true })}
          options={[
            { value: 0, name: t("Off") },
            { value: 50, name: "50 Hz" },
            { value: 60, name: "60 Hz" },
          ]}
        />
      </div>
    </Module>
  );
}

function Gate({ material }: { material: Material }) {
  const { sound } = useBench();
  const set = useSetting();
  const { gate } = sound;
  return (
    <Module id="gate" name={t("Gate")} on={gate.on} set={(on) => set("gate", { on, range: on && !gate.range ? 12 : gate.range })}>
      <Drawing kind="gate" material={material} gain={0} />
      <Control label={t("Threshold")} value={gate.threshold} set={(threshold) => set("gate", { threshold, on: true })} min={limits.threshold[0]} max={limits.threshold[1]} step={0.5} decimals={1} unit="dB" fader={false} />
      <Control label={t("Reduction")} value={gate.range} set={(range) => set("gate", { range, on: true })} min={0} max={limits.range[1]} unit="dB" fader={false} />
      <p className="hint">{t("Turns down everything quieter than the threshold.")}</p>
    </Module>
  );
}

function Level({ material }: { material: Material }) {
  const { sound, weighed } = useBench();
  const set = useSetting();
  const { level } = sound;
  const after = weighed?.after;
  return (
    <Module id="level" name={t("Level")} on={level.on} set={(on) => set("level", { on })}>
      <Drawing kind="level" material={material} gain={level.on ? (after?.gain ?? 0) : 0} />
      <Choice
        label={t("What to set")}
        value={level.mode}
        set={(mode) => set("level", { mode, on: true })}
        options={[
          { value: "loudness", name: t("Loudness") },
          { value: "peak", name: t("Peak") },
          { value: "gain", name: t("Gain") },
        ]}
      />
      {level.mode === "loudness" ? (
        <>
          <Control label={t("Target")} value={level.target} set={(target) => set("level", { target, on: true })} min={limits.target[0]} max={limits.target[1]} step={0.1} decimals={1} unit="LUFS" fader={false} />
          <Targets />
        </>
      ) : level.mode === "peak" ? (
        <Control label={t("Target peak")} value={level.peak} set={(peak) => set("level", { peak, on: true })} min={limits.peak[0]} max={0} step={0.1} decimals={1} unit="dBTP" fader={false} />
      ) : (
        <Control label={t("Gain")} value={level.gain} set={(gain) => set("level", { gain, on: true })} min={limits.gain[0]} max={limits.gain[1]} step={0.1} decimals={1} unit="dB" fader={false} />
      )}
      {after && level.on && !after.reached && <p className="hint warn">{t("Out of reach: at most {value} without crushing the peaks.", { value: inLufs(after.loudness) })}</p>}
    </Module>
  );
}

const targetNames = () => ({ broadcast: t("Broadcast"), podcast: t("Podcast"), streaming: t("Streaming") });
function Targets() {
  const { sound } = useBench();
  const set = useSetting();
  const names = targetNames();
  return (
    <fieldset className="aims" aria-label={t("Loudness for")}>
      {targets.map(({ id, value }) => (
        <button key={id} type="button" className="plain" aria-pressed={sound.level.on && Math.abs(sound.level.target - value) < 0.05} onClick={() => set("level", { target: value, on: true }, "level.target")}>
          <span>{names[id]}</span> <span data-user-content="">{digits(value)}</span>
        </button>
      ))}
    </fieldset>
  );
}

function Limiter({ material }: { material: Material }) {
  const { sound, weighed } = useBench();
  const set = useSetting();
  const { limiter, level } = sound;
  const after = weighed?.after;
  return (
    <Module id="limiter" name={t("Limiter")} on={limiter.on} set={(on) => set("limiter", { on })}>
      <Drawing kind="limiter" material={material} gain={level.on ? (after?.gain ?? 0) : 0} />
      <Control label={t("Ceiling")} value={limiter.ceiling} set={(ceiling) => set("limiter", { ceiling, on: true })} min={limits.ceiling[0]} max={0} step={0.1} decimals={1} unit="dBTP" fader={false} />
      {after && (limiter.on || after.clips === 0) && <p className="hint">{after.reduction > 0.05 ? t("Turns the highest peaks down by up to {value}.", { value: inDecibels(after.reduction, 1) }) : t("No peak reaches the ceiling.")}</p>}
      {after && !limiter.on && after.clips > 0 && <p className="hint warn">{plural(after.clips, "{count} place is louder than a file can hold. Switch the limiter on.", "{count} places are louder than a file can hold. Switch the limiter on.")}</p>}
    </Module>
  );
}

const small = { width: 200, height: 96 };
export function Modules({ lengths }: { lengths: ReactNode }) {
  useLocale();
  const { engine, take, live, weighed } = useBench();
  // The spectrum behind the curve of the cuts: of the recording, not of the result.
  const order = useMemo(() => (take && live ? { id: take.id, look: { from: 0, to: Math.min(take.opened.seconds, 600), ...small, low: 40, high: 16_000 } } : null), [take, live]);
  const heard = useNewest(order, ({ look }) => engine.ask("picture", { sound: null, look }, { urgent: 1 }), true);
  const spectrum = useMemo(() => (heard && heard.input.id === take?.id ? spectrumOf(heard.output, small.width, small.height) : null), [heard, take]);
  const levels = weighed?.levels ?? null;
  const material = useMemo<Material>(() => ({ spectrum, levels }), [spectrum, levels]);
  return (
    <>
      <Polish />
      <Noise />
      <Cuts material={material} />
      <Gate material={material} />
      <Level material={material} />
      <Limiter material={material} />
      <section className="module lengths plate" data-panel="lengths" aria-label={t("Length")}>
        {lengths}
      </section>
    </>
  );
}
