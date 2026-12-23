"use client";
// Everything the 47 apps share, mounted once in the root layout, inside the theme provider.
import { usePathname } from "next/navigation";
import { useEffect } from "react";
import { appOf } from "./apps";
import { useCommandKeys, useCommands } from "./commands";
import { repeatEarly } from "./early";
import { useKitLanguage } from "./i18n";
import { isWriting } from "./keys";
import { Launcher } from "./Launcher";
import { useServiceWorker } from "./offline";
import { type Page, Palette } from "./Palette";
import { showPanel } from "./panels";
import { setCurrentApp } from "./save";
import { Shortcuts } from "./Shortcuts";
import { Toasts } from "./toast";
import { useWholeWords } from "./whole";
import "./kit.css";

/**
 * `app` is the id in apps.ts. `pages` are the pages the command palette can go to.
 * `paletteKey` is for apps where Ctrl+K already means something, such as a link in a text editor.
 */
/** Pages people read. On every other one they work, and the whole app is kept for the next time. */
const reading = /^\/((faq|privacy|guides?|about|terms|imprint)(\/.*)?)?$/;

export function Kit({ app, pages, paletteKey = "mod+k" }: { app: string; pages: readonly Page[]; paletteKey?: string }) {
  setCurrentApp(app);
  useKitLanguage();
  useCommandKeys();
  useWholeWords();
  useServiceWorker(!reading.test(usePathname()) || appOf(app)?.at === "/");
  useCommands([
    { id: "kit-palette", title: "", keys: [paletteKey, "mod+shift+p"], run: () => showPanel("palette"), whileWriting: true, onlyKeys: true },
    { id: "kit-keys", title: "", keys: "?", run: () => showPanel("keys"), onlyKeys: true },
  ]);

  // Tests wait for this mark: from now on the page reacts.
  useEffect(() => {
    document.documentElement.dataset.loadout = "ready";
    // After the other parts of the page have set themselves up, too.
    queueMicrotask(repeatEarly);
  }, []);

  // "/" jumps to the search field of the page, when it has one.
  useEffect(() => {
    const press = (event: KeyboardEvent) => {
      if (event.key !== "/" || event.ctrlKey || event.metaKey || event.altKey || event.defaultPrevented || isWriting(event.target)) return;
      const field = document.querySelector<HTMLInputElement>("[data-search-field]");
      if (!field || document.querySelector("dialog:modal")) return;
      event.preventDefault();
      field.focus();
      field.select();
    };
    window.addEventListener("keydown", press);
    return () => window.removeEventListener("keydown", press);
  }, []);

  return (
    <>
      <Launcher />
      <Palette pages={pages} />
      <Shortcuts />
      <Toasts />
    </>
  );
}
