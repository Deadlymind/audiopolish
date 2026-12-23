"use client";
import { useEffect, useMemo, useRef, useState, type PointerEvent } from "react";
import {
  AudioLines,
  Download,
  Pause,
  Play,
  RotateCcw,
  Undo2,
  Redo2,
  Scissors,
  Square,
  Upload,
} from "lucide-react";
import { plural, rtl, t } from "@/i18n";
import { useLocale } from "@/use-locale";
import { decode } from "./decode";
import {
  AudioError,
  DurationError,
  clamp,
  download,
  message,
  timecode,
  wavName,
  wavStem,
} from "./media";
import {
  type PCM,
  type Mix,
  makeDemo,
  presets,
  lengthOf,
  dB,
  peakPairs,
  processAudio,
  encodeWav,
  copyPreview,
  frames,
  trimSilence,
  wavSize,
} from "./polish";
import "./studio.css";
import "./wave.css";

// Keep the minus sign next to the threshold in RTL text and native tooltips.
function trimText(key: string) {
  const text = t(key);
  return rtl() ? text.replace("−45 dBFS", "\u2066−45 dBFS\u2069") : text;
}

// Keep timecodes and editable numeric inputs exact. Only format readouts.
function audioDisplay(lang: string) {
  const number = (min: number, max = min) =>
    new Intl.NumberFormat(lang, {
      useGrouping: false,
      minimumFractionDigits: min,
      maximumFractionDigits: max,
    }).format;
  const decimal = number(0, 3);
  const tenths = number(1);
  const hundredths = number(2);
  return {
    decimal,
    seconds: (value: number) => t("{value} s", { value: decimal(value) }),
    hertz: (value: number) => t("{value} Hz", { value: decimal(value) }),
    kilohertz: (hz: number) => t("{value} kHz", { value: decimal(hz / 1000) }),
    decibels: (value: number) => t("{value} dB", { value: decimal(value) }),
    peak: (value: number) =>
      value === 0 ? "−∞" : tenths(Number(dB(value))),
    size: (bytes: number) =>
      bytes < 1000000
        ? tenths(bytes / 1000) + " " + t("KB")
        : hundredths(bytes / 1000000) + " " + t("MB"),
  };
}

