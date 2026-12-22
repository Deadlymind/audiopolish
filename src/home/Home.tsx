"use client";
import { useCallback } from "react";
import { leaveForBatch, leaveForEditor, soundFiles } from "@/engine/incoming";
import { t } from "@/i18n";
import { toast, useCommands, useIntake } from "@/kit";
import { useLocale } from "@/use-locale";
import { Back } from "./Back";
import { Chain } from "./Chain";
import { DemoProvider } from "./demo";
import type { First } from "./first";
import { Hero } from "./Hero";
import { Pauses } from "./Pauses";
import { Targets } from "./Targets";
import "@/rack/rack.css";
import "./home.css";

export function Home({ first }: { first: First }) {
  useLocale();
  const onFiles = useCallback(async (files: File[]) => {
    const many = files.length > 1;
    const kept = many ? await leaveForBatch(files) : await leaveForEditor({ file: files[0] });
    if (kept) location.href = many ? "/batch/" : "/editor/";
    else toast.error(t("This browser does not let the page pass files on."), { description: t("Open the editor and choose the recording there."), action: { label: t("Open editor"), onClick: () => location.assign("/editor/") } });
  }, []);
  const intake = useIntake({ accept: soundFiles, multiple: true, onFiles, dropText: t("Drop to open it in the editor") });
  useCommands([{ id: "open", title: t("Open a recording"), group: t("File"), keys: "mod+o", run: intake.pick }]);
  return (
    <DemoProvider first={first}>
      {intake.field}
      <Hero pick={intake.pick} />
      <Chain />
      <Targets />
      <Pauses />
      <Back pick={intake.pick} />
    </DemoProvider>
  );
}
