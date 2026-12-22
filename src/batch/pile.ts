"use client";
// A pile of recordings that go through the engine one after the other.
import { useCallback, useEffect, useRef, useState } from "react";
import { trimmed } from "@/audio/edits";
import { type Edit, fadesOf, type Output, polished, type Sound, wholeOf } from "@/audio/settings";
import { mostSamples, sourceOf } from "@/engine/decode";
import { Engine } from "@/engine/engine";
import { type Opened, Problem, type SampleName, type Trouble } from "@/engine/orders";
import { fileName } from "@/kit";

export type Treatment = {
  /** What the editor sent, used as it is except for the place of the noise. null: the knob decides. */
  exact: Sound | null;
  program: Sound["program"];
  amount: number;
  /** Trim silence at both ends, and the longest pause in seconds, 0 for any. */
  trim: boolean;
  pause: number;
  output: Output;
};
export type Reading = { loudness: number; peak: number };
export type Item = {
  id: number;
  name: string;
  /** Name of the result without its ending. */
  stem: string;
  source: { file: File } | { sample: SampleName; gain: number };
  state: "waiting" | "reading" | "ready" | "working" | "done" | "failed";
  part: number;
  seconds: number;
  before: Reading | null;
  after: (Reading & { file: File; sum: number; seconds: number }) | null;
  trouble: Trouble | null;
};

export function soundFor({ exact, program, amount }: Treatment, { facts }: Opened): Sound {
  if (!exact) return polished(program, amount, facts);
  // Every recording has its own noise and its own mains.
  return { ...exact, noise: { ...exact.noise, quiet: null }, cuts: { ...exact.cuts, hum: exact.cuts.hum ? facts.hum : 0 } };
}

export function editFor({ trim, pause, exact, program }: Treatment, { seconds, levels }: Opened): Edit {
  const edit = { ...wholeOf(seconds), pause };
  const range = trim ? trimmed(levels) : null;
  if (!range || range.to - range.from < 0.05) return edit;
  const [fadeIn, fadeOut] = fadesOf(exact?.program ?? program);
  return { ...edit, start: range.from, end: range.to, fadeIn, fadeOut };
}

let count = 0;
export const itemOf = (name: string, stem: string, source: Item["source"]): Item => {
  count += 1;
  return { id: count, name, stem, source, state: "waiting", part: 0, seconds: 0, before: null, after: null, trouble: null };
};

export type Pile = {
  items: readonly Item[];
  running: boolean;
  /** `alone` replaces what is there. */
  add: (items: Item[], alone?: boolean) => void;
  remove: (id: number) => void;
  /** Forgets the results: the settings have changed. */
  outdate: () => void;
  run: (treatment: Treatment) => Promise<void>;
  stop: () => void;
};

export function usePile(): Pile {
  const [engine] = useState(() => new Engine());
  const [items, setItems] = useState<readonly Item[]>([]);
  const [running, setRunning] = useState(false);
  const latest = useRef(items);
  useEffect(() => {
    latest.current = items;
  }, [items]);
  /** Changes with every stop. Work that was begun under an older number gives up. */
  const turn = useRef(0);
  const reading = useRef(false);

  const change = useCallback((id: number, part: Partial<Item>) => setItems((now) => now.map((item) => (item.id === id ? { ...item, ...part } : item))), []);

  const open = useCallback(
    async (item: Item, share: number): Promise<Opened | null> => {
      const most = mostSamples();
      const source = "file" in item.source ? await sourceOf(item.source.file, most) : item.source;
      const transfer = "pcm" in source ? source.pcm.channels.map(({ buffer }) => buffer) : [];
      return engine.ask("open", { source, most }, { lane: "open", progress: (part) => change(item.id, { part: part * share }) }, transfer);
    },
    [engine, change],
  );

  /** Measures everything that has just arrived, one after the other. */
  const read = useCallback(async () => {
    if (reading.current) return;
    reading.current = true;
    const mine = turn.current;
    for (;;) {
      const next = latest.current.find(({ state }) => state === "waiting");
      if (!next || mine !== turn.current) break;
      change(next.id, { state: "reading", part: 0 });
      latest.current = latest.current.map((item) => (item.id === next.id ? { ...item, state: "reading" } : item));
      try {
        const opened = await open(next, 1);
        if (mine !== turn.current) break;
        if (opened) change(next.id, { state: "ready", part: 0, seconds: opened.seconds, before: { loudness: opened.facts.loudness, peak: opened.facts.peak } });
        else change(next.id, { state: "ready", part: 0 });
      } catch (error) {
        if (mine !== turn.current) break;
        change(next.id, { state: "failed", trouble: error instanceof Problem ? error.reason : "internal" });
      }
    }
    reading.current = false;
  }, [open, change]);
  useEffect(() => {
    if (!running && items.some(({ state }) => state === "waiting")) void read();
  }, [items, running, read]);

  const run = useCallback(
    async (treatment: Treatment) => {
      turn.current += 1;
      const mine = turn.current;
      setRunning(true);
      for (const { id } of latest.current) {
        const item = latest.current.find((one) => one.id === id);
        if (!item || item.state === "failed" || item.state === "done") continue;
        change(id, { state: "working", part: 0, after: null });
        try {
          const opened = await open(item, 0.3);
          if (mine !== turn.current) return;
          if (!opened) throw new Problem("internal");
          const { loudness, peak } = opened.facts;
          change(id, { seconds: opened.seconds, before: { loudness, peak } });
          const order = { sound: soundFor(treatment, opened), edit: editFor(treatment, opened), output: treatment.output, summed: true };
          const written = await engine.ask("write", order, { lane: "write", progress: (part) => change(id, { part: 0.3 + 0.7 * part }) });
          if (mine !== turn.current) return;
          if (!written) throw new Problem("internal");
          const file = new File(written.parts, fileName(item.stem, written.ending), { type: written.type });
          change(id, { state: "done", part: 1, after: { file, sum: written.sum, loudness: written.loudness, peak: written.peak, seconds: written.seconds } });
        } catch (error) {
          if (mine !== turn.current) return;
          change(id, { state: "failed", trouble: error instanceof Problem ? error.reason : "internal" });
        }
      }
      setRunning(false);
    },
    [engine, open, change],
  );

  const stop = useCallback(() => {
    turn.current += 1;
    engine.close();
    setRunning(false);
    setItems((now) => now.map((item) => (item.state === "working" ? { ...item, state: "ready", part: 0 } : item.state === "reading" ? { ...item, state: "waiting", part: 0 } : item)));
  }, [engine]);
  const add = useCallback((more: Item[], alone = false) => setItems((now) => [...(alone ? [] : now), ...more]), []);
  const remove = useCallback((id: number) => setItems((now) => now.filter((item) => item.id !== id)), []);
  const outdate = useCallback(() => setItems((now) => (now.some(({ state }) => state === "done") ? now.map((item) => (item.state === "done" ? { ...item, state: "ready", part: 0, after: null } : item)) : now)), []);
  useEffect(() => () => engine.close(), [engine]);
  return { items, running, add, remove, outdate, run, stop };
}
