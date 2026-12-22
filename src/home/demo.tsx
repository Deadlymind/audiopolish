"use client";
// The unit on the home page is not a picture of the product. It is the product,
// loaded with a sample: every section of the page turns the same knobs.
import { createContext, type ReactNode, useCallback, useContext, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { keptParts, lengthOfParts, toRecording } from "@/audio/edits";
import { type Edit, hasOwn, polished, type Sound, turned, wholeOf } from "@/audio/settings";
import { sampleSeconds } from "@/audio/voice";
import { Engine } from "@/engine/engine";
import { useNewest } from "@/engine/newest";
import type { Monitor, Opened, Weighed } from "@/engine/orders";
import { Player, type Playing } from "@/engine/player";
import { prefersStillness } from "@/rack/frames";
import type { Change, Material } from "@/rack/Graph";
import { spectrumOf } from "@/rack/paint";
import type { First } from "./first";
import { between, look, type View, viewOf } from "./views";

/** Where the knob comes to rest after the first look, and the positions computed, most useful first. */
const resting = 70;
const positions = [0, resting, 100, 35, 85, 50, 18, 8, 60, 27, 93, 78, 43];

export type Demo = {
  /** What is shown until the engine runs. */
  first: First;
  opened: Opened | null;
  failed: boolean;
  sound: Sound;
  edit: Edit;
  seconds: number;
  /** Turns the Polish knob. */
  turn: (amount: number) => void;
  change: Change;
  setEdit: (change: Partial<Edit>) => void;
  /** The sample as it is now, and as it was recorded. */
  now: View | null;
  before: View | null;
  weighed: Weighed | null;
  material: Material;
  player: Player;
  playing: Playing;
  listen: (monitor: Monitor) => void;
  /** The second of the recording that is heard. */
  place: () => number;
};
const Shared = createContext<Demo | null>(null);
export function useDemo(): Demo {
  const demo = useContext(Shared);
  if (!demo) throw new Error("Only for the home page.");
  return demo;
}

const whole = wholeOf(sampleSeconds);

export function DemoProvider({ first, children }: { first: First; children: ReactNode }) {
  const [engine] = useState(() => new Engine());
  const [player] = useState(() => new Player(engine, 44_100));
  const playing = useSyncExternalStore(player.subscribe, player.snapshot, player.snapshot);
  const [opened, setOpened] = useState<Opened | null>(null);
  const [failed, setFailed] = useState(false);
  const [views, setViews] = useState<readonly View[]>([]);
  const [sound, setSound] = useState<Sound>(() => polished("voice", 0));
  const [edit, setWholeEdit] = useState<Edit>(whole);
  const touched = useRef(false);
  const facts = opened?.facts;

  useEffect(() => {
    let active = true;
    const prepare = async () => {
      const answer = await engine.ask("open", { source: { sample: "voice" }, most: 10_000_000 });
      if (!active || !answer) return;
      setOpened(answer);
      for (const amount of positions) {
        const settings = polished("voice", amount, answer.facts);
        const [weighed, picture] = await Promise.all([engine.ask("weigh", { sound: settings, edit: whole }), engine.ask("picture", { sound: settings, look })]);
        if (!active || !weighed || !picture) return;
        const view = viewOf(amount, settings, weighed, picture, answer.rate, look);
        setViews((known) => [...known, view].sort((a, b) => a.amount - b.amount));
      }
    };
    prepare().catch(() => {
      if (active) setFailed(true);
    });
    return () => {
      active = false;
      player.close();
      engine.close();
    };
  }, [engine, player]);

  const change = useCallback<Change>((next) => {
    touched.current = true;
    setSound(next);
  }, []);
  const turn = useCallback(
    (amount: number) => {
      touched.current = true;
      // A loudness that was chosen further down the page stays.
      setSound((now) => turned(now, now.program, amount, facts));
    },
    [facts],
  );
  const setEdit = useCallback((part: Partial<Edit>) => setWholeEdit((before) => ({ ...before, ...part })), []);

  // One slow turn of the knob when everything is ready, unless a visitor is faster.
  const prepared = views.length >= 2;
  useEffect(() => {
    if (!prepared || !facts || touched.current) return;
    if (prefersStillness()) {
      setSound(polished("voice", resting, facts));
      return;
    }
    const start = performance.now() + 200;
    let id = requestAnimationFrame(function frame(now) {
      if (touched.current) return;
      const part = Math.min(1, Math.max(0, (now - start) / 950));
      setSound(polished("voice", Math.round(resting * (1 - (1 - part) ** 3)), facts));
      if (part < 1) id = requestAnimationFrame(frame);
    });
    return () => cancelAnimationFrame(id);
  }, [prepared, facts]);

  const task = useMemo(() => (opened ? { sound, edit } : null), [opened, sound, edit]);
  const weighing = useNewest(task, (order) => engine.ask("weigh", order, { urgent: 5 }));
  const weighed = weighing?.output ?? null;
  // What the knob alone does is known already. Everything else is computed when it is asked for.
  const special = useMemo(() => (opened && hasOwn(sound) ? { sound } : null), [opened, sound]);
  const drawn = useNewest(special, (order) => engine.ask("picture", { sound: order.sound, look }, { urgent: 4 }));

  const parts = useMemo(() => keptParts(edit, opened?.pauses ?? []), [edit, opened]);
  const seconds = useMemo(() => lengthOfParts(parts), [parts]);
  useEffect(() => {
    if (opened) player.update({ sound, edit, parts, seconds });
  }, [player, opened, sound, edit, parts, seconds]);

  const now = useMemo<View | null>(() => {
    if (hasOwn(sound) && drawn && weighing && opened) return viewOf(sound.amount, weighing.input.sound, weighing.output, drawn.output, opened.rate, look);
    return between(views, sound.amount);
  }, [sound, drawn, weighing, opened, views]);
  const before = views[0]?.amount === 0 ? views[0] : null;
  const spectrum = useMemo(() => (before ? spectrumOf(before.picture, look.width, look.height) : null), [before]);
  const levels = weighed?.levels ?? null;
  const material = useMemo<Material>(() => ({ spectrum, levels }), [spectrum, levels]);

  const listen = useCallback((monitor: Monitor) => player.listen({ monitor }), [player]);
  const place = useCallback(() => toRecording(parts, player.position(), edit.reverse), [parts, player, edit.reverse]);
  const demo = useMemo<Demo>(() => ({ first, opened, failed, sound, edit, seconds, turn, change, setEdit, now, before, weighed, material, player, playing, listen, place }), [first, opened, failed, sound, edit, seconds, turn, change, setEdit, now, before, weighed, material, player, playing, listen, place]);
  return <Shared.Provider value={demo}>{children}</Shared.Provider>;
}
