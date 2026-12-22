"use client";
// The state of the editor: the open recording, its settings with undo, what the
// engine found out about them, and playback. All parts of the page share it.
import { createContext, type ReactNode, useCallback, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { keptParts, lengthOfParts, toRecording, toResult } from "@/audio/edits";
import { clamp, type Stretch } from "@/audio/pcm";
import { defaultOutput, type Edit, type FileKind, type Output, polished, type Sound, wholeOf } from "@/audio/settings";
import { mostSamples, sourceOf } from "@/engine/decode";
import { Engine } from "@/engine/engine";
import { expectOwn, expectsOwn } from "@/engine/expects";
import { collectForEditor } from "@/engine/incoming";
import { mostKept, recordingKey, settingsKey } from "@/engine/kept";
import { useNewest } from "@/engine/newest";
import { type Opened, Problem, type SampleName, type Shape, type Trouble, type Weighed } from "@/engine/orders";
import { Player, type Playing } from "@/engine/player";
import { t } from "@/i18n";
import { type Draft, readKey, removeKey, toast, useDraft, useHistory, writeKey } from "@/kit";
import type { Change } from "@/rack/Graph";
import { type First, firstSound, previewOf } from "./preview";

export type Source = { file: File; sample?: undefined } | { sample: SampleName; file?: undefined };
export type Take = { id: number; source: Source; opened: Opened };
export type Project = { sound: Sound; edit: Edit };
export type Mode = "wave" | "spectrum";
type Kept = { id: number; project: Project; output: Output; title: string | null; mode: Mode };

export const sampleNames: Record<SampleName, { title: string; stem: string }> = {
  voice: { title: "One, two, with a bad microphone", stem: "one-two" },
  keys: { title: "Amber keys", stem: "amber-keys" },
};
export const nameOf = ({ file, sample }: Source): string => (file ? file.name : t(sampleNames[sample].title));
export const stemOf = ({ file, sample }: Source): string => `${file ? file.name.replace(/\.[^.]+$/, "") : t(sampleNames[sample].stem)}-${t("polished")}`;

const firstProject = (source: Source, { facts, seconds }: Opened): Project => ({ sound: firstSound(source, facts), edit: wholeOf(seconds) });
const same = (a: Project, b: Project) => JSON.stringify(a) === JSON.stringify(b);

export type Bench = {
  engine: Engine;
  take: Take | null;
  /** True once the engine has the recording. Before that the sample can be seen, but not touched. */
  live: boolean;
  opening: { name: string; part: number | null } | null;
  trouble: { reason: Trouble; name: string } | null;
  dismiss: () => void;
  open: (source: Source) => void;
  sound: Sound;
  edit: Edit;
  changeSound: Change;
  changeEdit: (next: Partial<Edit> | ((now: Edit) => Partial<Edit>), label?: string) => void;
  undo: () => void;
  redo: () => void;
  canUndo: boolean;
  canRedo: boolean;
  weighed: Weighed | null;
  /** From 0 to 1 while a long recording is measured. */
  measuring: number | null;
  /** The treated recording as far as it is known. */
  shape: Shape | null;
  parts: Stretch[];
  seconds: number;
  player: Player;
  playing: Playing;
  /** The second of the recording that is heard, and the way back. */
  place: () => number;
  seek: (moment: number) => void;
  view: Stretch;
  setView: (view: Stretch) => void;
  zoom: (factor: number, around?: number) => void;
  mode: Mode;
  setMode: (mode: Mode) => void;
  mark: Stretch | null;
  setMark: (mark: Stretch | null) => void;
  output: Output;
  setOutput: (output: Partial<Output>) => void;
  kinds: readonly FileKind[];
  title: string | null;
  setTitle: (title: string | null) => void;
  draft: Draft;
  /** Whether the recording itself is kept on this device. */
  keeps: "yes" | "large" | "refused";
};
const Shared = createContext<Bench | null>(null);
export function useBench(): Bench {
  const bench = useContext(Shared);
  if (!bench) throw new Error("Only for the editor.");
  return bench;
}

/** Recordings longer than this are measured in the background, and a new setting interrupts the old one. */
const long = 90;
/** Shortest stretch that fills the window, in seconds. */
const closest = 0.02;

export function BenchProvider({ first, children }: { /** The sample as it was measured while the site was built. */ first: First; children: ReactNode }) {
  const [engine] = useState(() => new Engine());
  const [player] = useState(() => new Player(engine, 44_100));
  const playing = useSyncExternalStore(player.subscribe, player.snapshot, player.snapshot);
  const [preview] = useState(() => previewOf(first));
  const [take, setTake] = useState<Take | null>(preview.take);
  const [opening, setOpening] = useState<Bench["opening"]>({ name: "", part: null });
  const [trouble, setTrouble] = useState<Bench["trouble"]>(null);
  const history = useHistory<Project>(first.project);
  const { value: project, set, reset, undo, redo, canUndo, canRedo } = history;
  const { sound, edit } = project;
  const [view, setWholeView] = useState<Stretch>({ from: 0, to: first.opened.seconds });
  const [mode, setMode] = useState<Mode>("wave");
  const [mark, setMark] = useState<Stretch | null>(null);
  const [output, setWholeOutput] = useState<Output>(defaultOutput);
  const [kinds, setKinds] = useState<readonly FileKind[]>(["wav", "flac"]);
  const [title, setTitle] = useState<string | null>(null);
  const [keeps, setKeeps] = useState<Bench["keeps"]>("yes");
  const [measuring, setMeasuring] = useState<number | null>(null);
  const [growing, setGrowing] = useState<{ id: number; shape: Shape } | null>(null);
  const opened = take?.opened ?? null;
  const duration = opened?.seconds ?? 1;
  const id = take?.id ?? 0;
  const live = id > 0;

  // Where something of one's own opens, the sample does not show first.
  useLayoutEffect(() => {
    delete document.documentElement.dataset.own;
    if (!expectsOwn("editor")) return;
    setTake(null);
    setWholeView({ from: 0, to: 1 });
    reset({ sound: polished("voice", 0), edit: wholeOf(1) });
  }, [reset]);

  /** Counts the openings, so that the last one wins, however long an earlier one takes. */
  const turn = useRef(0);
  const latest = useRef({ take, project, title });
  useEffect(() => {
    latest.current = { take, project, title };
  });

  const load = useCallback(
    async (source: Source, kept?: Partial<Kept>): Promise<boolean> => {
      turn.current += 1;
      const mine = turn.current;
      const name = source.file?.name ?? "";
      setTrouble(null);
      setOpening({ name, part: null });
      try {
        const most = mostSamples();
        const order = source.file ? await sourceOf(source.file, most) : { sample: source.sample };
        if (mine !== turn.current) return false;
        const answer = await engine.ask(
          "open",
          { source: order, most },
          {
            lane: "open",
            urgent: 8,
            progress: (part) => {
              if (mine === turn.current) setOpening({ name, part });
            },
          },
          "pcm" in order ? order.pcm.channels.map(({ buffer }) => buffer) : [],
        );
        if (!answer || mine !== turn.current) return false;
        const id = kept?.id ?? Date.now();
        player.load(answer.rate);
        setTake({ id, source, opened: answer });
        reset(kept?.project ?? firstProject(source, answer));
        setTitle(kept?.title ?? null);
        setMark(null);
        setWholeView({ from: 0, to: answer.seconds });
        setMeasuring(null);
        setGrowing(null);
        if (kept?.output) setWholeOutput(kept.output);
        if (kept?.mode) setMode(kept.mode);
        const { file } = source;
        if (file && file.size > mostKept) {
          setKeeps("large");
          void removeKey(recordingKey).catch(() => undefined);
        } else if (!kept?.id) {
          writeKey(recordingKey, { id, source }).then(
            () => mine === turn.current && setKeeps("yes"),
            () => mine === turn.current && setKeeps("refused"),
          );
        }
        return true;
      } catch (error) {
        if (mine === turn.current) setTrouble({ reason: error instanceof Problem ? error.reason : "internal", name });
        return false;
      } finally {
        if (mine === turn.current) setOpening(null);
      }
    },
    [engine, player, reset],
  );

  const open = useCallback(
    (source: Source) => {
      const before = latest.current;
      // What happens next happens in the window, and a file saved before is about the old recording.
      window.scrollTo({ top: 0 });
      toast.dismiss("saved");
      void load(source).then((done) => {
        if (!done || !before.take?.source.file) return;
        const { take: old, project: settings, title: name } = before;
        toast(t("Opened {name}", { name: nameOf(source) }), { id: "opened", action: { label: t("Back to {name}", { name: nameOf(old.source) }), onClick: () => void load(old.source, { project: settings, title: name }) } });
      });
    },
    [load],
  );

  // What to begin with: something handed over by another page, the work of the
  // last visit, or the sample.
  const [settled, setSettled] = useState(false);
  const restored = useRef<Kept | null>(null);
  const settings = useMemo<Kept | null>(() => (settled && take && live && keeps === "yes" ? { id: take.id, project, output, title, mode } : null), [settled, take, live, keeps, project, output, title, mode]);
  const draft = useDraft<Kept>(settingsKey, settings, (value) => {
    restored.current = value;
  }, 2);
  const { ready } = draft;
  useEffect(() => {
    if (!ready || settled) return;
    const start = async () => {
      const handed = await collectForEditor();
      // A file that arrived in the meantime goes first.
      if (turn.current > 0) return;
      if (handed?.file) return load({ file: handed.file });
      if (handed?.sample) return load({ sample: handed.sample }, handed.sound && handed.edit ? { project: { sound: handed.sound, edit: handed.edit } } : undefined);
      const kept = restored.current;
      const recording = kept && (await readKey<{ id: number; source: Source }>(recordingKey).catch(() => undefined));
      if (turn.current > 0) return;
      if (kept && recording?.id === kept.id && (await load(recording.source, kept))) return;
      if (turn.current > (kept ? 1 : 0)) return;
      return load({ sample: "voice" });
    };
    setSettled(true);
    void start();
  }, [ready, settled, load]);

  useEffect(() => {
    void engine.ask("kinds", {}).then((answer) => {
      if (answer) setKinds(answer);
    });
    return () => {
      player.close();
      engine.close();
    };
  }, [engine, player]);

  const changeSound = useCallback<Change>(
    (next, label) =>
      set((now) => {
        const sound = typeof next === "function" ? next(now.sound) : next;
        return sound === now.sound ? now : { ...now, sound };
      }, label),
    [set],
  );
  const changeEdit = useCallback<Bench["changeEdit"]>((next, label) => set((now) => ({ ...now, edit: { ...now.edit, ...(typeof next === "function" ? next(now.edit) : next) } }), label), [set]);

  const untouched = useMemo(() => take?.source.sample === "voice" && same(project, first.project), [take, project, first]);
  const own = settings !== null && !draft.refused && !(untouched && mode === "wave");
  useEffect(() => {
    if (live) expectOwn("editor", own);
  }, [live, own]);

  // What the settings make of the recording.
  const task = useMemo(() => (id ? { id, sound, edit } : null), [id, sound, edit]);
  const slow = duration > long;
  const weighing = useNewest(
    task,
    async (order) => {
      const answer = await engine.ask(
        "weigh",
        { sound: order.sound, edit: order.edit },
        slow
          ? {
              lane: "weigh",
              urgent: 5,
              progress: setMeasuring,
              // Long recordings change from left to right while they are worked on.
              shape: (piece) =>
                setGrowing((known) => {
                  const base = known?.id === order.id ? known.shape : latest.current.take?.opened;
                  if (!base) return known;
                  const shape = { low: base.low.slice(), high: base.high.slice() };
                  shape.low.set(piece.low, piece.from);
                  shape.high.set(piece.high, piece.from);
                  return { id: order.id, shape };
                }),
            }
          : { urgent: 5 },
      );
      if (answer) {
        setMeasuring(null);
        if (slow) setGrowing({ id: order.id, shape: answer.shape });
      }
      return answer;
    },
    slow,
  );
  const weighed = weighing?.input.id === id ? weighing.output : untouched ? preview.weighed : null;
  const shape = slow ? (growing?.id === id ? growing.shape : (weighed?.shape ?? null)) : (weighed?.shape ?? null);

  const parts = useMemo(() => keptParts(edit, opened?.pauses ?? []), [edit, opened]);
  const seconds = useMemo(() => lengthOfParts(parts), [parts]);
  const { reverse } = edit;
  // First the marked part, then the settings: these start a run that keeps to it.
  useEffect(() => {
    if (mark) toast.dismiss("mark");
    if (!mark) return player.select(null);
    const ends = [toResult(parts, mark.from, reverse), toResult(parts, mark.to, reverse)];
    const range = { from: Math.min(...ends), to: Math.max(...ends) };
    // Nothing is left of a part that was cut out.
    player.select(range.to - range.from > 0.02 ? range : null);
  }, [player, mark, parts, reverse]);
  useEffect(() => {
    if (id) player.update({ sound, edit, parts, seconds });
  }, [player, id, sound, edit, parts, seconds]);
  const place = useCallback(() => toRecording(parts, player.position(), reverse), [parts, player, reverse]);
  const seek = useCallback((moment: number) => player.seek(toResult(parts, moment, reverse)), [parts, player, reverse]);
  const setView = useCallback(
    ({ from, to }: Stretch) => {
      const span = clamp(to - from, Math.min(closest, duration), duration);
      const start = clamp(from, 0, duration - span);
      setWholeView((before) => (before.from === start && before.to === start + span ? before : { from: start, to: start + span }));
    },
    [duration],
  );
  const zoom = useCallback(
    (factor: number, around?: number) => {
      const span = clamp((view.to - view.from) / factor, Math.min(closest, duration), duration);
      const heard = place();
      const middle = around ?? (heard >= view.from && heard <= view.to ? heard : (view.from + view.to) / 2);
      const part = (middle - view.from) / (view.to - view.from);
      setView({ from: middle - part * span, to: middle + (1 - part) * span });
    },
    [view, duration, place, setView],
  );
  const setOutput = useCallback((change: Partial<Output>) => setWholeOutput((now) => ({ ...now, ...change })), []);
  const dismiss = useCallback(() => setTrouble(null), []);

  const bench = useMemo<Bench>(
    () => ({ engine, take, live, opening, trouble, dismiss, open, sound, edit, changeSound, changeEdit, undo, redo, canUndo, canRedo, weighed, measuring, shape, parts, seconds, player, playing, place, seek, view, setView, zoom, mode, setMode, mark, setMark, output, setOutput, kinds, title, setTitle, draft, keeps }),
    [engine, take, live, opening, trouble, dismiss, open, sound, edit, changeSound, changeEdit, undo, redo, canUndo, canRedo, weighed, measuring, shape, parts, seconds, player, playing, place, seek, view, setView, zoom, mode, mark, output, setOutput, kinds, title, draft, keeps],
  );
  return <Shared.Provider value={bench}>{children}</Shared.Provider>;
}
