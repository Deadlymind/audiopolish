"use client";
import { Archive, Download, FolderOpen, Trash2, X } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { defaultOutput, limits, polished, type Sound } from "@/audio/settings";
import { mostZipped, zip } from "@/audio/zip";
import { Engine } from "@/engine/engine";
import { collectForBatch, collectTreatment, soundFiles } from "@/engine/incoming";
import { batchKey } from "@/engine/kept";
import { reasonFor } from "@/engine/troubles";
import { plural, t } from "@/i18n";
import { fileName, readableSize, save, toast, useCommands, useDraft, useIntake } from "@/kit";
import { Choice, NumberField, Switch } from "@/rack/Controls";
import { Format } from "@/rack/Format";
import { Knob } from "@/rack/Knob";
import { clock, digits, inLufs } from "@/rack/numbers";
import { useLocale } from "@/use-locale";
import { type Item, itemOf, type Treatment, usePile } from "./pile";
import "@/rack/rack.css";
import "./batch.css";

const first: Treatment = { exact: null, program: "voice", amount: 80, trim: true, pause: 0, output: { ...defaultOutput, bits: 16 } };
/** The same sentence, recorded three times by someone who never found the right distance. */
const samples = () => [
  itemOf(t("Take 1, far away"), t("take-1"), { sample: "voice", gain: -9 }),
  itemOf(t("Take 2, about right"), t("take-2"), { sample: "voice", gain: 6 }),
  itemOf(t("Take 3, far too close"), t("take-3"), { sample: "voice", gain: 19 }),
];
const isSample = ({ source }: Item) => "sample" in source;

const low = -48;
const high = -4;
const place = (loudness: number) => `${((Math.min(high, Math.max(low, loudness)) - low) / (high - low)) * 100}%`;

/** Where a recording lies on the scale of loudness, and where it has moved to. */
function Track({ item, target }: { item: Item; target: number | null }) {
  const { before, after } = item;
  return (
    <span className="track glass" data-ltr="" aria-hidden="true">
      {target !== null && <i className="goal" style={{ left: place(target) }} />}
      {before && after && <i className="way" style={{ left: place(Math.min(before.loudness, after.loudness)), width: `calc(${place(Math.max(before.loudness, after.loudness))} - ${place(Math.min(before.loudness, after.loudness))})` }} />}
      {before && <i className="from" style={{ left: place(before.loudness) }} />}
      {after && <i className="to" style={{ left: place(after.loudness) }} />}
    </span>
  );
}

function stateOf({ state, part, trouble, name }: Item): string {
  if (state === "waiting") return t("Waiting");
  if (state === "reading") return t("Measuring {value} %", { value: Math.round(part * 100) });
  if (state === "working") return t("Polishing {value} %", { value: Math.round(part * 100) });
  if (state === "failed") return reasonFor(trouble ?? "internal", name).join(" ");
  return state === "done" ? t("Done") : t("Ready");
}

