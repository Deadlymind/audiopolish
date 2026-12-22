"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { digits } from "./numbers";
import { useFrames } from "./frames";

const reach = 46;
const middle = { x: 100, y: 132 };
const at = (radius: number, degrees: number): [number, number] => {
  const angle = (degrees * Math.PI) / 180;
  return [middle.x + radius * Math.sin(angle), middle.y - radius * Math.cos(angle)];
};
const arc = (radius: number, from: number, to: number) => {
  const [x1, y1] = at(radius, from);
  const [x2, y2] = at(radius, to);
  return `M${x1.toFixed(2)} ${y1.toFixed(2)}A${radius} ${radius} 0 0 1 ${x2.toFixed(2)} ${y2.toFixed(2)}`;
};

type Props = {
  label: string;
  /** Text next to the name, such as "−16.0 LUFS". */
  text: string;
  unit: string;
  low: number;
  high: number;
  marks: readonly number[];
  /** Where the needle rests. */
  value: number;
  /** While something plays: the value right now. */
  live?: (() => number) | null;
  /** A green wedge on the scale. */
  goal?: number;
  /** The scale is red from here on. */
  hot?: number;
};

/** An instrument with a needle. It moves the way a real one does: quick, but with some weight. */
export function Needle({ label, text, unit, low, high, marks, value, live, goal, hot }: Props) {
  const needle = useRef<SVGLineElement>(null);
  const begin = Number.isFinite(value) ? Math.max(low, value) : low;
  const shown = useRef(begin);
  const speed = useRef(0);
  const [settled, setSettled] = useState(false);
  const angle = useCallback((of: number) => -reach + 2 * reach * Math.min(1.03, Math.max(-0.03, (of - low) / (high - low))), [low, high]);
  // React only sets the first angle. From then on the needle moves by itself.
  const [firstAngle] = useState(() => angle(begin));
  // biome-ignore lint/correctness/useExhaustiveDependencies: a new value sets the needle in motion again
  useEffect(() => setSettled(false), [value, live]);
  useFrames(!settled || Boolean(live), (elapsed) => {
    const target = Math.min(high + 1, Math.max(low - 1, live ? live() : value));
    const span = high - low;
    // A spring with just enough friction not to swing.
    const steps = Math.max(1, Math.round(elapsed / 0.008));
    for (let step = 0; step < steps; step += 1) {
      const time = elapsed / steps;
      speed.current += ((target - shown.current) * 190 - speed.current * 25) * time;
      shown.current += speed.current * time;
    }
    if (Math.abs(target - shown.current) < span * 0.0005 && Math.abs(speed.current) < span * 0.002) {
      shown.current = target;
      speed.current = 0;
      if (!live) setSettled(true);
    }
    needle.current?.setAttribute("transform", `rotate(${angle(shown.current).toFixed(2)} ${middle.x} ${middle.y})`);
  });
  return (
    // biome-ignore lint/a11y/useSemanticElements: <meter> cannot hold a drawing
    <div className="meter" role="meter" aria-label={label} aria-valuemin={low} aria-valuemax={high} aria-valuenow={Number(Math.min(high, Math.max(low, Number.isFinite(value) ? value : low)).toFixed(1))} aria-valuetext={text}>
      <svg viewBox="0 0 200 108" data-ltr="" aria-hidden="true">
        <path className="scale" d={arc(86, -reach, reach)} />
        {hot !== undefined && <path className="hot" d={arc(84, angle(hot), reach)} />}
        {marks.map((mark) => {
          const [x1, y1] = at(86, angle(mark));
          const [x2, y2] = at(93, angle(mark));
          const [x, y] = at(103, angle(mark));
          return (
            <g key={mark}>
              <line className="scale" x1={x1} y1={y1} x2={x2} y2={y2} />
              <text x={x} y={y + 3.5}>
                {digits(mark)}
              </text>
            </g>
          );
        })}
        {goal !== undefined && <path className="goal" d={`M${at(84, angle(goal)).join(" ")}L${at(74, angle(goal) - 3.4).join(" ")}L${at(74, angle(goal) + 3.4).join(" ")}Z`} />}
        <text className="unit" x={9} y={100}>
          {unit}
        </text>
        <line ref={needle} className="needle" x1={middle.x} y1={middle.y} x2={middle.x} y2={middle.y - 95} transform={`rotate(${firstAngle.toFixed(2)} ${middle.x} ${middle.y})`} />
        <circle className="hub" cx={100} cy={116} r={17} />
      </svg>
      <p>
        <span>{label}</span>
        <span data-user-content="">{text}</span>
      </p>
    </div>
  );
}
