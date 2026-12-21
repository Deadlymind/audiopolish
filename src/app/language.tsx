"use client";
import { useEffect, useSyncExternalStore } from "react";
import { Languages } from "lucide-react";
import "./language.css";

export const languages = {
  en: "English",
  fr: "Français",
  ar: "العربية",
  tr: "Türkçe",
  es: "Español",
  de: "Deutsch",
  it: "Italiano",
  pt: "Português",
  nl: "Nederlands",
  pl: "Polski",
  ru: "Русский",
  uk: "Українська",
  hi: "हिन्दी",
  bn: "বাংলা",
  id: "Bahasa Indonesia",
  vi: "Tiếng Việt",
  ja: "日本語",
  ko: "한국어",
  zh: "简体中文",
  ur: "اردو",
};
type Locale = keyof typeof languages;
type Dictionary = Record<string, string>;
const code = (s: string | null): Locale | undefined =>
  s && Object.hasOwn(languages, s) ? (s as Locale) : undefined;
const eventName = "loadout-language";
const key = "loadout.language";
const subscribed = (fn: () => void) => {
  window.addEventListener(eventName, fn);
  return () => window.removeEventListener(eventName, fn);
};
const snapshot = () => document.documentElement.lang || "en";
const original = () => "en";
const notify = (lang: Locale) => {
  document.documentElement.lang = lang;
  document.documentElement.dir = lang === "ar" || lang === "ur" ? "rtl" : "ltr";
  window.dispatchEvent(new Event(eventName));
};
const hint: Record<Locale, string> = {
  en: "Language",
  fr: "Langue",
  ar: "اللغة",
  tr: "Dil",
  es: "Idioma",
  de: "Sprache",
  it: "Lingua",
  pt: "Idioma",
  nl: "Taal",
  pl: "Język",
  ru: "Язык",
  uk: "Мова",
  hi: "भाषा",
  bn: "ভাষা",
  id: "Bahasa",
  vi: "Ngôn ngữ",
  ja: "言語",
  ko: "언어",
  zh: "语言",
  ur: "زبان",
};
function preference(): Locale {
  const query = code(new URLSearchParams(location.search).get("lang"));
  if (query) return query;
  try {
    return code(localStorage.getItem(key)) || "en";
  } catch {
    return "en";
  }
}
function request(lang: Locale) {
  try {
    localStorage.setItem(key, lang);
  } catch {}
  const url = new URL(location.href);
  if (url.searchParams.has("lang")) {
    url.searchParams.set("lang", lang);
    history.replaceState(history.state, "", url);
  }
  window.dispatchEvent(new CustomEvent("loadout-select", { detail: lang }));
}
export function LanguageMenu() {
  const lang =
    code(useSyncExternalStore(subscribed, snapshot, original)) || "en";
  return (
    <label
      translate="no"
      className="ld-lang"
      title={hint[lang] + " · " + languages[lang]}
    >
      <Languages aria-hidden="true" size={17} />
      <span>{lang.toUpperCase()}</span>
      <select
        value={lang}
        aria-label={hint[lang]}
        data-language=""
        onChange={(e) => request(code(e.currentTarget.value) || "en")}
      >
        {(Object.keys(languages) as Locale[]).map((k) => (
          <option key={k} lang={k} value={k}>
            {languages[k]}
          </option>
        ))}
      </select>
    </label>
  );
}

const normalize = (s: string) => s.replace(/\s+/g, " ").trim();
// Use only the exact interface strings shipped with this app. Do not feed text
// from a file, an editable region, or an exported preview into any service.
const exclude =
  "[translate=no], [data-user-content], [contenteditable], script, noscript, style, pre, code, kbd, samp, [data-radix-popper-content-wrapper] [contenteditable], [data-export], [data-preview], .ProseMirror, .tiptap, output[data-value], .markdown-body, .md-body, .editor-mirror, .rf-root, .rf-sheet, .doc-sheet, #print-portal, [data-export-root], [data-document], svg text, [role=textbox], .cm-editor, .monaco-editor, [data-language]";
