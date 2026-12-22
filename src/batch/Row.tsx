"use client";
import { Download, Pause, Play, X } from "lucide-react";
import { useEffect, useState } from "react";
import { reasonFor, remarkOn } from "@/engine/troubles";
import { t } from "@/i18n";
import { readableSize } from "@/kit";
import { Facts } from "@/rack/Facts";
import { useFrames } from "@/rack/frames";
import { clock, digits } from "@/rack/numbers";
import { useLocale } from "@/use-locale";
import { isFresh, type Item, nameOf, type Side } from "./items";
import type { Listening } from "./listening";

const low = -48;
const high = -4;
/** Where a loudness stands on the scale. */
export const place = (loudness: number) => `${((Math.min(high, Math.max(low, loudness)) - low) / (high - low)) * 100}%`;

/** Where a recording lies on the scale of loudness, and where it has moved to. */
function Track({ item: { facts, result }, target }: { item: Item; target: number | null }) {
  const [from, to] = [facts?.loudness, result?.loudness];
  return (
    <span className="track glass" data-ltr="" aria-hidden="true">
      {target !== null && <i className="goal" style={{ left: place(target) }} />}
      {from !== undefined && to !== undefined && <i className="way" style={{ left: place(Math.min(from, to)), width: `calc(${place(Math.max(from, to))} - ${place(Math.min(from, to))})` }} />}
      {from !== undefined && <i className="from" style={{ left: place(from) }} />}
      {to !== undefined && <i className="to" style={{ left: place(to) }} />}
    </span>
  );
}

function stateOf({ state, part, trouble, result, ...item }: Item, mark: string): string {
  if (state === "waiting") return t("Waiting");
  if (state === "reading") return t("Measuring {value} %", { value: Math.round(part * 100) });
  if (state === "working") return t("Polishing {value} %", { value: Math.round(part * 100) });
  if (trouble) return reasonFor(trouble, nameOf(item)).join(" ");
  if (!result) return t("Ready");
  return isFresh({ result }, mark) ? t("Done") : t("Made with the former settings");
}

/** Where it plays, to be moved by hand. */
function Place({ seconds, on, listening }: { seconds: number; on: boolean; listening: Listening }) {
  const [at, setAt] = useState(listening.place);
  useFrames(on, () => {
    const now = listening.place();
    if (Math.abs(now - at) >= 0.1) setAt(now);
  });
  useEffect(() => {
    if (!on) setAt(listening.place());
  }, [on, listening]);
  return (
    <div className="place" data-ltr="">
      <input
        type="range"
        className="fader"
        min={0}
        max={seconds}
        step={0.05}
        value={Math.min(seconds, at)}
        aria-label={t("Playback position")}
        aria-valuetext={clock(at, 1)}
        style={{ "--fill": `${(Math.min(seconds, at) / Math.max(0.1, seconds)) * 100}%` } as React.CSSProperties}
        onChange={(event) => {
          const to = Number(event.currentTarget.value);
          listening.seek(to);
          setAt(to);
        }}
      />
      <span className="number" data-user-content="">
        {clock(at, 1)} / {clock(seconds, 1)}
      </span>
    </div>
  );
}

type Props = {
  item: Item;
  /** The settings as they are now. */
  mark: string;
  mono: boolean;
  target: number | null;
  running: boolean;
  listening: Listening;
  download: () => void;
  remove: () => void;
};

/** One recording: what it is called, where its loudness was and is, and both versions to listen to. */
export function Row({ item, mark, mono, target, running, listening, download, remove }: Props) {
  useLocale();
  const { facts, result, state } = item;
  const name = nameOf(item);
  const failed = state === "failed";
  const said = stateOf(item, mark);
  const remark = failed || !facts ? null : remarkOn(facts, mono);
  const heard = listening.heard?.id === item.id ? listening.heard : null;
  const seconds = result?.seconds ?? item.seconds;
  const versions: [Side, string, number | undefined][] = [
    ["original", t("Original"), facts?.loudness],
    ["result", t("Result"), result?.loudness],
  ];
  return (
    <li data-state={state} data-trouble={item.trouble ?? undefined}>
      <div className="who">
        <strong data-user-content="" dir="auto">
          {name}
        </strong>
        <small data-user-content="">
          <Facts of={failed ? [said] : [seconds ? clock(seconds, 1) : "", result ? readableSize(result.file.size) : "", said].filter(Boolean)} />
        </small>
        {remark && <small className="remark">{remark}</small>}
      </div>
      {!failed && <Track item={item} target={target} />}
      {!failed && (
        <div className="versions">
          {versions.map(([side, word, loudness]) => {
            if (loudness === undefined) return <span key={side} />;
            const on = heard?.side === side && heard.on;
            return (
              <button key={side} type="button" className="plain number" data-side={side} aria-pressed={heard?.side === side} onClick={() => listening.toggle(item, side)}>
                {on ? <Pause size={16} aria-hidden="true" /> : <Play size={16} aria-hidden="true" />}
                <span className="unseen">{on ? t("Pause") : side === "original" ? t("Listen to the original of {name}", { name }) : t("Listen to the result of {name}", { name })}</span>
                <span className="version" aria-hidden="true">
                  {word}
                </span>
                <span data-user-content="" data-ltr="">
                  {digits(loudness, 1)}
                </span>
              </button>
            );
          })}
        </div>
      )}
      <div className="item-keys">
        {result && (
          <button type="button" className="plain square" aria-label={t("Download {name}", { name: result.file.name })} title={t("Download {name}", { name: result.file.name })} onClick={download}>
            <Download size={20} aria-hidden="true" />
          </button>
        )}
        <button type="button" className="plain square" aria-label={t("Remove {name}", { name })} title={t("Remove {name}", { name })} disabled={running} onClick={remove}>
          <X size={20} aria-hidden="true" />
        </button>
      </div>
      {heard && <Place seconds={heard.side === "result" ? (result?.seconds ?? 0) : item.seconds} on={heard.on} listening={listening} />}
      {(state === "working" || state === "reading") && <progress max={1} value={item.part} aria-label={said} />}
    </li>
  );
}
