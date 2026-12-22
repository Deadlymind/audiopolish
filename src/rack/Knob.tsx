"use client";
import { useRef } from "react";
import { t } from "@/i18n";
import { useLocale } from "@/use-locale";
import { useDrag } from "./frames";
import { angleOf, follow, grab, onScale, type Spot, sweep, valueAt } from "./turning";

const centre = 160;
const at = (radius: number, degrees: number): [number, number] => {
  const angle = (degrees * Math.PI) / 180;
  return [centre + radius * Math.sin(angle), centre - radius * Math.cos(angle)];
};
const point = (radius: number, degrees: number) => at(radius, degrees).map((value) => value.toFixed(2)).join(" ");
const arc = (radius: number, from: number, to: number) => `M${point(radius, from)}A${radius} ${radius} 0 ${to - from > 180 ? 1 : 0} 1 ${point(radius, to)}`;
const marks = Array.from({ length: 21 }, (_, index) => index * 5);

type Props = { value: number; set: (value: number) => void; label: string; /** What a screen reader says for the value. */ text: string; step?: number };

/** Turns with a hand that goes around it, and follows one that goes up and down. A click on the scale sets it there. */
export function Knob({ value, set, label, text, step = 1 }: Props) {
  const plate = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const hold = useRef(grab({ x: 0, y: 0 }, 0));
  const said = useRef(value);
  /** True for a click that only ends a drag. */
  const held = useRef(false);
  const spotOf = (event: { clientX: number; clientY: number }): Spot => {
    const { left, top, width, height } = (plate.current as HTMLDivElement).getBoundingClientRect();
    return { x: (event.clientX - left) / width - 0.5, y: 0.5 - (event.clientY - top) / height };
  };
  const say = (to: number) => {
    // Being touched is no change: it would set all modules again.
    if (to === said.current) return;
    said.current = to;
    set(to);
  };
  const start = useDrag((event) => {
    hold.current = follow(hold.current, spotOf(event), event.shiftKey);
    say(Math.round(hold.current.value / step) * step);
  });
  const degrees = angleOf(value / 100);
  return (
    // biome-ignore lint/a11y/noStaticElementInteractions: the range input inside is the control, this only adds the scale
    // biome-ignore lint/a11y/useKeyWithClickEvents: the range input takes the keys
    <div
      ref={plate}
      className="knob"
      onPointerDownCapture={() => {
        held.current = false;
      }}
      onClick={(event) => {
        const spot = spotOf(event);
        const to = held.current || !onScale(spot) ? null : valueAt(spot);
        if (to === null) return;
        input.current?.focus({ preventScroll: true });
        said.current = value;
        say(to);
      }}
    >
      <input ref={input} type="range" min={0} max={100} step={step} value={value} aria-label={label} aria-valuetext={text} onChange={(event) => set(Number(event.currentTarget.value))} />
      <svg viewBox="0 0 320 320" aria-hidden="true">
        {marks.map((mark) => {
          const strong = mark % 20 === 0;
          const turn = angleOf(mark / 100);
          const [x1, y1] = at(124, turn);
          const [x2, y2] = at(strong ? 137 : mark % 10 ? 129 : 133, turn);
          const [x, y] = at(150, turn);
          return (
            <g key={mark}>
              <line className="tick" x1={x1} y1={y1} x2={x2} y2={y2} strokeWidth={strong ? 2.5 : 1.25} />
              {strong && (
                // The longest number moves aside, or its first digit would touch the tick.
                <text x={mark === 100 ? x + 8 : x} y={y + 4}>
                  {mark}
                </text>
              )}
            </g>
          );
        })}
        <path className="rest" d={arc(115, -sweep / 2, sweep / 2)} />
        <path className="turned" d={arc(115, -sweep / 2, sweep / 2)} pathLength={100} strokeDasharray={`${value} 200`} />
        <circle className="skirt" cx={centre} cy={centre} r={106} />
        <g transform={`rotate(${degrees} ${centre} ${centre})`}>
          <circle className="grip" cx={centre} cy={centre} r={101} pathLength={96} strokeDasharray="1 1" />
        </g>
        <circle className="cap" cx={centre} cy={centre} r={84} />
        <path className="shine" d={arc(79.5, -112, -8)} />
        <path className="shade" d={arc(79.5, 72, 172)} />
        <line className="pointer" x1={centre} y1={centre - 22} x2={centre} y2={centre - 74} transform={`rotate(${degrees} ${centre} ${centre})`} />
      </svg>
      {/* Only the round part is held. Beside it a finger scrolls the page. */}
      <div
        className="hold"
        onPointerDown={(event) => {
          event.preventDefault();
          input.current?.focus({ preventScroll: true });
          hold.current = grab(spotOf(event), value);
          said.current = value;
          held.current = true;
          start(event);
        }}
      />
    </div>
  );
}

/** In small, on keys that have to do with it. */
export const LittleKnob = ({ size = 22 }: { size?: number }) => (
  <svg width={size} height={size} viewBox="0 0 22 22" aria-hidden="true">
    <circle cx="11" cy="11" r="10.5" fill="#18202b" />
    <circle cx="11" cy="11" r="7.5" fill="#e25a14" />
    <path d="M12.2 9.8 16 6" stroke="#fff" strokeWidth="2.2" strokeLinecap="round" />
  </svg>
);

/** The Polish knob with its name below, as on the front of the unit. */
export function Dial({ value, set }: Pick<Props, "value" | "set">) {
  useLocale();
  return (
    <div className="dial">
      <Knob value={value} set={set} label={t("Polish")} text={t("{value} percent", { value })} />
      <p className="engraved" aria-hidden="true">
        {t("Polish")}
      </p>
    </div>
  );
}