function Slider({
  label,
  value,
  min = 0,
  max = 100,
  step = 1,
  caption,
  onChange,
}: {
  label: string;
  value: number;
  min?: number;
  max?: number;
  step?: number;
  caption: string;
  onChange: (v: number) => void;
}) {
  const title = t(label);
  return (
    <label className="cut-slider" translate="no">
      <span>
        {title} <output>{caption}</output>
      </span>
      <input
        type="range"
        aria-label={title}
        aria-valuetext={caption}
        value={value}
        min={min}
        max={max}
        step={step}
        onChange={(e) => onChange(+e.target.value)}
      />
    </label>
  );
}
const ms = (v: number) => Math.round(v * 1000) / 1000;
type Item = { name: string | null; pcm: PCM };
function sample() {
  return { name: null, pcm: makeDemo() };
}
function Waveform({
  pcm,
  view,
  busy,
  start,
  end,
  pos,
  onRange,
  onSeek,
}: {
  pcm: PCM;
  view: [number, number] | null;
  busy: boolean;
  start: number;
  end: number;
  pos: number;
  onRange: (a: number, b: number) => void;
  onSeek: (v: number) => void;
}) {
  const [left, right] = view ?? [0, lengthOf(pcm)];
  const span = right - left;
  const peaks = useMemo(
    () => peakPairs(pcm, 660, left, right),
    [pcm, left, right],
  );
  const wave = useRef<HTMLCanvasElement>(null);
  const dest = useRef<"start" | "end" | "head" | null>(null);
  const s = (start - left) / span,
    e = (end - left) / span;
  useEffect(() => {
    const c = wave.current?.getContext("2d");
    if (!c) return;
    const { width: w, height: h } = c.canvas;
    c.fillStyle = "#101d2b";
    c.fillRect(0, 0, w, h);
    c.fillStyle = "#123745";
    c.fillRect(s * w, 0, (e - s) * w, h);
    c.fillStyle = "#8abcd518";
    for (let i = 0; i < 48; i++) c.fillRect((i * w) / 48, 0, 1, h);
    for (let i = 1; i < 8; i++) c.fillRect(0, (i * h) / 8, w, 1);
    const fill = c.createLinearGradient(0, 0, w, 0);
    fill.addColorStop(0, "#76edf6");
    fill.addColorStop(0.59, "#61ecc6");
    fill.addColorStop(1, "#a5befc");
    const dx = w / peaks.length;
    for (let i = 0; i < peaks.length; i++) {
      const x = i * dx;
      c.fillStyle = x < s * w || x > e * w ? "#71859b" : fill;
      c.fillRect(
        x,
        (1 - peaks[i].hi) * h * 0.5,
        dx * 0.69,
        Math.max(3, (peaks[i].hi - peaks[i].lo) * h * 0.5),
      );
    }
  }, [peaks, s, e]);
  function track(ev: PointerEvent<HTMLDivElement>, begin: boolean) {
    if (busy || !ev.isPrimary || (begin && ev.button !== 0)) return;
    const rect = ev.currentTarget.getBoundingClientRect();
    const t = clamp((ev.clientX - rect.left) / rect.width);
    if (begin) {
      ev.currentTarget.setPointerCapture(ev.pointerId);
      dest.current =
        Math.min(Math.abs(t - s), Math.abs(t - e)) * rect.width < 22
          ? Math.abs(t - s) < Math.abs(t - e)
            ? "start"
            : "end"
          : t < s
            ? "start"
            : t > e
              ? "end"
              : "head";
    }
    const time = clamp(ms(left + t * span), left, right);
    if (dest.current === "start") onRange(Math.min(time, end - 0.05), end);
    if (dest.current === "end") onRange(start, Math.max(time, start + 0.05));
    if (dest.current === "head") onSeek(clamp(time, start, end));
  }
  return (
    <div className="ap-editor">
      <div
        className="ap-plot"
        onPointerDown={(ev) => track(ev, true)}
        onPointerMove={(ev) => {
          if (ev.currentTarget.hasPointerCapture(ev.pointerId))
            track(ev, false);
        }}
      >
        <canvas
          translate="no"
          aria-label={
            view ? t("Zoomed source waveform") : t("Full source waveform")
          }
          ref={wave}
          width={1980}
          height={540}
        />
        <span className="ap-handle" style={{ left: s * 100 + "%" }} />
        <span className="ap-handle ap-end" style={{ left: e * 100 + "%" }} />
        <span
          className="ap-playhead"
          style={{ left: ((pos - left) / span) * 100 + "%" }}
        />
      </div>
      <div className="ap-ruler">
        {(span < 2 ? [0, 0.5, 1] : [0, 0.25, 0.5, 0.75, 1]).map((v) => (
          <span key={v}>{timecode(left + span * v, span < 2 ? 3 : 1)}</span>
        ))}
      </div>
    </div>
  );
}
function Seconds({
  label,
  value,
  min = 0,
  max,
  onChange,
}: {
  label: string;
  value: number;
  min?: number;
  max: number;
  onChange: (v: number) => void;
}) {
  return (
    <label className="cut-label">
      {label}
      <input
        key={value}
        type="number"
        className="cut-input"
        min={ms(min)}
        step={0.001}
        max={ms(max)}
        defaultValue={ms(value)}
        onKeyDown={(e) => {
          if (e.key === "Escape") {
            e.currentTarget.value = String(ms(value));
            e.currentTarget.blur();
          }
          if (e.key === "Enter") e.currentTarget.blur();
        }}
        onBlur={(e) => {
          const v = e.target.valueAsNumber;
          if (Number.isFinite(v) && ms(v) !== ms(value)) onChange(ms(v));
          e.target.value = String(ms(value));
        }}
      />
    </label>
  );
}
type Edit = { start: number; end: number; mix: Mix; bits: 16 | 24 };

