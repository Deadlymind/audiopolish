"use client";
// A pile of recordings that go through the engine one after the other.
import { useCallback, useEffect, useRef, useState } from "react";
import { keptParts } from "@/audio/edits";
import { mostSamples, sourceOf } from "@/engine/decode";
import { Engine } from "@/engine/engine";
import { type Opened, Problem } from "@/engine/orders";
import { fileName } from "@/kit";
import { isOpen, type Item, markOf, putBack, resultName } from "./items";
import { editFor, soundFor, type Treatment } from "./treatment";

export type Pile = {
  items: readonly Item[];
  /** While a run lasts: how much of it is done, from 0 to 1. */
  running: number | null;
  /** `alone` replaces what is there. */
  add: (items: Item[], alone?: boolean) => void;
  /** Takes recordings out, and gives the way to put them back. */
  remove: (ids: readonly number[]) => () => void;
  /** Notes that these results are on the device now. */
  saved: (ids: readonly number[]) => void;
  run: (treatment: Treatment) => Promise<void>;
  stop: () => void;
};

const factsOf = ({ seconds, facts: { loudness, channels, side } }: Opened): Partial<Item> => ({ seconds, facts: { loudness, channels, side } });
/** What was begun with a recording has to begin again. */
const halted = (item: Item): Item => (item.state === "working" ? { ...item, state: "ready", part: 0 } : item.state === "reading" ? { ...item, state: "waiting", part: 0 } : item);

/** Work begins when `settled` says that the first items are here to stay. */
export function usePile(first: () => Item[], settled: boolean): Pile {
  const [engine] = useState(() => new Engine());
  const [items, setItems] = useState<readonly Item[]>(first);
  const [order, setOrder] = useState<{ ids: readonly number[]; mark: string } | null>(null);
  const latest = useRef(items);
  useEffect(() => {
    latest.current = items;
  }, [items]);
  /** Changes with every stop. Work that was begun under an older number gives up. */
  const turn = useRef(0);
  /** The turn in which new recordings are being measured. */
  const reading = useRef(-1);
  const running = order !== null;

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
    const mine = turn.current;
    if (reading.current === mine) return;
    reading.current = mine;
    for (;;) {
      const next = latest.current.find(({ state }) => state === "waiting");
      if (!next || mine !== turn.current) break;
      change(next.id, { state: "reading", part: 0 });
      latest.current = latest.current.map((item) => (item.id === next.id ? { ...item, state: "reading" } : item));
      try {
        const opened = await open(next, 1);
        if (mine !== turn.current) break;
        change(next.id, { state: "ready", part: 0, ...(opened && factsOf(opened)) });
      } catch (error) {
        if (mine !== turn.current) break;
        change(next.id, { state: "failed", trouble: error instanceof Problem ? error.reason : "internal" });
      }
    }
    if (reading.current === mine) reading.current = -1;
  }, [open, change]);
  useEffect(() => {
    if (settled && !running && items.some(({ state }) => state === "waiting")) void read();
  }, [items, settled, running, read]);

  const run = useCallback(
    async (treatment: Treatment) => {
      const mark = markOf(treatment);
      const ids = latest.current.filter((item) => isOpen(item, mark)).map(({ id }) => id);
      turn.current += 1;
      const mine = turn.current;
      setOrder({ ids, mark });
      setItems((now) => now.map((item) => ({ ...halted(item), trouble: item.state === "failed" ? item.trouble : null })));
      for (const id of ids) {
        const item = latest.current.find((one) => one.id === id);
        if (!item) continue;
        change(id, { state: "working", part: 0 });
        try {
          const opened = await open(item, 0.3);
          if (mine !== turn.current) return;
          if (!opened) throw new Problem("internal");
          change(id, factsOf(opened));
          const edit = editFor(treatment, opened);
          const written = await engine.ask("write", { sound: soundFor(treatment, opened), edit, output: treatment.output, summed: true }, { lane: "write", progress: (part) => change(id, { part: 0.3 + 0.7 * part }) });
          if (mine !== turn.current) return;
          if (!written) throw new Problem("internal");
          const { sum, loudness, seconds } = written;
          const file = new File(written.parts, fileName(resultName(item), written.ending), { type: written.type });
          change(id, { state: "ready", part: 0, result: { file, sum, loudness, seconds, parts: keptParts(edit, opened.pauses), made: mark, saved: false } });
        } catch (error) {
          if (mine !== turn.current) return;
          // It can be tried again, perhaps as another kind of file.
          change(id, { state: "ready", part: 0, trouble: error instanceof Problem ? error.reason : "internal" });
        }
      }
      setOrder(null);
    },
    [engine, open, change],
  );

  const stop = useCallback(() => {
    turn.current += 1;
    engine.close();
    setOrder(null);
    setItems((now) => now.map(halted));
  }, [engine]);
  const add = useCallback((more: Item[], alone = false) => setItems((now) => [...(alone ? [] : now), ...more]), []);
  const remove = useCallback((ids: readonly number[]) => {
    const before = latest.current;
    const gone = before.filter(({ id }) => ids.includes(id)).map(halted);
    setItems((now) => now.filter(({ id }) => !ids.includes(id)));
    return () => setItems((now) => putBack(now, gone, before));
  }, []);
  const saved = useCallback((ids: readonly number[]) => setItems((now) => now.map((item) => (item.result && ids.includes(item.id) ? { ...item, result: { ...item.result, saved: true } } : item))), []);
  useEffect(() => () => engine.close(), [engine]);

  let part: number | null = null;
  if (order) {
    const done = order.ids.reduce((sum, id) => {
      const item = items.find((one) => one.id === id);
      return sum + (!item || item.trouble || !isOpen(item, order.mark) ? 1 : item.state === "working" ? item.part : 0);
    }, 0);
    part = order.ids.length ? done / order.ids.length : 1;
  }
  return { items, running: part, add, remove, saved, run, stop };
}
