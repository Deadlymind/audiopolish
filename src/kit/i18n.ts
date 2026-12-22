"use client";
// The kit's own words. They live apart from the app's dictionary, so that all
// 47 apps share one translation of them.
import { useEffect, useSyncExternalStore } from "react";
import { useLocale } from "../use-locale";

type Words = Record<string, string>;
let words: Words = {};
let shown = "en";
const listeners = new Set<() => void>();
const listen = (listener: () => void) => {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
};

async function load(language: string): Promise<void> {
  let next: Words = {};
  if (language !== "en") {
    try {
      const response = await fetch(`/kit/locales/${language}.json`, { credentials: "omit" });
      if (response.ok) next = (await response.json()) as Words;
    } catch {
      // English is better than nothing.
    }
  }
  words = next;
  shown = language;
  for (const listener of listeners) listener();
}

/** One of the kit's own texts, in the visitor's language. */
export function k(text: string, values?: Record<string, string | number>): string {
  const found = words[text] ?? text;
  return values ? found.replace(/\{(\w+)\}/g, (whole, name: string) => (name in values ? String(values[name]) : whole)) : found;
}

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
    if (language !== shown) void load(language);
  }, [language]);
}
