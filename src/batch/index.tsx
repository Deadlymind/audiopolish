"use client";
import { Archive, FolderOpen, Trash2, X } from "lucide-react";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { limits } from "@/audio/settings";
import { mostZipped, zip } from "@/audio/zip";
import { Engine } from "@/engine/engine";
import { expectOwn } from "@/engine/expects";
import { collectForBatch, collectTreatment, soundFiles } from "@/engine/incoming";
import { batchKey } from "@/engine/kept";
import { plural, t } from "@/i18n";
import { fileName, save, toast, useCommands, useDraft, useIntake } from "@/kit";
import { Control, Switch } from "@/rack/Controls";
import { Format } from "@/rack/Format";
import { aboutKind, Kinds } from "@/rack/Kinds";
import { Dial, LittleKnob } from "@/rack/Knob";
import { clock, digits, inLufs } from "@/rack/numbers";
import { useLocale } from "@/use-locale";
import { atStake, isFresh, isOpen, isSample, type Item, itemOf, markOf, nameOf } from "./items";
import { useListening } from "./listening";
import { usePile } from "./pile";
import { place, Row } from "./Row";
import { firstTreatment, mixedTo, ofProgram, setsLoudness, targetFor, type Treatment, withSound } from "./treatment";
import "@/rack/rack.css";
import "./batch.css";

/** The same sentence, recorded three times on the way to the microphone. */
const samples = () => [
  itemOf({ sample: "voice", gain: -9 }, "Take 1, far away", "take-1"),
  itemOf({ sample: "voice", gain: 1 }, "Take 2, a step closer", "take-2"),
  itemOf({ sample: "voice", gain: 11 }, "Take 3, up close", "take-3"),
];
const itemsOf = (files: readonly File[]) => files.map((file) => itemOf({ file }, file.name));

/** How long removed recordings can be put back, in milliseconds. */
const reprieve = 20_000;

/** How many are ready, and how loud they are now. */
function summary(done: readonly Item[]): string {
  const values = done.map(({ result }) => result?.loudness ?? 0);
  const [least, most] = [Math.min(...values), Math.max(...values)];
  const loudness = digits(least, 1) === digits(most, 1) ? inLufs(most) : t("{from} to {to}", { from: digits(least, 1), to: inLufs(most) });
  return plural(done.length, "{count} recording done, {loudness}", "{count} recordings done, {loudness}", { loudness });
}

