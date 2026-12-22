"use client";
import { useCallback, useEffect, useRef } from "react";
import { type Program, turned } from "@/audio/settings";
import { prefersStillness } from "@/rack/frames";
import { useBench } from "./bench";
import { suggested } from "./preview";

/** How long the knob takes when it turns by itself, in milliseconds. */
const time = 700;

/** Turns the Polish knob, by hand or by itself for a recording that has just been opened. */
export function usePolish(): { turn: (program: Program, amount: number) => void; polishIt: () => void } {
  const { take, changeSound } = useBench();
  const facts = take?.opened.facts;
  const turn = useCallback((program: Program, amount: number) => changeSound((now) => turned(now, program, amount, facts), "polish"), [changeSound, facts]);
  const frame = useRef(0);
  useEffect(() => () => cancelAnimationFrame(frame.current), []);
  const polishIt = useCallback(() => {
    cancelAnimationFrame(frame.current);
    const start = performance.now();
    let last = 0;
    const step = (now: number) => {
      const part = prefersStillness() ? 1 : Math.min(1, Math.max(0, (now - start) / time));
      const [before, to] = [last, Math.round(suggested * (1 - (1 - part) ** 3))];
      last = to;
      // Whoever takes hold of the knob meanwhile keeps it.
      if (to !== before) changeSound((sound) => (sound.byHand || sound.amount !== before ? sound : turned(sound, sound.program, to, facts)), "polish");
      if (part < 1) frame.current = requestAnimationFrame(step);
    };
    frame.current = requestAnimationFrame(step);
  }, [changeSound, facts]);
  return { turn, polishIt };
}
