"use client";
import { ArrowDownToLine, FolderOpen, Redo2, Undo2 } from "lucide-react";
import { useCallback, useRef, useState } from "react";
import { soundFiles } from "@/engine/incoming";
import { t } from "@/i18n";
import { useIntake } from "@/kit";
import { Facts } from "@/rack/Facts";
import { digits, inLufs } from "@/rack/numbers";
import { useLocale } from "@/use-locale";
import { useActions } from "./actions";
import { BenchProvider, nameOf, useBench } from "./bench";
import { Export } from "./Export";
import { useExporter } from "./exporter";
import { Front } from "./Front";
import { useKeys } from "./keys";
import { Lengths } from "./Lengths";
import { Modules, type Panel } from "./Modules";
import { Notice } from "./Notice";
import type { First } from "./preview";
import { Screen } from "./Screen";
import { Status } from "./Status";
import { Strip } from "./Strip";
import { Clock, PlayKey, Transport } from "./Transport";
import "@/rack/rack.css";
import "./tool.css";

/** Name and facts of the recording, and whether it is kept. */
function Title() {
  const { take, draft, keeps } = useBench();
  const opened = take?.opened;
  const facts = opened ? [opened.had > 2 ? t("{count} channels, mixed to stereo", { count: opened.had }) : opened.channels > 1 ? t("Stereo") : t("Mono"), t("{value} kHz", { value: digits(opened.rate / 1000, opened.rate % 1000 ? 1 : 0) })] : [];
  const lost = keeps === "large" ? t("Too large to be kept in this browser. Download the result before you leave.") : keeps === "refused" || draft.refused ? t("This browser keeps nothing. Download the result before you leave.") : null;
  // These words hold their place from the start: the window below must not move when they appear.
  const unsaid = lost || draft.savedAt || draft.pending ? undefined : ({ visibility: "hidden" } as const);
  return (
    <div className="title">
      <h1 data-user-content="" dir="auto" title={take ? nameOf(take.source) : undefined}>
        {take ? nameOf(take.source) : t("Editor")}
      </h1>
      <p>
        <span className="format" data-user-content="">
          <Facts of={facts} />
        </span>{" "}
        <span style={unsaid}>{lost ?? (draft.pending ? t("Saving") : t("Kept in this browser"))}</span>
      </p>
    </div>
  );
}

function Workbench() {
  useLocale();
  const { take, live, open, undo, redo, canUndo, canRedo, view, weighed } = useBench();
  const { toMany } = useActions();
  const exporter = useExporter();
  const sheet = useRef<HTMLElement>(null);
  const [panel, setPanel] = useState<Panel>("noise");
  const onFiles = useCallback((files: File[]) => (files.length > 1 ? void toMany(files) : open({ file: files[0] })), [open, toMany]);
  const { pick, field } = useIntake({ accept: soundFiles, multiple: true, onFiles, dropText: t("Drop to open the recording") });
  useKeys({ pick, exporter });
  const zoomed = take !== null && view.to - view.from < take.opened.seconds - 0.001;
  const tabs: [Panel, string][] = [
    ["noise", t("Noise")],
    ["cuts", t("Cuts")],
    ["gate", t("Gate")],
    ["level", t("Level")],
    ["limiter", t("Limiter")],
    ["lengths", t("Length")],
  ];
  return (
    <div className="bench">
      {field}
      <div className="deck plate">
        <header className="file">
          <Title />
          <div className="file-keys">
            <button type="button" className="key square" aria-label={t("Undo")} title={t("Undo")} disabled={!canUndo} onClick={undo}>
              <Undo2 size={20} aria-hidden="true" />
            </button>
            <button type="button" className="key square" aria-label={t("Redo")} title={t("Redo")} disabled={!canRedo} onClick={redo}>
              <Redo2 size={20} aria-hidden="true" />
            </button>
            <button type="button" className="key" onClick={pick}>
              <FolderOpen size={18} aria-hidden="true" />
              {t("Open a recording")}
            </button>
          </div>
        </header>
        <div className="window glass" data-zoomed={zoomed || undefined}>
          <Screen />
          {zoomed && <Strip />}
          <Status />
          <Notice />
        </div>
        <Front />
        <Transport />
      </div>
      <Export exporter={exporter} sheet={sheet} />
      <div className="rack">
        <fieldset className="tabs" aria-label={t("Modules")}>
          {tabs.map(([id, name]) => (
            <button key={id} type="button" aria-pressed={panel === id} onClick={() => setPanel(id)}>
              {name}
            </button>
          ))}
        </fieldset>
        <div className="modules" data-shown={panel} inert={!live}>
          <Modules lengths={<Lengths />} />
        </div>
      </div>
      <div className="more">
        <p>
          {t("Nothing at hand?")}{" "}
          <button type="button" className="plain" onClick={() => open({ sample: "voice" })}>
            {t("Open the sample with a voice")}
          </button>
          <button type="button" className="plain" onClick={() => open({ sample: "keys" })}>
            {t("Open the sample with music")}
          </button>
        </p>
        <button type="button" className="plain" disabled={!live} onClick={() => void toMany()}>
          {t("Use these settings for many files")}
        </button>
      </div>
      {/* On small screens: what has to be at hand wherever the page is scrolled to. */}
      <div className="dock">
        <PlayKey />
        <p className="number" data-user-content="" data-ltr="">
          <Clock />
          <strong>{weighed ? inLufs(weighed.after.loudness) : "– LUFS"}</strong>
        </p>
        <button type="button" className="key main" disabled={!live} onClick={() => sheet.current?.showPopover()}>
          <ArrowDownToLine size={20} aria-hidden="true" />
          {t("Export")}
        </button>
      </div>
    </div>
  );
}

export default function Editor({ first }: { first: First }) {
  return (
    <BenchProvider first={first}>
      <Workbench />
    </BenchProvider>
  );
}