export default function Batch() {
  useLocale();
  const [settled, setSettled] = useState(false);
  const { items, running, add, remove, saved, run, stop } = usePile(samples, settled);
  const listening = useListening(items);
  const [treatment, setTreatment] = useState<Treatment>(firstTreatment);
  const [kinds, setKinds] = useState<readonly ("wav" | "flac" | "opus" | "aac")[]>(["wav", "flac"]);
  const [packing, setPacking] = useState(false);
  const { exact, program, amount, target, mono, trim, pause, output } = treatment;
  const change = (part: Partial<Treatment>) => setTreatment((now) => ({ ...now, ...part }));
  // The settings are kept, the recordings are not: there may be gigabytes of them.
  const kept = useMemo(() => (treatment === firstTreatment ? null : treatment), [treatment]);
  const { ready } = useDraft<Treatment>(batchKey, kept, setTreatment, 2);

  const take = useCallback((files: File[]) => add(itemsOf(files), items.some(isSample)), [add, items]);
  const { pick, field } = useIntake({ accept: soundFiles, multiple: true, onFiles: take, dropText: t("Drop to add the recordings") });

  const begun = useRef(false);
  useEffect(() => {
    if (!ready || begun.current) return;
    begun.current = true;
    const start = async () => {
      const [files, handed] = await Promise.all([collectForBatch(), collectTreatment()]);
      if (handed) setTreatment((now) => withSound(now, handed.sound, handed.channels));
      if (files?.length) add(itemsOf(files), true);
      expectOwn("batch", false);
      setSettled(true);
    };
    void start();
  }, [ready, add]);
  useLayoutEffect(() => {
    if (settled) delete document.documentElement.dataset.own;
  }, [settled]);
  useEffect(() => {
    // A second engine, only to ask what this browser can write.
    const engine = new Engine();
    void engine.ask("kinds", {}).then((answer) => {
      if (answer) setKinds(answer);
      engine.close();
    });
    return () => engine.close();
  }, []);

  const mark = useMemo(() => markOf(treatment), [treatment]);
  const open = items.filter((item) => isOpen(item, mark));
  const made = items.filter(({ result }) => result !== null);
  const outdated = made.some((item) => !isFresh(item, mark));
  const goal = setsLoudness(treatment);
  const lone = goal && !mono && items.some(({ facts }) => facts?.channels === 1);

  // Closing the page would throw this away. The browser asks before it does.
  const risk = atStake(items, running !== null);
  useEffect(() => {
    if (!risk) return;
    const ask = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener("beforeunload", ask);
    return () => window.removeEventListener("beforeunload", ask);
  }, [risk]);

  const pack = async () => {
    const files = made.flatMap(({ result }) => (result ? [result] : []));
    if (files.reduce((sum, { file }) => sum + file.size, 0) > mostZipped) {
      toast.error(t("That is too much for one ZIP file."), { description: t("A ZIP file holds up to 4 GB. Download the recordings one by one, or choose FLAC or Opus.") });
      return;
    }
    setPacking(true);
    try {
      const parts = zip(files.map(({ file, sum }) => ({ name: file.name, parts: [file], size: file.size, sum })));
      save(new Blob(parts, { type: "application/zip" }), fileName(t("polished-recordings"), "zip"));
      saved(made.map(({ id }) => id));
    } finally {
      setPacking(false);
    }
  };
  const download = ({ id, result }: Item) => {
    if (!result) return;
    save(result.file, result.file.name);
    saved([id]);
  };
  /** What was taken out while the message about it can be seen. */
  const lately = useRef<{ until: number; gone: readonly Item[]; back: readonly (() => void)[] }>({ until: 0, gone: [], back: [] });
  const drop = (more: readonly Item[]) => {
    const now = performance.now();
    const former = now < lately.current.until ? lately.current : null;
    const gone = [...(former?.gone ?? []), ...more];
    const back = [remove(more.map(({ id }) => id)), ...(former?.back ?? [])];
    // Together they may be the work of an hour, so there is time to change one's mind.
    lately.current = { until: now + reprieve, gone, back };
    const [first] = gone;
    toast(gone.length === 1 ? t("Removed {name}", { name: nameOf(first) }) : plural(gone.length, "Removed {count} recording", "Removed {count} recordings"), {
      id: "removed",
      duration: reprieve,
      action: {
        label: gone.length === 1 ? t("Put it back") : t("Put them back"),
        onClick: () => {
          lately.current = { until: 0, gone: [], back: [] };
          for (const one of back) one();
        },
      },
    });
  };
  const start = () => void run(treatment);
  const { heard, toggle } = listening;
  const hear = () => {
    const item = items.find(({ id }) => id === heard?.id);
    if (item && heard) toggle(item, heard.side);
  };
  useCommands([
    { id: "open", title: t("Add recordings"), group: t("File"), keys: "mod+o", run: pick },
    { id: "run", title: t("Polish all recordings"), group: t("File"), run: start, when: open.length > 0 && running === null },
    { id: "zip", title: t("Download all as a ZIP file"), group: t("File"), keys: "mod+s", run: () => void pack(), when: made.length > 0 && running === null },
    { id: "clear", title: t("Empty the list"), group: t("File"), run: () => drop(items), when: items.length > 0 && running === null },
    { id: "play", title: heard?.on ? t("Pause") : t("Play"), group: t("Listen"), keys: "space", run: hear, when: heard !== null },
  ]);

  const working = items.find(({ state }) => state === "working");
  const say = () => {
    if (running !== null) return working ? t("Polishing {name}", { name: nameOf(working) }) : "";
    if (!items.length) return t("Add recordings first.");
    if (outdated) return t("The settings have changed. The finished files stay until you polish again.");
    if (made.length) return summary(made);
    if (!open.length) return t("None of these can be used. Add other recordings.");
    if (open.some(({ facts }) => !facts)) return t("Measuring the recordings");
    return plural(open.length, "{count} recording, {length} long", "{count} recordings, {length} in all", { length: clock(open.reduce((sum, { seconds }) => sum + seconds, 0), 0) });
  };
  const zipped = (
    <>
      <Archive size={20} aria-hidden="true" />
      {t("Download all as a ZIP file")}
    </>
  );
  return (
    <div className="batch">
      {field}
      <div className="stack">
        <div className="pile plate">
          <header className="title">
            <h1>Many recordings, one treatment</h1>
            <p>Each recording is measured by itself: its noise, its hum and its loudness.</p>
          </header>
          {items.length > 0 && (
            <div className="scale" aria-hidden="true">
              <span className="axis number" data-ltr="">
                <span className="unit" translate="no">
                  LUFS
                </span>
                {[-40, -30, -20, -10].map((value) => (
                  <span key={value} style={{ left: place(value) }}>
                    {digits(value)}
                  </span>
                ))}
              </span>
              <span className="versions">
                <span>{t("Original")}</span>
                <span>{t("Result")}</span>
              </span>
            </div>
          )}
          <ul>
            {items.map((item) => (
              <Row key={item.id} item={item} mark={mark} mono={mono} target={goal ? targetFor(treatment, item.facts?.channels ?? 2) : null} running={running !== null} listening={listening} download={() => download(item)} remove={() => drop([item])} />
            ))}
          </ul>
          {items.length > 0 && items.every(isSample) && <p className="hint">{t("These three are samples: the same words from three distances. They leave as soon as you add recordings of your own.")}</p>}
          <div className="adding" data-empty={items.length ? undefined : ""}>
            <button type="button" className="drop" onClick={pick} disabled={running !== null}>
              <FolderOpen size={items.length ? 20 : 24} aria-hidden="true" />
              <strong>{t("Add recordings")}</strong>
              <span>{t("Choose as many as you like, or drop files and folders anywhere on this page.")}</span>
            </button>
            {items.length > 0 && (
              <button type="button" className="plain" disabled={running !== null} onClick={() => drop(items)}>
                <Trash2 size={18} aria-hidden="true" />
                {t("Empty the list")}
              </button>
            )}
          </div>
        </div>

        <section className="ship plate" aria-label={t("Files")}>
          <p role="status" data-user-content="">
            {say()}
          </p>
          {/* On a small screen the knob stands below the list, which may be long. */}
          <a className="key big to-knob" href="#treatment" aria-label={t("Treatment")} title={t("Treatment")}>
            <LittleKnob size={28} />
          </a>
          {running === null && open.length > 0 && made.length > 0 && (
            <button key="zip" type="button" className="key big zip" disabled={packing} onClick={() => void pack()}>
              {zipped}
            </button>
          )}
          {/* One button for what comes next, so that the keyboard stays where it is. */}
          {running !== null ? (
            <button key="next" type="button" className="key big" onClick={stop}>
              <X size={20} aria-hidden="true" />
              {t("Stop at {value} %", { value: Math.round(running * 100) })}
            </button>
          ) : open.length > 0 || !made.length ? (
            <button key="next" type="button" className="key main big" disabled={!open.length} onClick={start}>
              {open.length ? plural(open.length, "Polish {count} recording", "Polish {count} recordings") : t("Polish the recordings")}
            </button>
          ) : (
            <button key="next" type="button" className="key main big" disabled={packing} onClick={() => void pack()}>
              {zipped}
            </button>
          )}
        </section>
      </div>

      {/* One run, one treatment: while it lasts the settings stay as they are. */}
      <aside id="treatment" className="treatment plate" aria-label={t("Treatment")} inert={running !== null}>
        <Dial value={amount} set={(next) => change({ exact: null, amount: next })} />
        <div className="choices">
          <Kinds value={program} set={(next) => setTreatment((now) => ofProgram(now, next))} />
          <p className="hint about">{exact ? t("These are the settings from the editor. Turning the knob replaces them.") : aboutKind(program)}</p>
          {goal && <Control label={t("Target loudness")} value={target} set={(next) => change({ target: next })} min={limits.target[0]} max={limits.target[1]} step={0.1} decimals={1} unit="LUFS" fader={false} />}
          {lone && <p className="hint">{t("Recordings with one channel get 3 LU less. They play from both speakers, so all sound equally loud.")}</p>}
          <Switch small on={mono} set={(next) => setTreatment((now) => mixedTo(now, next))}>
            <span>{t("Mix to mono")}</span>
          </Switch>
          <Switch small on={trim} set={(next) => change({ trim: next })}>
            <span>{t("Trim silence at both ends")}</span>
          </Switch>
          <Control label={t("Longest pause")} value={pause} set={(next) => change({ pause: next >= limits.pause[0] ? next : pause || next <= 0 ? 0 : limits.pause[0] })} min={0} max={limits.pause[1]} step={0.05} decimals={2} unit="s" none={{ value: 0, word: t("Any") }} fader={false} />
          <Format output={output} set={(next) => change({ output: { ...output, ...next } })} kinds={kinds} />
        </div>
      </aside>
    </div>
  );
}