const attrs = [
  "aria-label",
  "title",
  "placeholder",
  "alt",
  "aria-description",
  "aria-valuetext",
];
// Native confirmation dialogs and labels containing a counter need a lookup
// before they can be shown. Keep the internal option identifiers unchanged.
let activeWords: Dictionary = Object.create(null);
export function localized(text: string) {
  return activeWords[normalize(text)] || text;
}
function lookup(words: Dictionary, s: string) {
  if (words[s]) return words[s];
  if (s.length > 120) return;
  const suffix = /^(.+?) (\d+(?:[.,]\d+)?%?)$/.exec(s);
  if (suffix && words[suffix[1]]) return words[suffix[1]] + " " + suffix[2];
  const prefix = /^(\d[\d.,]*%?) (.+)$/.exec(s);
  if (prefix && words[prefix[2]]) return prefix[1] + " " + words[prefix[2]];
}
type Copy = { source: string; rendered: string };
export function LanguageRuntime() {
  useEffect(() => {
    let ticket = 0,
      active = true,
      current: Locale = "en",
      words: Dictionary = Object.create(null);
    const entries = new WeakMap<Node, Map<string, Copy>>();
    function render(node: Node, key: string, value: string) {
      const prior = entries.get(node)?.get(key);
      const source = prior?.rendered === value ? prior.source : value;
      if (!source || source.length > 4096) return;
      const s = normalize(source);
      if (!s) return;
      const translation = lookup(words, s);
      if (!translation && !prior) return;
      const next = translation
        ? source.replace(source.trim(), () => translation)
        : source;
      if (next === value) return;
      const known = entries.get(node) || new Map<string, Copy>();
      known.set(key, { source, rendered: next });
      entries.set(node, known);
      if (!key) {
        const option = node.parentElement;
        if (
          option instanceof HTMLOptionElement &&
          !option.hasAttribute("value")
        )
          option.value = source.trim();
        node.nodeValue = next;
      } else if (node instanceof Element) node.setAttribute(key, next);
    }
    function walk(node: Node) {
      if (node.nodeType === Node.TEXT_NODE) {
        if (!node.parentElement?.closest(exclude + ",textarea,iframe,canvas"))
          render(node, "", node.nodeValue || "");
        return;
      }
      if (!(node instanceof Element) || node.closest(exclude)) return;
      const update = (element: Element) => {
        for (const key of attrs) {
          const value = element.getAttribute(key);
          if (value) render(element, key, value);
        }
      };
      update(node);
      const cursor = document.createTreeWalker(
        node,
        NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT,
        {
          acceptNode(child) {
            return child instanceof Element && child.matches(exclude)
              ? NodeFilter.FILTER_REJECT
              : NodeFilter.FILTER_ACCEPT;
          },
        },
      );
      let next = cursor.nextNode();
      while (next) {
        if (next instanceof Element) update(next);
        else if (!next.parentElement?.matches("iframe,textarea,canvas"))
          render(next, "", next.nodeValue || "");
        next = cursor.nextNode();
      }
    }
    const observer = new MutationObserver((events) => {
      const nodes = new Set<Node>();
      for (const e of events) {
        if (e.type === "childList") {
          for (const n of e.addedNodes) nodes.add(n);
        } else nodes.add(e.target);
      }
      observer.disconnect();
      for (const n of nodes) if (n.isConnected) walk(n);
      if (active) listen();
    });
    const listen = () =>
      observer.observe(document.body, {
        attributes: true,
        attributeFilter: attrs,
        childList: true,
        subtree: true,
        characterData: true,
      });
    async function set(lang: Locale) {
      const id = ++ticket;
      try {
        const map =
          lang === "en"
            ? {}
            : ((await fetch("/locales/" + lang + ".json?v=2026.12.21-1", {
                credentials: "omit",
              }).then((r) => {
                if (!r.ok) throw Error();
                return r.json();
              })) as Dictionary);
        if (!active || id !== ticket) return;
        observer.disconnect();
        words = Object.assign(Object.create(null), map);
        activeWords = words;
        current = lang;
        notify(lang);
        walk(document.body);
        if (lang !== "en") listen();
        const alert = document.getElementById("ld-failure");
        if (alert) alert.hidden = true;
      } catch {
        if (!active || id !== ticket) return;
        const alert = document.getElementById("ld-failure");
        if (alert) alert.hidden = false;
        notify(current);
      }
    }
    const onSelect = (e: Event) => {
      const l = code((e as CustomEvent).detail);
      if (l) void set(l);
    };
    const onStorage = (e: StorageEvent) => {
      if (e.key === key) void set(code(e.newValue) || "en");
    };
    window.addEventListener("loadout-select", onSelect);
    window.addEventListener("storage", onStorage);
    const start = preference();
    if (start !== "en") {
      try {
        localStorage.setItem(key, start);
      } catch {}
      void set(start);
    }
    return () => {
      active = false;
      activeWords = Object.create(null);
      observer.disconnect();
      window.removeEventListener("loadout-select", onSelect);
      window.removeEventListener("storage", onStorage);
    };
  }, []);
  return (
    <div translate="no" id="ld-failure" hidden role="alert">
      Language unavailable. Check your connection and try again.
      <button
        type="button"
        onClick={(e) => {
          if (e.currentTarget.parentElement)
            e.currentTarget.parentElement.hidden = true;
        }}
      >
        OK
      </button>
    </div>
  );
}
