"use client";
import { useEffect, useState, useSyncExternalStore } from "react";
import { usePathname } from "next/navigation";
import { Languages } from "lucide-react";
import { isTranslated, normalizeKey, t, setDictionary, wordFor } from "@/i18n";
import { languageOf, showPage, takeWords } from "@/kit/early";
import { useLocale } from "@/use-locale";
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
/**
 * The language to begin with. It counts as chosen when the address names it or somebody picked it here.
 * The language of the browser does not: then the address stays as it is, and whoever gets a link reads their own.
 */
function preference(): { lang: Locale; chosen: boolean } {
  let picked: string | null = null;
  try {
    picked = localStorage.getItem(key);
  } catch {}
  const query = code(new URLSearchParams(location.search).get("lang"));
  return {
    lang:
      code(languageOf(location.search, picked, navigator.languages ?? [])) ||
      "en",
    chosen: Boolean(query || code(picked)),
  };
}
async function load(lang: Locale): Promise<Dictionary> {
  // The classic design has a file of the same name. See callWords in src/kit/early.ts.
  const response = await fetch("/locales/" + lang + ".json?look=new", {
    credentials: "omit",
  });
  if (!response.ok) throw Error();
  return (await response.json()) as Dictionary;
}
/** A first failure may be a hiccup, or the page is just being left: nobody needs to hear of that. */
async function wordsOf(lang: Locale): Promise<Dictionary> {
  const checked = (map: Dictionary) => {
    if (!map || typeof map !== "object" || Array.isArray(map)) throw Error();
    return map;
  };
  try {
    return checked(await (takeWords("app", lang) ?? load(lang)));
  } catch {
    await new Promise((resolve) => setTimeout(resolve, 900));
    return checked(await load(lang));
  }
}
function request(lang: Locale) {
  try {
    localStorage.setItem(key, lang);
  } catch {}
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

const exclude =
  "[translate=no]:not(html), [data-user-content], [contenteditable], script, noscript, style, pre, code, kbd, samp, [data-radix-popper-content-wrapper] [contenteditable], [data-export], [data-preview], .ProseMirror, .tiptap, output[data-value], .markdown-body, .md-body, .editor-mirror, .rf-root, .rf-sheet, .doc-sheet, #print-portal, [data-export-root], [data-document], svg text, [role=textbox], .cm-editor, .monaco-editor, [data-language]";
const attrs = [
  "aria-label",
  "title",
  "placeholder",
  "alt",
  "aria-description",
  "aria-valuetext",
  "label",
];
function lookup(words: Dictionary, s: string) {
  if (words[s]) return wordFor(s);
  if (s.length > 120) return;
  const suffix = /^(.+?) (\d+(?:[.,]\d+)?%?)$/.exec(s);
  if (suffix && words[suffix[1]]) return words[suffix[1]] + " " + suffix[2];
  const prefix = /^(\d[\d.,]*%?) (.+)$/.exec(s);
  if (prefix && words[prefix[2]]) return prefix[1] + " " + words[prefix[2]];
}
// Use exact app-owned keys only. User-provided content stays on the device.
const failure = {
  en: [
    "The language could not be loaded. Check your connection and try again.",
    "Close",
  ],
  fr: [
    "Impossible de charger la langue. Vérifiez votre connexion et réessayez.",
    "Fermer",
  ],
  ar: ["تعذّر تحميل اللغة. تحقّق من اتصالك وحاول مرة أخرى.", "إغلاق"],
  tr: ["Dil yüklenemedi. Bağlantınızı kontrol edip tekrar deneyin.", "Kapat"],
  es: [
    "No se pudo cargar el idioma. Comprueba la conexión e inténtalo de nuevo.",
    "Cerrar",
  ],
  de: [
    "Die Sprache konnte nicht geladen werden. Bitte die Verbindung prüfen und noch einmal versuchen.",
    "Schließen",
  ],
  it: [
    "Impossibile caricare la lingua. Controlla la connessione e riprova.",
    "Chiudi",
  ],
  pt: [
    "Não foi possível carregar o idioma. Verifique a conexão e tente novamente.",
    "Fechar",
  ],
  nl: [
    "De taal kon niet worden geladen. Controleer je verbinding en probeer het opnieuw.",
    "Sluiten",
  ],
  pl: [
    "Nie udało się wczytać języka. Sprawdź połączenie i spróbuj ponownie.",
    "Zamknij",
  ],
  ru: [
    "Не удалось загрузить язык. Проверьте подключение и повторите попытку.",
    "Закрыть",
  ],
  uk: [
    "Не вдалося завантажити мову. Перевірте підключення й повторіть спробу.",
    "Закрити",
  ],
  hi: [
    "भाषा लोड नहीं हो सकी। अपना कनेक्शन जाँचें और फिर कोशिश करें।",
    "बंद करें",
  ],
  bn: ["ভাষা লোড করা যায়নি। সংযোগ পরীক্ষা করে আবার চেষ্টা করুন।", "বন্ধ করুন"],
  id: ["Bahasa tidak dapat dimuat. Periksa koneksi dan coba lagi.", "Tutup"],
  vi: ["Không thể tải ngôn ngữ. Hãy kiểm tra kết nối rồi thử lại.", "Đóng"],
  ja: [
    "言語を読み込めませんでした。接続を確認してもう一度お試しください。",
    "閉じる",
  ],
  ko: ["언어를 불러올 수 없습니다. 연결을 확인하고 다시 시도하세요.", "닫기"],
  zh: ["无法加载语言。请检查网络连接后重试。", "关闭"],
  ur: [
    "زبان لوڈ نہیں ہو سکی۔ اپنا کنکشن چیک کریں اور دوبارہ کوشش کریں۔",
    "بند کریں",
  ],
};
const again: Record<Locale, string> = {
  en: "Try again",
  fr: "Réessayer",
  ar: "إعادة المحاولة",
  tr: "Tekrar dene",
  es: "Reintentar",
  de: "Erneut versuchen",
  it: "Riprova",
  pt: "Tentar novamente",
  nl: "Opnieuw proberen",
  pl: "Spróbuj ponownie",
  ru: "Повторить",
  uk: "Повторити",
  hi: "फिर कोशिश करें",
  bn: "আবার চেষ্টা করুন",
  id: "Coba lagi",
  vi: "Thử lại",
  ja: "再試行",
  ko: "다시 시도",
  zh: "重试",
  ur: "دوبارہ کوشش کریں",
};

export const localized = t;
export function useFieldLabel() {
  useLocale();
  return t;
}
type Copy = { source: string; rendered: string };
function syncAddress(lang: Locale) {
  const url = new URL(location.href);
  const selected = url.searchParams.get("lang");
  if (selected === lang || (lang === "en" && selected === null)) return;
  url.searchParams.set("lang", lang);
  history.replaceState(history.state, "", url);
}
const regions: Record<Locale, string> = {
  en: "US", fr: "FR", ar: "SA", tr: "TR", es: "ES", de: "DE", it: "IT",
  pt: "BR", nl: "NL", pl: "PL", ru: "RU", uk: "UA", hi: "IN", bn: "BD",
  id: "ID", vi: "VN", ja: "JP", ko: "KR", zh: "CN", ur: "PK",
};
function social(lang: Locale) {
  const data = (window as Window & {
    __loadoutSocial?: { name: string; copy: Record<Locale, string> };
  }).__loadoutSocial;
  if (!data) return;
  const canonical = new URL(location.origin);
  canonical.pathname = location.pathname;
  if (lang !== "en") canonical.searchParams.set("lang", lang);
  let link = document.head.querySelector<HTMLLinkElement>('link[rel="canonical"]');
  if (!link) {
    link = document.createElement("link");
    link.rel = "canonical";
    document.head.appendChild(link);
  }
  if (link.href !== canonical.href) link.href = canonical.href;

  // Keep editor data, fragments and tokens out of public preview URLs.
  const description = document.head.querySelector<HTMLMetaElement>('meta[name="description"]')?.content || data.copy[lang];
  const image = new URL("/social/" + lang + ".png?look=new", location.origin).href;
  const alt = data.name + " — " + data.copy[lang];
  for (const [key, value] of Object.entries({
    "og:locale": lang + "_" + regions[lang],
    "og:site_name": data.name, "og:type": "website", "og:url": canonical.href,
    "og:title": document.title, "og:description": description,
    "og:image": image, "og:image:alt": alt, "og:image:type": "image/png",
    "og:image:width": "1200", "og:image:height": "630",
    "twitter:card": "summary_large_image", "twitter:title": document.title,
    "twitter:description": description, "twitter:image": image, "twitter:image:alt": alt,
  })) {
    const attr = key.startsWith("og:") ? "property" : "name";
    let tag = document.head.querySelector<HTMLMetaElement>('meta[' + attr + '="' + key + '"]');
    if (!tag) {
      tag = document.createElement("meta");
      tag.setAttribute(attr, key);
      document.head.appendChild(tag);
    }
    if (tag.content !== value) tag.content = value;
  }
}
export function LanguageRuntime() {
  const pathname = usePathname();
  useEffect(() => {
    window.dispatchEvent(new Event("loadout-route"));
  }, [pathname]);
  const [failed, setFailed] = useState<Locale | null>(null);
  useEffect(() => {
    const start = preference();
    let ticket = 0,
      active = true,
      current: Locale = "en",
      { chosen } = start,
      missing: Locale | undefined,
      words: Dictionary = Object.create(null);
    const entries = new WeakMap<Node, Map<string, Copy>>();
    function render(node: Node, attr: string, value: string) {
      const prior = entries.get(node)?.get(attr);
      const source = prior?.rendered === value ? prior.source : value;
      if (!source || source.length > 16384) return;
      const s = normalizeKey(source);
      if (!s) return;
      // What t() has translated is not an English text any more, even if it looks like one.
      if (source === value && isTranslated(s)) return;
      const translation = lookup(words, s);
      if (!translation && !prior) return;
      const next = translation
        ? source.replace(source.trim(), () => translation)
        : source;
      if (next === value) return;
      const known = entries.get(node) || new Map<string, Copy>();
      known.set(attr, { source, rendered: next });
      entries.set(node, known);
      if (!attr) {
        const option = node.parentElement;
        if (
          option instanceof HTMLOptionElement &&
          !option.hasAttribute("value")
        )
          option.setAttribute("value", option.value);
        node.nodeValue = next;
      } else if (node instanceof Element) node.setAttribute(attr, next);
    }
    function attribute(element: Element, attr: string) {
      const value = element.getAttribute(attr);
      if (value) render(element, attr, value);
    }
    function walk(node: Node) {
      if (node.nodeType === Node.TEXT_NODE) {
        if (!node.parentElement?.closest(exclude + ",textarea,iframe,canvas"))
          render(node, "", node.nodeValue || "");
        return;
      }
      if (!(node instanceof Element) || node.closest(exclude)) return;
      for (const attr of attrs) attribute(node, attr);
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
      for (let next = cursor.nextNode(); next; next = cursor.nextNode()) {
        if (next instanceof Element) {
          for (const attr of attrs) attribute(next, attr);
        } else if (!next.parentElement?.matches("iframe,textarea,canvas"))
          render(next, "", next.nodeValue || "");
      }
    }
    const headEntries = new WeakMap<Element, Copy>();
    function head() {
      if (document.documentElement.hasAttribute("data-print-title")) return;
      for (const element of document.head.querySelectorAll(
        'title,meta[name="description"]',
      )) {
        const meta = element instanceof HTMLMetaElement;
        const value = meta ? element.content : element.textContent || "";
        const prior = headEntries.get(element);
        const source = prior?.rendered === value ? prior.source : value;
        const name = normalizeKey(source);
        const next =
          current === "en"
            ? source
            : words[name]
              ? wordFor(name)
              : name
                  .split(/(\s+[·|]\s+)/)
                  .map((label) =>
                    words[label]
                      ? wordFor(label)
                      : label
                          .split(/(\s+—\s+)/)
                          .map((part) =>
                            words[part]
                              ? wordFor(part)
                              : words[part + "."]
                                ? wordFor(part + ".")
                                : part,
                          )
                          .join(""),
                  )
                  .join("");
        if (value === next) continue;
        headEntries.set(element, { source, rendered: next });
        if (meta) element.content = next;
        else element.textContent = next;
      }
      social(current);
    }
    const observer = new MutationObserver((events) => {
      const added = new Set<Node>();
      let refreshHead = false;
      observer.disconnect();
      try {
        for (const e of events) {
          if (!e.target.isConnected) continue;
          if (document.head.contains(e.target)) {
            refreshHead = true;
            continue;
          }
          if (e.type === "childList") {
            for (const n of e.addedNodes) added.add(n);
          } else {
            entries.get(e.target)?.delete(e.attributeName || "");
            if (e.target instanceof Element && e.attributeName) {
              if (!e.target.closest(exclude))
                attribute(e.target, e.attributeName);
            } else added.add(e.target);
          }
        }
        for (const n of added)
          if (n.isConnected && !added.has(n.parentNode || document)) walk(n);
        if (refreshHead) head();
      } finally {
        listen();
      }
    });
    function listen() {
      if (!active) return;
      if (current !== "en") observer.observe(document.body, {
        attributes: true,
        attributeFilter: attrs,
        childList: true,
        subtree: true,
        characterData: true,
      });
      observer.observe(document.head, {
        attributes: true,
        attributeFilter: ["content"],
        childList: true,
        subtree: true,
        characterData: true,
      });
    }
    async function set(lang: Locale) {
      const id = ++ticket;
      let map: Dictionary = {};
      if (lang !== "en") {
        try {
          map = await wordsOf(lang);
        } catch {
          if (!active || id !== ticket) return;
          // What was chosen stays chosen. The next page tries again, and so does this one once the connection is back.
          missing = lang;
          setFailed(lang);
          notify(current);
          showPage();
          return;
        }
      }
      if (!active || id !== ticket) return;
      missing = undefined;
      setFailed(null);
      observer.disconnect();
      try {
        words = Object.assign(Object.create(null), map);
        setDictionary(lang, words);
        current = lang;
        if (chosen) syncAddress(lang);
        notify(lang);
        head();
        walk(document.body);
      } finally {
        showPage();
        listen();
      }
    }
    const onSelect = (e: Event) => {
      const l = code((e as CustomEvent).detail);
      if (!l) return;
      chosen = true;
      void set(l);
    };
    const onStorage = (e: StorageEvent) => {
      if (e.key !== key) return;
      chosen = true;
      void set(code(e.newValue) || "en");
    };
    const onLine = () => {
      if (missing) void set(missing);
    };
    const onRoute = () => {
      const query = code(new URLSearchParams(location.search).get("lang"));
      if (query && query !== current) {
        chosen = true;
        void set(query);
        return;
      }
      if (chosen) syncAddress(current);
      head();
    };
    window.addEventListener("loadout-route", onRoute);
    window.addEventListener("loadout-select", onSelect);
    window.addEventListener("storage", onStorage);
    window.addEventListener("online", onLine);
    try {
      if (chosen) localStorage.setItem(key, start.lang);
    } catch {}
    void set(start.lang);
    return () => {
      active = false;
      setDictionary("en", {});
      observer.disconnect();
      window.removeEventListener("loadout-route", onRoute);
      window.removeEventListener("loadout-select", onSelect);
      window.removeEventListener("storage", onStorage);
      window.removeEventListener("online", onLine);
    };
  }, []);
  const lang = failed || "en";
  return (
    <div
      translate="no"
      id="ld-failure"
      lang={lang}
      dir={lang === "ar" || lang === "ur" ? "rtl" : "ltr"}
      hidden={!failed}
      role="alert"
    >
      {failure[lang][0]}
      <button type="button" onClick={() => request(lang)}>
        {again[lang]}
      </button>
      <button type="button" onClick={() => setFailed(null)}>
        {failure[lang][1]}
      </button>
    </div>
  );
}
