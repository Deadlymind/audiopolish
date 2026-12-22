"use client";
// Faders with number fields, switches and rows of keys.
import { type ReactNode, useId, useState } from "react";
import { useLocale } from "@/use-locale";
import { digits, parsed } from "./numbers";

type FieldProps = {
  id?: string;
  label?: string;
  value: number;
  set: (value: number) => void;
  min: number;
  max: number;
  step?: number;
  unit?: string;
  decimals?: number;
  /** Word shown instead of a number, for the value that means "none". */
  none?: { value: number; word: string };
  /** Other ways to write the value, such as a clock. */
  write?: (value: number) => string;
  disabled?: boolean;
  describedBy?: string;
};

/** Takes typing, arrow keys and pasted numbers. Enter keeps the entry, Escape drops it. */
export function NumberField({ id, label, value, set, min, max, step = 1, unit, decimals = 0, none, write, disabled, describedBy }: FieldProps) {
  useLocale();
  const [draft, setDraft] = useState<string | null>(null);
  const off = none !== undefined && value === none.value;
  const shown = off ? none.word : write ? write(value) : digits(value, decimals);
  const clean = (next: number) => Number(Math.min(max, Math.max(min, next)).toFixed(4));
  const commit = () => {
    if (draft === null) return;
    const next = none && draft.trim() === none.word ? none.value : parsed(draft);
    setDraft(null);
    if (next !== null && Number.isFinite(next)) set(clean(next));
  };
  return (
    <span className="field">
      <input
        id={id}
        aria-label={label}
        aria-describedby={describedBy}
        type="text"
        inputMode="decimal"
        role="spinbutton"
        aria-valuenow={Number(value.toFixed(3))}
        aria-valuemin={min}
        aria-valuemax={max}
        aria-valuetext={unit && !off ? `${shown} ${unit}` : shown}
        autoComplete="off"
        spellCheck={false}
        disabled={disabled}
        value={draft ?? shown}
        onFocus={(event) => event.currentTarget.select()}
        onChange={(event) => setDraft(event.currentTarget.value)}
        onBlur={commit}
        onKeyDown={(event) => {
          if (event.key === "Enter") commit();
          else if (event.key === "Escape" && draft !== null) {
            event.stopPropagation();
            setDraft(null);
          } else if (event.key === "ArrowUp" || event.key === "ArrowDown") {
            event.preventDefault();
            const typed = draft === null ? value : (parsed(draft) ?? value);
            setDraft(null);
            const next = typed + step * (event.shiftKey ? 10 : 1) * (event.key === "ArrowUp" ? 1 : -1);
            set(clean(Math.round(next / step) * step));
          }
        }}
      />
      {unit && !off && <span translate="no">{unit}</span>}
    </span>
  );
}

/** How a fader maps its way to values. Frequencies feel even when every step is a ratio. */
export type Scale = { place: (value: number) => number; value: (place: number) => number };
export const ratio = (min: number, max: number): Scale => ({ place: (value) => Math.log(Math.max(min, value) / min) / Math.log(max / min), value: (place) => min * (max / min) ** place });

type ControlProps = Omit<FieldProps, "id" | "label" | "describedBy"> & { label: string; scale?: Scale; hint?: ReactNode; /** False for controls whose field is enough. */ fader?: boolean };

/** A name, a fader and a number field for the same value. */
export function Control({ label, value, set, min, max, step = 1, scale, hint, fader = true, ...rest }: ControlProps) {
  const id = useId();
  const steps = scale ? 1000 : 0;
  const place = scale ? scale.place(value) : (value - min) / (max - min);
  const { unit, decimals = 0, none, write } = rest;
  const text = none && value === none.value ? none.word : `${write ? write(value) : digits(value, decimals)}${unit ? ` ${unit}` : ""}`;
  return (
    <div className="control">
      <label htmlFor={id}>{label}</label>
      <NumberField id={id} value={value} set={set} min={min} max={max} step={step} describedBy={hint ? `${id}h` : undefined} {...rest} />
      {fader && (
        <input
          type="range"
          className="fader"
          aria-label={label}
          aria-valuetext={text}
          min={scale ? 0 : min}
          max={scale ? steps : max}
          step={scale ? 1 : step}
          value={scale ? Math.round(place * steps) : value}
          disabled={rest.disabled}
          style={{ "--fill": `${Math.min(100, Math.max(0, place * 100))}%` } as React.CSSProperties}
          onChange={(event) => {
            const next = Number(event.currentTarget.value);
            if (!scale) set(next);
            else {
              const exact = scale.value(next / steps);
              set(Math.min(max, Math.max(min, Math.round(exact / step) * step)));
            }
          }}
        />
      )}
      {hint && (
        <p className="hint" id={`${id}h`} style={{ gridColumn: "1 / -1" }}>
          {hint}
        </p>
      )}
    </div>
  );
}

export function Switch({ on, set, children, small, disabled, label }: { on: boolean; set: (on: boolean) => void; children?: ReactNode; small?: boolean; disabled?: boolean; label?: string }) {
  return (
    <button type="button" role="switch" aria-checked={on} aria-label={label} className={small ? "switch small" : "switch"} disabled={disabled} onClick={() => set(!on)}>
      <i aria-hidden="true" />
      {children}
    </button>
  );
}

/** A row of keys of which one is held down. */
export function Choice<T extends string | number>({ label, value, options, set }: { label: string; value: T | null; options: readonly { value: T; /** In the chosen language already. */ name: string; disabled?: boolean }[]; set: (value: T) => void }) {
  useLocale();
  return (
    // biome-ignore lint/a11y/useSemanticElements: a fieldset cannot be laid out as a row in every browser
    <div className="choice" role="group" aria-label={label}>
      {options.map((option) => (
        <button key={option.value} type="button" aria-pressed={option.value === value} disabled={option.disabled} onClick={() => set(option.value)}>
          {option.name}
        </button>
      ))}
    </div>
  );
}
