"use client";
import { t } from "@/i18n";
import { useCommands } from "@/kit";
import { kindNames } from "@/rack/Format";
import { useActions } from "./actions";
import { useBench } from "./bench";
import type { Exporter } from "./exporter";

/** Everything the editor can do, for the palette, the keyboard and the sheet with the shortcuts. */
export function useKeys({ pick, exporter }: { pick: () => void; exporter: Exporter }): void {
  const { take, live, open, undo, redo, canUndo, canRedo, player, playing, mark, setMark, mode, setMode, setView, zoom, edit, changeEdit, output } = useBench();
  const actions = useActions();
  const there = live;
  const marked = there && mark !== null;
  const { monitor, loop, matched } = playing;
  const duration = take?.opened.seconds ?? 1;
  const file = t("File");
  const listen = t("Listen");
  const cut = t("Edit");
  const look = t("View");
  useCommands([
    { id: "open", title: t("Open a recording"), group: file, keys: "mod+o", run: pick },
    { id: "download", title: t("Download {kind}", { kind: kindNames[output.kind] }), group: file, keys: "mod+s", run: () => void exporter.download(), when: there && exporter.part === null },
    { id: "voice", title: t("Open the sample with a voice"), group: file, run: () => open({ sample: "voice" }), also: t("Sample track") },
    { id: "keys", title: t("Open the sample with music"), group: file, run: () => open({ sample: "keys" }), also: t("Sample track") },
    { id: "many", title: t("Use these settings for many files"), group: file, run: () => void actions.toMany(), when: there },
    { id: "play", title: playing.state === "stopped" ? t("Play") : t("Pause"), group: listen, keys: "space", run: () => player.toggle(), when: there },
    // The window takes these itself, once it has the focus.
    { id: "step", title: t("Move along the recording"), group: listen, keys: ["left", "right"], when: there },
    { id: "stop", title: t("Stop"), group: listen, run: () => player.stop(), when: there },
    { id: "loop", title: loop ? t("Play once") : t("Play in a loop"), group: listen, run: () => player.listen({ loop: !loop }), when: there },
    { id: "hear-result", title: t("Listen to the result"), group: listen, run: () => player.listen({ monitor: "result" }), when: there && monitor !== "result" },
    { id: "hear-original", title: t("Listen to the original"), group: listen, run: () => player.listen({ monitor: "original" }), when: there && monitor !== "original" },
    { id: "hear-removed", title: t("Listen to what is removed"), group: listen, run: () => player.listen({ monitor: "removed" }), when: there && monitor !== "removed" },
    { id: "matched", title: matched ? t("Original as loud as it was recorded") : t("Original as loud as the result"), group: listen, run: () => player.listen({ matched: !matched }), when: there },
    { id: "undo", title: t("Undo"), group: cut, keys: "mod+z", run: undo, when: there && canUndo },
    { id: "redo", title: t("Redo"), group: cut, keys: ["mod+shift+z", "mod+y"], run: redo, when: there && canRedo },
    { id: "mark", title: t("Mark a part, from where it plays"), group: cut, keys: ["shift+left", "shift+right"], when: there },
    { id: "all", title: t("Mark everything"), group: cut, keys: "mod+a", run: actions.markAll, when: there, whileWriting: false },
    { id: "cut", title: t("Cut the marked part out"), group: cut, keys: ["delete", "backspace"], run: actions.marked(actions.cut), when: there },
    { id: "keep", title: t("Keep only the marked part"), group: cut, run: actions.keep, when: marked },
    { id: "back", title: t("Put the cut part back"), group: cut, run: actions.putBack, when: marked && actions.canPutBack },
    { id: "learn", title: t("Learn the noise from the marked part"), group: cut, run: actions.learn, when: marked },
    { id: "unmark", title: t("Remove the mark"), group: cut, keys: "escape", run: () => setMark(null), when: marked },
    { id: "trim", title: t("Trim silence"), group: cut, run: actions.trim, when: there },
    { id: "reverse", title: edit.reverse ? t("Play it forwards") : t("Reverse"), group: cut, run: () => changeEdit({ reverse: !edit.reverse }), when: there },
    { id: "in", title: t("Zoom in"), group: look, keys: ["plus", "="], run: () => zoom(2), when: there },
    { id: "out", title: t("Zoom out"), group: look, keys: "-", run: () => zoom(0.5), when: there },
    { id: "whole", title: t("Show the whole recording"), group: look, keys: "0", run: () => setView({ from: 0, to: duration }), when: there },
    { id: "look", title: mode === "wave" ? t("Show the spectrogram") : t("Show the waveform"), group: look, run: () => setMode(mode === "wave" ? "spectrum" : "wave"), when: there },
  ]);
}
