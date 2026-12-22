"use client";
import { useRef } from "react";
import { useDrag } from "./frames";

const centre = 160;
/** From the seven o'clock position to five o'clock. */
const sweep = 270;
const angleOf = (part: number) => -sweep / 2 + sweep * part;
const at = (radius: number, degrees: number): [number, number] => {
  const angle = (degrees * Math.PI) / 180;
  return [centre + radius * Math.sin(angle), centre - radius * Math.cos(angle)];
};
const point = (radius: number, degrees: number) => at(radius, degrees).map((value) => value.toFixed(2)).join(" ");
const arc = (radius: number, from: number, to: number) => `M${point(radius, from)}A${radius} ${radius} 0 ${to - from > 180 ? 1 : 0} 1 ${point(radius, to)}`;
const marks = Array.from({ length: 21 }, (_, index) => index * 5);

type Props = { value: number; set: (value: number) => void; label: string; /** What a screen reader says for the value. */ text: string; step?: number };

/** Turns with the finger that holds it. Close to the middle, or with the arrow keys, it moves in even steps. */
export function Knob({ value, set, label, text, step = 1 }: Props) {
  const plate = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const hold = useRef({ angle: 0, y: 0, value: 0 });
  const place = (event: { clientX: number; clientY: number }) => {
    const box = (plate.current as HTMLDivElement).getBoundingClientRect();
    const x = event.clientX - box.left - box.width / 2;
    const y = event.clientY - box.top - box.height / 2;
    return { angle: (Math.atan2(x, -y) * 180) / Math.PI, near: Math.hypot(x, y) < box.width * 0.12, y: event.clientY, size: box.width };
  };
  const start = useDrag((event) => {
    const { angle, near, y, size } = place(event);
    const { current } = hold;
    let turn = angle - current.angle;
    if (turn > 180) turn -= 360;
    if (turn < -180) turn += 360;
    const change = near ? ((current.y - y) / size) * 100 : (turn / sweep) * 100;
    hold.current = { angle, y, value: Math.min(100, Math.max(0, current.value + change)) };
    set(Math.round(hold.current.value / step) * step);
  });
  const degrees = angleOf(value / 100);
  return (
    // biome-ignore lint/a11y/noStaticElementInteractions: the range input inside is the control, this only adds turning by hand
    <div
      ref={plate}
      className="knob"
      onPointerDown={(event) => {
        event.preventDefault();
        input.current?.focus({ preventScroll: true });
        const { angle, y } = place(event);
        hold.current = { angle, y, value };
        start(event);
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
    </div>
  );
}
