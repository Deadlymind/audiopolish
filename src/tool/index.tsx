"use client";
import { useEffect, useMemo, useRef, useState, type PointerEvent } from "react";
import {
  AudioLines,
  Download,
  Pause,
  Play,
  RotateCcw,
  Scissors,
  Square,
  Upload,
} from "lucide-react";
import { decode } from "./decode";
import { clamp, download, message, timecode } from "./media";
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
} from "./polish";
import "./studio.css";
import "./wave.css";

function Slider({
  label,
  value,
  min = 0,
  max = 100,
  step = 1,
  unit = "",
  caption,
  onChange,
}: {
  label: string;
  value: number;
  min?: number;
  max?: number;
  step?: number;
  unit?: string;
  caption?: string;
  onChange: (v: number) => void;
}) {
  return (
    <label className="cut-slider">
      <span>
        {label} <output>{caption ?? value + unit}</output>
      </span>
      <input
        type="range"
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
type Item = { name: string; pcm: PCM };
function sample() {
  return { name: "Amber keys · Sample", pcm: makeDemo() };
}
function Waveform({
  pcm,
  start,
  end,
  pos,
  onRange,
  onSeek,
}: {
  pcm: PCM;
  start: number;
  end: number;
  pos: number;
  onRange: (a: number, b: number) => void;
  onSeek: (v: number) => void;
}) {
  const total = lengthOf(pcm);
  const peaks = useMemo(() => peakPairs(pcm, 660), [pcm]);
  const wave = useRef<HTMLCanvasElement>(null);
  const dest = useRef<"start" | "end" | "head" | null>(null);
  const s = start / total,
    e = end / total;
  useEffect(() => {
    const c = wave.current!.getContext("2d")!;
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
    if (dest.current === "start")
      onRange(Math.min(ms(t * total), end - 0.05), end);
    if (dest.current === "end")
      onRange(start, Math.max(ms(t * total), start + 0.05));
    if (dest.current === "head") onSeek(clamp(t * total, start, end));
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
          aria-label="Full source waveform"
          ref={wave}
          width={1980}
          height={540}
        />
        <span className="ap-handle" style={{ left: s * 100 + "%" }} />
        <span className="ap-handle ap-end" style={{ left: e * 100 + "%" }} />
        <span
          className="ap-playhead"
          style={{ left: (pos / total) * 100 + "%" }}
        />
      </div>
      <div className="ap-ruler">
        {[0, 0.25, 0.5, 0.75, 1].map((v) => (
          <span key={v}>{timecode(total * v)}</span>
        ))}
      </div>
    </div>
  );
}
function Seconds({
  label,
  value,
  max,
  onChange,
}: {
  label: string;
  value: number;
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
        min={0}
        step={0.001}
        max={ms(max)}
        defaultValue={ms(value)}
        onKeyDown={(e) => {
          if (e.key === "Enter") e.currentTarget.blur();
        }}
        onBlur={(e) => {
          const v = e.target.valueAsNumber;
          if (Number.isFinite(v)) onChange(v);
          e.target.value = String(ms(value));
        }}
      />
    </label>
  );
}
export default function AudioPolish() {
  const [item, setItem] = useState<Item>(sample);
  const [upload, setUpload] = useState(false);
  const [fault, setFault] = useState("");
  const [mix, setMix] = useState(presets.Music);
  const [bits, setBits] = useState<16 | 24>(16);
  const [start, setStart] = useState(0);
  const [end, setEnd] = useState(12);
  const [pos, setPos] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [busy, setBusy] = useState(false);
  const [meter, setMeter] = useState("");
  const file = useRef<HTMLInputElement>(null);
  const current = useRef<{
    ctx: AudioContext;
    node: AudioBufferSourceNode;
    id: number;
  } | null>(null);
  const { pcm, name } = item;
  const total = lengthOf(pcm);
  const channelCount = mix.mono ? 1 : pcm.channels.length;
  const duration = end - start;
  const fadeMax = Math.max(
    0.01,
    Math.min(10, Math.floor(duration * 100) / 100),
  );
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
    halt();
    setPlaying(false);
  }
  function seek(v: number) {
    pause();
    setPos(clamp(v, start, end));
  }
  function setRange(a: number, b: number) {
    pause();
    const s = clamp(a, 0, total - 0.05),
      e = clamp(b, s + 0.05, total);
    setStart(s);
    setEnd(e);
    setPos(mix.reverse ? e : s);
    setMeter("");
    setMix({
      ...mix,
      fadeIn: Math.min(mix.fadeIn, Math.floor((e - s) * 100) / 100),
      fadeOut: Math.min(mix.fadeOut, Math.floor((e - s) * 100) / 100),
    });
  }
  function update(values: Partial<Mix>) {
    pause();
    setMeter("");
    const m = { ...mix, ...values };
    if (m.reverse !== mix.reverse) setPos(m.reverse ? end : start);
    setMix({
      ...m,
      fadeIn: Math.min(m.fadeIn, fadeMax),
      fadeOut: Math.min(m.fadeOut, fadeMax),
    });
  }
  function replace(next: Item, isFile: boolean) {
    pause();
    setFault("");
    setUpload(isFile);
    setItem(next);
    setMix(isFile ? presets.Original : presets.Music);
    setStart(0);
    setEnd(lengthOf(next.pcm));
    setPos(0);
    setMeter("");
  }
  async function load(f?: File) {
    if (!f) return;
    pause();
    setBusy(true);
    setFault("");
    try {
      const b = await decode(f, 300);
      if (b.numberOfChannels > 2) throw Error("Choose mono or stereo audio.");
      const channels = Array.from({ length: b.numberOfChannels }, (_, i) =>
        b.getChannelData(i),
      );
      replace({ name: f.name, pcm: { rate: b.sampleRate, channels } }, true);
    } catch (e) {
      setFault(message(e));
    } finally {
      setBusy(false);
    }
  }
  function renderAudio() {
    const out = processAudio(pcm, start, end, mix);
    setMeter(
      "Peak " +
        dB(out.peak) +
        " dBFS" +
        (out.clipped
          ? " · " +
            out.clipped +
            " clipped samples. Lower the gain or normalize."
          : " · No clipping"),
    );
    return out;
  }
  async function play() {
    if (playing) {
      pause();
      return;
    }
    setFault("");
    setBusy(true);
    try {
      const ctx = new AudioContext();
      const node = ctx.createBufferSource();
      const state = { ctx, node, id: 0 };
      current.current = state;
      await ctx.resume();
      if (current.current !== state) return;
      const rendered = renderAudio();
      const buffer = ctx.createBuffer(
        channelCount,
        rendered.channels[0].length,
        pcm.rate,
      );
      rendered.channels.forEach((v, i) => buffer.getChannelData(i).set(v));
      node.buffer = buffer;
      node.connect(ctx.destination);
      const rel = mix.reverse ? end - pos : pos - start;
      const offset = rel >= duration - 0.015 ? 0 : Math.max(0, rel);
      const began = ctx.currentTime;
      node.onended = () => {
        pause();
        setPos(origin);
      };
      function tick() {
        if (state !== current.current) return;
        const elapsed = ctx.currentTime - began + offset;
        setPos(
          clamp(mix.reverse ? end - elapsed : start + elapsed, start, end),
        );
        state.id = requestAnimationFrame(tick);
      }
      node.start(0, offset);
      setPlaying(true);
      tick();
    } catch (e) {
      setFault(message(e));
      pause();
    } finally {
      setBusy(false);
    }
  }
  function save() {
    pause();
    setFault("");
    try {
      const bytes = encodeWav(renderAudio(), bits);
      download(
        new Blob([bytes], { type: "audio/wav" }),
        (upload ? name.replace(/\.[^.]+$/, "") : "amber-keys") +
          "-polished.wav",
      );
    } catch (e) {
      setFault(message(e));
    }
  }
  return (
    <div className="audiopolish cut-studio">
      <fieldset disabled={busy}>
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
              onClick={() => replace(sample(), false)}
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
          <div className="cut-error" role="alert">
            {fault}
          </div>
        )}
        <div className="cut-grid">
          <section className="cut-main">
            <div className="cut-player">
              <div className="cut-bar">
                <strong className="cut-row">
                  <AudioLines size={19} />
                  <span>{name}</span>
                </strong>
                <span className="cut-mono">
                  {pcm.channels.length === 1 ? "Mono" : "Stereo"} ·{" "}
                  {pcm.rate / 1000} kHz
                </span>
              </div>
              <Waveform
                pcm={pcm}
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
                  aria-label={playing ? "Pause" : "Play selection"}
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
                  aria-label="Playback position"
                />
                <span>{timecode(end)}</span>
              </div>
            </div>
            <p className="cut-hint">
              <Scissors size={15} />
              Drag the edges to trim or click inside the source waveform to
              seek. Playback includes your effects.
            </p>
            <div className="cut-timeline cut-group">
              <h2>
                Selection{" "}
                <button
                  type="button"
                  className="cut-action"
                  onClick={() => setRange(0, total)}
                >
                  Select all
                </button>
              </h2>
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
                  max={total}
                  onChange={(v) => setRange(start, v)}
                />
                <div className="ap-length">
                  <span className="cut-mono">Length</span>
                  <strong>{ms(duration)} s</strong>
                </div>
              </div>
              <div className="cut-pair">
                <Slider
                  label="Fade in"
                  max={fadeMax}
                  value={mix.fadeIn}
                  step={0.01}
                  unit="s"
                  onChange={(fadeIn) => update({ fadeIn })}
                />
                <Slider
                  label="Fade out"
                  max={fadeMax}
                  value={mix.fadeOut}
                  step={0.01}
                  unit="s"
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
              Open mono or stereo files supported by your browser, up to 5
              minutes and 65 MB. The sample rate shown is the decoded rate.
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
                      onClick={() => update(presets[key])}
                      aria-pressed={Object.entries(presets[key]).every(
                        ([k, v]) => mix[k as keyof Mix] === v,
                      )}
                    >
                      {key}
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
                caption={mix.lowCut ? mix.lowCut + " Hz" : "Off"}
                onChange={(lowCut) => update({ lowCut })}
              />
              <label className="cut-label">
                High cut
                <select
                  className="cut-input"
                  value={mix.highCut}
                  onChange={(e) => update({ highCut: +e.target.value })}
                >
                  <option value="0">Off</option>
                  {[3500, 5000, 7500, 10000, 14000, 18000].map((n) => (
                    <option key={n} value={n}>
                      {n / 1000} kHz
                    </option>
                  ))}
                </select>
              </label>
              <Slider
                label="Noise gate"
                min={-80}
                max={-18}
                value={mix.gate}
                caption={mix.gate === -80 ? "Off" : mix.gate + " dB"}
                onChange={(gate) => update({ gate })}
              />
              <p className="cut-small">
                Low cut reduces rumble. High cut softens hiss. The gate fades
                quiet passages below the threshold.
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
                unit=" dB"
                onChange={(level) => update({ level })}
              />
              <p role="status" className="cut-small">
                {meter || "Play to check peak level and clipping."}
              </p>
            </section>
            <section>
              <h2>WAV output</h2>
              <div className="cut-options">
                {([16, 24] as const).map((n) => (
                  <button
                    type="button"
                    key={n}
                    aria-pressed={bits === n}
                    onClick={() => setBits(n)}
                  >
                    {n}-bit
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
              <button
                type="button"
                className="cut-action cut-save"
                onClick={save}
              >
                <Download size={16} />
                Download WAV
              </button>
              <div className="cut-small">
                {busy
                  ? "Processing…"
                  : (
                      (duration * pcm.rate * channelCount * bits) /
                      8 /
                      1000000
                    ).toFixed(2) +
                    " MB · " +
                    channelCount +
                    " ch · " +
                    pcm.rate +
                    " Hz"}
              </div>
            </section>
          </div>
        </div>
      </fieldset>
    </div>
  );
}
