"use client";
import { useSyncExternalStore } from "react";
import { locale } from "./i18n";
function listen(fn: () => void) {
  window.addEventListener("loadout-language", fn);
  return () => window.removeEventListener("loadout-language", fn);
}
const english = () => "en";
export function useLocale(): string {
  return useSyncExternalStore(listen, locale, english);
}
