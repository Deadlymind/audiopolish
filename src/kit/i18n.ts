"use client";
// The kit's own words. They live apart from the app's dictionary, so that all
// 47 apps share one translation of them.
import { useEffect, useSyncExternalStore } from "react";
import { isTranslated, t } from "../i18n";
import { useLocale } from "../use-locale";
import { takeWords, type Words } from "./early";

let words: Words = {};
let shown = "en";
let wanted = "en";
const listeners = new Set<() => void>();
const listen = (listener: () => void) => {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
};

async function ask(language: string): Promise<Words> {
  const response = await fetch(`/kit/locales/${language}.json?look=new`, { credentials: "omit" });
  return response.ok ? ((await response.json()) as Words) : {};
}

async function load(language: string): Promise<void> {
  wanted = language;
  let next: Words = {};
  if (language !== "en") {
    try {
      next = await (takeWords("kit", language)?.catch(() => ask(language)) ?? ask(language));
    } catch {
      // English is better than nothing.
    }
  }
  // Somebody may have picked another language in the meantime.
  if (wanted !== language) return;
  words = next;
  shown = language;
  for (const listener of listeners) listener();
}

/** One of the kit's own texts, in the visitor's language. */
export function k(text: string, values?: Record<string, string | number>): string {
  const found = words[text] ?? text;
  return values ? found.replace(/\{(\w+)\}/g, (whole, name: string) => (name in values ? String(values[name]) : whole)) : found;
}

/**
 * A text of the app that came in English or has been translated already. What is translated is not looked up once more:
 * "Payment" is "Rate" in German, and the English "Rate" is "Zins".
 */
export const said = (text: string): string => (isTranslated(text) ? text : t(text));

/** `k`, for components: they show the new words when the language changes. */
export function useKitText(): typeof k {
  useSyncExternalStore(
    listen,
    () => shown,
    () => "en",
  );
  return k;
}

/** Keeps the kit's words in step with the language menu. Mounted once, by <Kit>. */
export function useKitLanguage(): void {
  const language = useLocale();
  useEffect(() => {
    if (language !== wanted) void load(language);
  }, [language]);
}