export default function Batch() {
  useLocale();
  const pile = usePile();
  const { items, running, add, remove, outdate, run, stop } = pile;
  const [treatment, setTreatment] = useState<Treatment>(first);
  const [kinds, setKinds] = useState<readonly ("wav" | "flac" | "opus" | "aac")[]>(["wav", "flac"]);
  const [packing, setPacking] = useState(false);
  const { exact, program, amount, trim, pause, output } = treatment;

  const change = useCallback(
    (part: Partial<Treatment>) => {
      setTreatment((now) => ({ ...now, ...part }));
      outdate();
    },
    [outdate],
  );
  // The settings are kept, the recordings are not: there may be gigabytes of them.
  const kept = useMemo(() => (treatment === first ? null : treatment), [treatment]);
  const { ready } = useDraft<Treatment>(batchKey, kept, setTreatment, 1);

  const take = useCallback((files: File[]) => add(files.map((file) => itemOf(file.name, `${file.name.replace(/\.[^.]+$/, "")}-${t("polished")}`, { file })), items.some(isSample)), [add, items]);
  const { pick, field } = useIntake({ accept: soundFiles, multiple: true, onFiles: take, dropText: t("Drop to add the recordings") });

  const begun = useRef(false);
  useEffect(() => {
    if (!ready || begun.current) return;
    begun.current = true;
    const start = async () => {
      const [files, sound] = await Promise.all([collectForBatch(), collectTreatment()]);
      if (sound) setTreatment((now) => ({ ...now, exact: sound, program: sound.program, amount: sound.amount }));
      add(files?.length ? files.map((file) => itemOf(file.name, `${file.name.replace(/\.[^.]+$/, "")}-${t("polished")}`, { file })) : samples());
    };
    void start();
  }, [ready, add]);
  useEffect(() => {
    // A second engine, only to ask what this browser can write.
    const engine = new Engine();
    void engine.ask("kinds", {}).then((answer) => {
      if (answer) setKinds(answer);
      engine.close();
    });
    return () => engine.close();
  }, []);

  const done = items.filter(({ state }) => state === "done");
  const open = items.filter(({ state }) => state !== "done" && state !== "failed");
  const part = items.length ? items.reduce((sum, { state, part: own }) => sum + (state === "done" || state === "failed" ? 1 : state === "working" ? own : 0), 0) / items.length : 0;
  const sound: Sound = exact ?? polished(program, amount);
  const target = sound.level.on && sound.level.mode === "loudness" && (exact || amount === 100) ? sound.level.target : null;

  const pack = async () => {
    const size = done.reduce((sum, { after }) => sum + (after?.file.size ?? 0), 0);
    if (size > mostZipped) {
      toast.error(t("That is too much for one ZIP file."), { description: t("A ZIP file holds up to 4 GB. Download the recordings one by one, or choose FLAC or Opus.") });
      return;
    }
    setPacking(true);
    try {
      const parts = zip(done.flatMap(({ after }) => (after ? [{ name: after.file.name, parts: [after.file], size: after.file.size, sum: after.sum }] : [])));
      save(new Blob(parts, { type: "application/zip" }), fileName(t("polished-recordings"), "zip"));
    } finally {
      setPacking(false);
    }
  };
  const start = () => void run(treatment);
  useCommands([
    { id: "open", title: t("Add recordings"), group: t("File"), keys: "mod+o", run: pick },
    { id: "run", title: t("Polish all recordings"), group: t("File"), run: start, when: open.length > 0 && !running },
    { id: "zip", title: t("Download all as a ZIP file"), group: t("File"), keys: "mod+s", run: () => void pack(), when: done.length > 0 && !running },
    { id: "clear", title: t("Empty the list"), group: t("File"), run: () => add([], true), when: items.length > 0 && !running },
  ]);

  return (
    <div className="batch">
      {field}
      <div className="deck plate">
        <header className="file">
          <div className="title">
            <h1>Many recordings, one treatment</h1>
            <p>Each recording is measured by itself: its noise, its hum and its loudness.</p>
          </div>
          <button type="button" className="key" onClick={pick}>
            <FolderOpen size={18} aria-hidden="true" />
            {t("Add recordings")}
          </button>
        </header>

        <div className="pile">
          <div className="scale" data-ltr="" aria-hidden="true">
            <span className="axis">
              {[-40, -30, -20, -10].map((value) => (
                <span key={value} style={{ left: place(value) }}>
                  {digits(value)}
                </span>
              ))}
            </span>
            <span className="unit">LUFS</span>
          </div>
          <ul>
            {items.map((item) => (
              <li key={item.id} data-state={item.state}>
                <div className="who">
                  <strong data-user-content="">{item.name}</strong>
                  <small data-user-content="">{item.state === "failed" ? stateOf(item) : [item.after ? clock(item.after.seconds, 1) : item.seconds ? clock(item.seconds, 1) : "", item.after ? readableSize(item.after.file.size) : "", stateOf(item)].filter(Boolean).join(", ")}</small>
                </div>
                {item.state !== "failed" && (
                  <>
                    <Track item={item} target={target} />
                    <p className="change number" data-user-content="" data-ltr="">
                      {item.before ? digits(item.before.loudness, 1) : ""} {item.after && <strong>{digits(item.after.loudness, 1)}</strong>}
                    </p>
                  </>
                )}
                <div className="item-keys">
                  {item.after && (
                    <button type="button" className="plain square" aria-label={t("Download {name}", { name: item.after.file.name })} title={t("Download {name}", { name: item.after.file.name })} onClick={() => item.after && save(item.after.file, item.after.file.name)}>
                      <Download size={20} aria-hidden="true" />
                    </button>
                  )}
                  <button type="button" className="plain square" aria-label={t("Remove {name}", { name: item.name })} title={t("Remove {name}", { name: item.name })} disabled={running} onClick={() => remove(item.id)}>
                    <X size={20} aria-hidden="true" />
                  </button>
                </div>
                {(item.state === "working" || item.state === "reading") && <progress max={1} value={item.part} aria-label={stateOf(item)} />}
              </li>
            ))}
          </ul>
          {!items.length && (
            <button type="button" className="drop" onClick={pick}>
              <FolderOpen size={28} aria-hidden="true" />
              <strong>{t("Add recordings")}</strong>
              <span>{t("Choose as many as you like, or drop them anywhere on this page.")}</span>
            </button>
          )}
          {items.length > 0 && items.every(isSample) && (
            <p className="hint">
              {t("These three are samples: the same words, too quiet, about right and too loud. They leave as soon as you add recordings of your own.")}
            </p>
          )}
        </div>

        <aside aria-label={t("Treatment")}>
          <Knob
            value={amount}
            set={(next) => change({ exact: null, amount: next })}
            label={t("Polish")}
            text={t("{value} percent", { value: amount })}
          />
          <Choice
            label={t("Kind of recording")}
            value={program}
            set={(next) => change({ exact: null, program: next })}
            options={[
              { value: "voice", name: t("Voice") },
              { value: "music", name: t("Music") },
              { value: "soft", name: t("Soft") },
            ]}
          />
          {exact && <p className="hint">{t("These are the settings from the editor. Turning the knob replaces them.")}</p>}
          <Switch small on={trim} set={(next) => change({ trim: next })}>
            <span>{t("Trim silence at both ends")}</span>
          </Switch>
          <div className="control">
            <label htmlFor="longest">{t("Longest pause")}</label>
            <NumberField id="longest" value={pause} set={(next) => change({ pause: next >= limits.pause[0] ? next : pause || next <= 0 ? 0 : limits.pause[0] })} min={0} max={limits.pause[1]} step={0.05} decimals={2} unit="s" none={{ value: 0, word: t("Any") }} />
          </div>
          <Format output={output} set={(next) => change({ output: { ...output, ...next } })} kinds={kinds} />
        </aside>

        <div className="go">
          {running ? (
            <button type="button" className="key big" onClick={stop}>
              <X size={20} aria-hidden="true" />
              {t("Stop at {value} %", { value: Math.round(part * 100) })}
            </button>
          ) : open.length > 0 || !done.length ? (
            <button type="button" className="key main big" disabled={!open.length} onClick={start}>
              {plural(open.length, "Polish {count} recording", "Polish {count} recordings")}
            </button>
          ) : (
            <button type="button" className="key main big" disabled={packing} onClick={() => void pack()}>
              <Archive size={20} aria-hidden="true" />
              {t("Download all as a ZIP file")}
            </button>
          )}
          {!running && items.length > 0 && (
            <button type="button" className="key big stop" aria-label={t("Empty the list")} title={t("Empty the list")} onClick={() => add([], true)}>
              <Trash2 size={20} aria-hidden="true" />
            </button>
          )}
          <p role="status">
            {done.length > 0 && !running && (
              <span data-user-content="">
                {plural(done.length, "{count} recording done, {loudness}", "{count} recordings done, {loudness}", {
                  loudness: (() => {
                    const values = done.map(({ after }) => after?.loudness ?? 0);
                    const [least, most] = [Math.min(...values), Math.max(...values)];
                    return most - least < 0.1 ? inLufs(most) : t("{from} to {to}", { from: digits(least, 1), to: inLufs(most) });
                  })(),
                })}
              </span>
            )}
          </p>
        </div>
      </div>
    </div>
  );
}