function limitFades(mix: Mix, max: number) {
  return {
    ...mix,
    fadeIn: Math.min(mix.fadeIn, max),
    fadeOut: Math.min(mix.fadeOut, max),
  };
}

export default function AudioPolish() {
  const lang = useLocale();
  const display = useMemo(() => audioDisplay(lang), [lang]);
  const [item, setItem] = useState<Item>(sample);
  const [customName, setCustomName] = useState<string | null>(null);
  const [fault, setFault] = useState<AudioError | null>(null);
  const [edit, setEdit] = useState<Edit>({
    start: 0,
    end: 12,
    mix: presets.Music,
    bits: 16,
  });
  const [past, setPast] = useState<Edit[]>([]);
  const [future, setFuture] = useState<Edit[]>([]);
  const drag = useRef<"begin" | "editing" | null>(null);
  const [view, setView] = useState<[number, number] | null>(null);
  const [loop, setLoop] = useState(false);
  const [bypass, setBypass] = useState(false);
  const [pos, setPos] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [busy, setBusy] = useState(false);
  const [meter, setMeter] = useState<{
    peak: number;
    clipped: number;
  } | null>(null);
  const [notice, setNotice] = useState("");
  const file = useRef<HTMLInputElement>(null);
  const current = useRef<{
    ctx: AudioContext;
    node: AudioBufferSourceNode;
    id: number;
    position: () => number;
  } | null>(null);
  const { pcm, name } = item;
  // Only the generated parts follow the locale. Preserve uploaded names and
  // user edits even when they happen to match a dictionary entry.
  const stem = name === null ? t("amber-keys") : name.replace(/\.[^.]+$/, "");
  const suggestion = stem + "-" + t("polished");
  const outputName = customName ?? suggestion;
  const { start, end, bits } = edit;
  const total = lengthOf(pcm);
  const duration = end - start;
  const fadeMax = Math.min(10, Math.floor(duration * 100 + 1e-7) / 100);
  const mix = limitFades(edit.mix, fadeMax);
  const channelCount = mix.mono ? 1 : pcm.channels.length;
  const bytes = wavSize(frames(pcm, start, end).count, channelCount, bits);
  const origin = mix.reverse ? end : start;
  function halt() {
    const s = current.current;
    if (!s) return;
    current.current = null;
    cancelAnimationFrame(s.id);
    s.node.onended = null;
    try {
      s.node.stop();
    } catch {
      /* Source has not started yet. */
    }
    void s.ctx.close();
  }
  useEffect(() => () => halt(), []);
  function pause() {
    if (current.current) setPos(current.current.position());
    halt();
    setPlaying(false);
  }
  function seek(v: number) {
    pause();
    setPos(clamp(v, start, end));
  }
  function apply(next: Edit) {
    pause();
    setMeter(null);
    setNotice("");
    setBypass(false);
    if (
      start !== next.start ||
      end !== next.end ||
      next.mix.reverse !== mix.reverse
    )
      setPos(next.mix.reverse ? next.end : next.start);
    if (view && (next.start < view[0] || next.end > view[1])) setView(null);
    setEdit(next);
  }
  function commit(next: Edit) {
    if (JSON.stringify(next) === JSON.stringify(edit)) return;
    if (drag.current !== "editing") setPast((p) => [...p.slice(-49), edit]);
    if (drag.current === "begin") drag.current = "editing";
    setFuture([]);
    apply(next);
  }
  function undo() {
    if (!past.length) return;
    setPast(past.slice(0, -1));
    setFuture([...future, edit]);
    apply(past[past.length - 1]);
  }
  function redo() {
    if (!future.length) return;
    setFuture(future.slice(0, -1));
    setPast([...past, edit]);
    apply(future[future.length - 1]);
  }
  function setRange(a: number, b: number) {
    const s = clamp(a, 0, total - 0.05);
    commit({ ...edit, start: s, end: clamp(b, s + 0.05, total) });
  }
  function update(values: Partial<Mix>) {
    commit({ ...edit, mix: { ...edit.mix, ...values } });
  }
  function trim() {
    const range = trimSilence(pcm, start, end);
    if (!range) setNotice("No audio above −45 dBFS in the selection.");
    else if (range.start === start && range.end === end)
      setNotice("No silence to trim at either end.");
    else setRange(range.start, range.end);
  }
  function replace(next: Item) {
    pause();
    setFault(null);
    setCustomName(null);
    setItem(next);
    setPast([]);
    setFuture([]);
    setEdit({
      start: 0,
      end: lengthOf(next.pcm),
      mix: next.name === null ? presets.Music : presets.Original,
      bits,
    });
    setView(null);
    setBypass(false);
    setPos(0);
    setMeter(null);
    setNotice("");
  }
  async function load(f?: File) {
    if (!f) return;
    pause();
    setBusy(true);
    setFault(null);
    try {
      const b = await decode(f, 300);
      if (b.numberOfChannels > 2)
        throw new AudioError("Choose mono or stereo audio.");
      const channels = Array.from({ length: b.numberOfChannels }, (_, i) =>
        b.getChannelData(i),
      );
      replace({ name: f.name, pcm: { rate: b.sampleRate, channels } });
    } catch (e) {
      setFault(
        message(e, "Could not open this audio. Check the file or try another format."),
      );
    } finally {
      setBusy(false);
    }
  }
  function renderAudio() {
    const out = processAudio(pcm, start, end, mix);
    setMeter({ peak: out.peak, clipped: out.clipped });
    return out;
  }
  function checkPeak() {
    setFault(null);
    try {
      renderAudio();
    } catch (e) {
      setFault(message(e));
    }
  }
  async function play() {
    if (current.current) {
      pause();
      return;
    }
    setFault(null);
    try {
      const ctx = new AudioContext();
      const node = ctx.createBufferSource();
      const state = { ctx, node, id: 0, position: () => pos };
      current.current = state;
      setPlaying(true);
      await ctx.resume();
      if (current.current !== state) return;
      const rendered = bypass
        ? processAudio(pcm, start, end, {
            ...presets.Original,
            reverse: mix.reverse,
          })
        : renderAudio();
      const buffer = ctx.createBuffer(
        rendered.channels.length,
        rendered.channels[0].length,
        pcm.rate,
      );
      rendered.channels.forEach((v, i) => {
        const dest = buffer.getChannelData(i);
        if (bypass) dest.set(v);
        else copyPreview(v, dest, bits);
      });
      node.buffer = buffer;
      node.loop = loop;
      node.connect(ctx.destination);
      const { offset, stop, count } = frames(pcm, start, end);
      const frame = Math.round(pos * pcm.rate);
      const rel = mix.reverse ? stop - frame : frame - offset;
      const skip = rel >= count ? 0 : Math.max(0, rel) / pcm.rate;
      const began = ctx.currentTime;
      state.position = () => {
        const elapsed = (ctx.currentTime - began + skip) % buffer.duration;
        return clamp(mix.reverse ? end - elapsed : start + elapsed, start, end);
      };
      node.onended = () => {
        if (state !== current.current) return;
        pause();
        setPos(origin);
      };
      function tick() {
        if (state !== current.current) return;
        setPos(state.position());
        state.id = requestAnimationFrame(tick);
      }
      node.start(began, skip);
      tick();
    } catch (e) {
      setFault(message(e, "Could not play this audio."));
      pause();
    }
  }
  function save() {
    pause();
    setFault(null);
    try {
      const data = encodeWav(renderAudio(), bits);
      download(
        new Blob([data], { type: "audio/wav" }),
        wavName(outputName, suggestion),
      );
    } catch (e) {
      setFault(message(e, "Could not save the WAV file."));
    }
  }
  return (
    <div className="audiopolish cut-studio">
      <fieldset
        disabled={busy}
        aria-busy={busy}
        onPointerDownCapture={() => {
          drag.current = "begin";
        }}
        onPointerUpCapture={() => {
          drag.current = null;
        }}
        onPointerCancelCapture={() => {
          drag.current = null;
        }}
        onLostPointerCapture={() => {
          drag.current = null;
        }}
        onKeyDown={(event) => {
          if (busy || !(event.ctrlKey || event.metaKey) || event.altKey) return;
          if (
            event.target instanceof HTMLInputElement &&
            ["number", "text"].includes(event.target.type)
          )
            return;
          const key = event.key.toLowerCase();
          if (key !== "z" && key !== "y") return;
          event.preventDefault();
          if (key === "y" || event.shiftKey) redo();
          else undo();
        }}
      >
        <div className="cut-head">
          <div>
            <h1>Audio workbench</h1>
            <p>
              Trim a recording, soften background noise and shape the final mix.
            </p>
          </div>
          <div className="cut-row">
            <input
              type="file"
              ref={file}
              hidden
              accept="audio/*"
              onChange={(e) => {
                void load(e.target.files?.[0]);
                e.target.value = "";
              }}
            />
            <button
              type="button"
              className="cut-action"
              onClick={() => replace(sample())}
            >
              <RotateCcw size={15} />
              Sample track
            </button>
            <button
              type="button"
              className="cut-action cut-save"
              onClick={() => file.current?.click()}
            >
              <Upload size={16} />
              Open audio
            </button>
          </div>
        </div>
        {fault && (
          <div className="cut-error" role="alert" translate="no">
            {fault instanceof DurationError
              ? t("Choose audio between 0.1 and {limit} seconds long.", {
                  limit: display.decimal(fault.limit),
                })
              : t(fault.message)}
          </div>
        )}
        <div className="cut-grid">
          <section className="cut-main">
            <div className="cut-player">
              <div className="cut-bar">
                <strong className="cut-row">
                  <AudioLines size={19} />
                  <span translate="no" dir="auto">
                    {name ?? t("Amber keys · Sample")}
                  </span>
                </strong>
                <span className="cut-mono" translate="no">
                  {pcm.channels.length === 1 ? t("Mono") : t("Stereo")} ·{" "}
                  <bdi>{display.kilohertz(pcm.rate)}</bdi>
                </span>
              </div>
              <Waveform
                pcm={pcm}
                view={view}
                busy={busy}
                start={start}
                end={end}
                pos={pos}
                onRange={setRange}
                onSeek={seek}
              />
              <div className="cut-transport">
                <button
                  type="button"
                  className="cut-icon cut-play"
                  onClick={() => void play()}
                  translate="no"
                  aria-label={playing ? t("Pause") : t("Play selection")}
                >
                  {playing ? (
                    <Pause size={15} />
                  ) : (
                    <Play size={15} fill="currentColor" />
                  )}
                </button>
                <button
                  type="button"
                  className="cut-icon"
                  onClick={() => seek(origin)}
                  aria-label="Stop"
                >
                  <Square size={13} />
                </button>
                <span>{timecode(pos)}</span>
                <input
                  type="range"
                  min={start}
                  max={end}
                  value={pos}
                  step={0.001}
                  onChange={(e) => seek(+e.target.value)}
                  translate="no"
                  aria-label={t("Playback position")}
                  aria-valuetext={display.seconds(pos)}
                />
                <span>{timecode(mix.reverse ? start : end)}</span>
              </div>
            </div>
            <div className="cut-row ap-tools">
              <button
                type="button"
                className="cut-icon"
                disabled={!past.length}
                aria-label="Undo"
                title="Undo"
                onClick={undo}
              >
                <Undo2 size={16} />
              </button>
              <button
                type="button"
                className="cut-icon"
                disabled={!future.length}
                aria-label="Redo"
                title="Redo"
                onClick={redo}
              >
                <Redo2 size={16} />
              </button>
              <button
                type="button"
                className="cut-action"
                disabled={!view && start === 0 && end === total}
                translate="no"
                onClick={() => setView(view ? null : [start, end])}
              >
                {view ? t("Full track") : t("Zoom to selection")}
              </button>
              <label className="cut-check">
                <input
                  type="checkbox"
                  checked={loop}
                  onChange={(event) => {
                    if (current.current)
                      current.current.node.loop = event.target.checked;
                    setLoop(event.target.checked);
                  }}
                />
                Loop
              </label>
              <label className="cut-check">
                <input
                  type="checkbox"
                  checked={bypass}
                  onChange={(event) => {
                    pause();
                    setBypass(event.target.checked);
                  }}
                />
                Bypass effects
              </label>
            </div>
            <p className="cut-hint" translate="no">
              <Scissors size={15} />
              {bypass
                ? t("Preview skips effects and mono mixing. WAV export keeps your edits.")
                : t("Drag the edges to trim or click inside the source waveform to seek. Playback includes your effects.")}
            </p>
            <div className="cut-timeline cut-group">
              <h2>
                Selection{" "}
                <span className="cut-row">
                  <button
                    type="button"
                    className="cut-action"
                    translate="no"
                    title={trimText("Trim edges below −45 dBFS")}
                    onClick={trim}
                  >
                    {t("Trim silence")}
                  </button>
                  <button
                    type="button"
                    className="cut-action"
                    onClick={() => setRange(0, total)}
                  >
                    Select all
                  </button>
                </span>
              </h2>
              {notice && (
                <p className="cut-small" role="status" translate="no">
                  {trimText(notice)}
                </p>
              )}
              <div className="ap-three">
                <Seconds
                  label="Start (s)"
                  value={start}
                  max={end - 0.05}
                  onChange={(v) => setRange(clamp(v, 0, end - 0.05), end)}
                />
                <Seconds
                  label="End (s)"
                  value={end}
                  min={start + 0.05}
                  max={total}
                  onChange={(v) => setRange(start, v)}
                />
                <div className="ap-length">
                  <span className="cut-mono">Length</span>
                  <strong translate="no">
                    {display.seconds(ms(duration))}
                  </strong>
                </div>
              </div>
              <div className="cut-pair">
                <Slider
                  label="Fade in"
                  max={fadeMax}
                  value={mix.fadeIn}
                  step={0.01}
                  caption={display.seconds(mix.fadeIn)}
                  onChange={(fadeIn) => update({ fadeIn })}
                />
                <Slider
                  label="Fade out"
                  max={fadeMax}
                  value={mix.fadeOut}
                  step={0.01}
                  caption={display.seconds(mix.fadeOut)}
                  onChange={(fadeOut) => update({ fadeOut })}
                />
              </div>
              <label className="cut-check">
                <input
                  type="checkbox"
                  checked={mix.reverse}
                  onChange={(e) => update({ reverse: e.target.checked })}
                />
                Reverse selection
              </label>
            </div>
            <p className="cut-hint">
              You can open mono or stereo files your browser supports, up to 5
              minutes and 65 MB. The sample rate shown is for the decoded audio.
            </p>
          </section>
          <div className="cut-controls">
            <section>
              <h2>Processing</h2>
              <div className="cut-options">
                {(Object.keys(presets) as (keyof typeof presets)[]).map(
                  (key) => (
                    <button
                      type="button"
                      key={key}
                      translate="no"
                      onClick={() => update(presets[key])}
                      aria-pressed={Object.entries(
                        limitFades(presets[key], fadeMax),
                      ).every(([k, v]) => mix[k as keyof Mix] === v)}
                    >
                      {t(key)}
                    </button>
                  ),
                )}
              </div>
              <Slider
                label="Low cut"
                min={0}
                max={350}
                step={5}
                value={mix.lowCut}
                caption={mix.lowCut ? display.hertz(mix.lowCut) : t("Off")}
                onChange={(lowCut) => update({ lowCut })}
              />
              <label className="cut-label">
                High cut
                <select
                  className="cut-input"
                  translate="no"
                  value={mix.highCut}
                  onChange={(e) => update({ highCut: +e.target.value })}
                >
                  <option value="0">{t("Off")}</option>
                  {[3500, 5000, 7500, 10000, 14000, 18000].map((n) => (
                    <option key={n} value={n}>
                      {display.kilohertz(n)}
                    </option>
                  ))}
                </select>
              </label>
              <Slider
                label="Noise gate"
                min={-80}
                max={-18}
                value={mix.gate}
                caption={mix.gate === -80 ? t("Off") : display.decibels(mix.gate)}
                onChange={(gate) => update({ gate })}
              />
              <p className="cut-small">
                Low cut reduces rumble. High cut softens hiss. The noise gate
                gradually lowers the volume when the signal falls below the threshold.
              </p>
            </section>
            <section>
              <h2>Level</h2>
              <label className="cut-check">
                <input
                  type="checkbox"
                  checked={mix.normalize}
                  onChange={(e) =>
                    update({
                      normalize: e.target.checked,
                      level: e.target.checked ? -1 : 0,
                    })
                  }
                />
                Normalize peak
              </label>
              <Slider
                label={mix.normalize ? "Target peak" : "Gain"}
                value={mix.level}
                min={-30}
                max={mix.normalize ? 0 : 18}
                step={0.5}
                caption={display.decibels(mix.level)}
                onChange={(level) => update({ level })}
              />
              <button type="button" className="cut-action" onClick={checkPeak}>
                Check peak
              </button>
              <p
                role="status"
                className="cut-small"
                translate="no"
                data-clipped={meter ? meter.clipped > 0 : undefined}
              >
                {meter ? (
                  <>
                    {t("Peak")} <bdi dir="ltr">{display.peak(meter.peak)} dBFS</bdi>{" "}
                    {meter.clipped
                      ? "· " + plural(
                          meter.clipped,
                          "{count} clipped sample. Lower the gain or normalize.",
                          "{count} clipped samples. Lower the gain or normalize.",
                        )
                      : t("· No clipping")}
                  </>
                ) : t("Play to check peak level and clipping.")}
              </p>
            </section>
            <section>
              <h2>WAV output</h2>
              <div className="cut-options">
                {([16, 24] as const).map((n) => (
                  <button
                    type="button"
                    key={n}
                    translate="no"
                    aria-pressed={bits === n}
                    onClick={() => commit({ ...edit, bits: n })}
                  >
                    {n === 16 ? t("16-bit") : t("24-bit")}
                  </button>
                ))}
              </div>
              <label className="cut-check">
                <input
                  type="checkbox"
                  checked={channelCount === 1}
                  disabled={pcm.channels.length === 1}
                  onChange={(e) => update({ mono: e.target.checked })}
                />
                Mix to mono
              </label>
              <label className="cut-label">
                File name
                <input
                  className="cut-input"
                  type="text"
                  dir="auto"
                  translate="no"
                  maxLength={100}
                  value={outputName}
                  onChange={(event) => setCustomName(event.target.value)}
                  onBlur={() => {
                    if (customName !== null)
                      setCustomName(wavStem(customName) || null);
                  }}
                />
              </label>
              <button
                type="button"
                className="cut-action cut-save"
                onClick={save}
              >
                <Download size={16} />
                Download WAV
              </button>
              <div className="cut-small" translate="no">
                {busy ? t("Processing…") : (
                  <>
                    <bdi>{display.size(bytes)}</bdi> ·{" "}
                    <bdi>{channelCount === 1 ? t("1 ch") : t("2 ch")}</bdi> ·{" "}
                    <bdi>{display.hertz(pcm.rate)}</bdi>
                  </>
                )}
              </div>
            </section>
          </div>
        </div>
      </fieldset>
    </div>
  );
}
