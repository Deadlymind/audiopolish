"use client";
import { type ReactNode, useMemo } from "react";
import { limits, type Sound } from "@/audio/settings";
import { t } from "@/i18n";
import { Control } from "@/rack/Controls";
import { useSize } from "@/rack/frames";
import { Backdrop, Dots, pathOf } from "@/rack/Graph";
import { type GraphKind, heightOf, lineOf } from "@/rack/graphs";
import { useLocale } from "@/use-locale";
import { useDemo } from "./demo";
import { PlaySample } from "./PlaySample";

const modules: readonly { kind: GraphKind; name: string; text: string; share: number }[] = [
  { kind: "cuts", name: "Cuts", text: "Takes away the rumble below a voice and the hiss above it.", share: 1.25 },
  { kind: "gate", name: "Gate", text: "Turns the gaps between the words down a little further.", share: 1 },
  { kind: "level", name: "Level", text: "Lifts the whole recording to one loudness.", share: 0.95 },
  { kind: "limiter", name: "Limiter", text: "Catches the highest peaks, so that nothing distorts.", share: 1 },
];
const gap = 44;
/** How far the wire runs on at both ends: beyond the edge of any screen. */
const beyond = 2000;

function Fields({ kind }: { kind: GraphKind }) {
  const { sound, change } = useDemo();
  const set = (name: string) => (part: (now: Sound) => Partial<Sound>) => change((now) => ({ ...now, byHand: true, ...part(now) }), name);
  if (kind === "cuts")
    return (
      <>
        <Control label={t("Low cut")} value={sound.cuts.low} set={(low) => set("cuts.low")((now) => ({ cuts: { ...now.cuts, on: true, low } }))} min={0} max={limits.low[1]} unit="Hz" none={{ value: 0, word: t("Off") }} fader={false} />
        <Control label={t("High cut")} value={sound.cuts.high || 20_000} set={(high) => set("cuts.high")((now) => ({ cuts: { ...now.cuts, on: true, high: high >= 19_990 ? 0 : high } }))} min={1000} max={20_000} step={10} unit="Hz" none={{ value: 20_000, word: t("Off") }} fader={false} />
      </>
    );
  if (kind === "gate")
    return (
      <>
        <Control label={t("Threshold")} value={sound.gate.threshold} set={(threshold) => set("gate.threshold")((now) => ({ gate: { ...now.gate, on: true, threshold } }))} min={-80} max={-18} step={0.5} decimals={1} unit="dB" fader={false} />
        <Control label={t("Reduction")} value={sound.gate.range} set={(range) => set("gate.range")((now) => ({ gate: { ...now.gate, on: true, range } }))} min={0} max={60} unit="dB" fader={false} />
      </>
    );
  if (kind === "level") return <Control label={t("Target")} value={sound.level.target} set={(target) => set("level.target")((now) => ({ level: { ...now.level, on: true, own: true, target } }))} min={limits.target[0]} max={limits.target[1]} step={0.1} decimals={1} unit="LUFS" fader={false} />;
  return <Control label={t("Ceiling")} value={sound.limiter.ceiling} set={(ceiling) => set("limiter.ceiling")(() => ({ limiter: { on: true, ceiling } }))} min={limits.ceiling[0]} max={0} step={0.1} decimals={1} unit="dBTP" fader={false} />;
}

/** A curve from the end of one module to the start of the next. */
const cable = (x1: number, y1: number, x2: number, y2: number) => `C${x1 + (x2 - x1) * 0.55} ${y1} ${x2 - (x2 - x1) * 0.55} ${y2} ${x2} ${y2}`;

export function Chain() {
  useLocale();
  const { sound, change, now, material } = useDemo();
  const gain = sound.level.on ? (now?.gain ?? 0) : 0;
  const [frame, { width }] = useSize<HTMLDivElement>();
  const wide = width >= 900;
  const height = wide ? 300 : 210;
  const boxes = useMemo(() => {
    const total = modules.reduce((sum, { share }) => sum + share, 0);
    let x = 0;
    return modules.map(({ kind, share }) => {
      const box = { kind, x: wide ? x : 0, width: wide ? ((width - gap * (modules.length - 1)) * share) / total : width, height };
      x += box.width + gap;
      return box;
    });
  }, [width, wide, height]);
  const wire = useMemo(() => {
    if (!wide) return "";
    let path = "";
    boxes.forEach((box, index) => {
      const line = lineOf(box.kind, sound, gain);
      const before = boxes[index - 1];
      if (!before) path = `M${-beyond} ${heightOf(0, height)}H-40L${pathOf(box.kind, sound, gain, box, box.x)}`;
      else path += `${cable(before.x + before.width, heightOf(lineOf(before.kind, sound, gain)(1), height), box.x, heightOf(line(0), height))}L${pathOf(box.kind, sound, gain, box, box.x)}`;
    });
    const last = boxes[boxes.length - 1];
    return `${path}${cable(last.x + last.width, heightOf(lineOf(last.kind, sound, gain)(1), height), width + 40, heightOf(0, height))}H${width + beyond}`;
  }, [boxes, sound, gain, wide, width, height]);
  const zero = heightOf(0, height);
  const graph = (index: number): ReactNode => {
    const box = boxes[index];
    return width > 0 ? <Dots kind={box.kind} sound={sound} gain={gain} change={change} box={box} /> : null;
  };
  return (
    <section className="band chain" aria-labelledby="chain-title">
      <div className="inside">
        <header>
          <h2 id="chain-title">One line through four modules</h2>
          <p>A flat line leaves the sound alone. Bend it by its points while the sample plays, and you hear what each module does.</p>
          <PlaySample name={t("Play the sample")} />
        </header>
        <div className="wire" ref={frame} data-ltr="" style={{ "--wire": `${height}px` } as React.CSSProperties}>
          {wide && (
            <svg className="whole" width={width} height={height} aria-hidden="true">
              {boxes.map((box) => (
                <g key={box.kind} transform={`translate(${box.x} 0)`}>
                  <rect className="pane" width={box.width} height={height} rx={4} />
                  <Backdrop kind={box.kind} material={material} gain={gain} width={box.width} height={height} />
                </g>
              ))}
              <line className="zero" x1={0} x2={width} y1={zero} y2={zero} />
              <path className="line" d={wire} />
            </svg>
          )}
          <ol style={wide ? { gridTemplateColumns: boxes.map((box) => `${box.width}px`).join(" "), columnGap: gap } : undefined}>
            {modules.map((module, index) => (
              <li key={module.kind}>
                <div className="pane-box" style={{ height }}>
                  {!wide && width > 0 && (
                    <svg width={width} height={height} aria-hidden="true">
                      <rect className="pane" width={width} height={height} rx={4} />
                      <Backdrop kind={module.kind} material={material} gain={gain} width={width} height={height} />
                      <line className="zero" x1={0} x2={width} y1={zero} y2={zero} />
                      <path className="line" d={`M${pathOf(module.kind, sound, gain, boxes[index])}`} />
                    </svg>
                  )}
                  {graph(index)}
                </div>
                <div className="module-text">
                  <h3>{t(module.name)}</h3>
                  <p>{t(module.text)}</p>
                  <Fields kind={module.kind} />
                </div>
              </li>
            ))}
          </ol>
        </div>
      </div>
    </section>
  );
}
