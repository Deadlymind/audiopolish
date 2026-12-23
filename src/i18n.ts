// The selected app dictionary is installed after hydration. Server rendering,
// tests, and workers that have not opted into a dictionary use English.
type Values = Record<string, string | number>;
export type Dictionary = Record<string, string>;
let words: Dictionary = Object.create(null);
let language = "en";
let rules: Intl.PluralRules | undefined;
/** Translations that are an English text of this app themselves, by their key: "Payment" is "Rate" in German, and "Rate" is "Zins". */
let twice = new Map<string, string[]>();
const given = new Set<string>();
/** Whether t() has given this text out as a translation: then the page must not translate it once more. "12 rows" counts like "rows". */
export function isTranslated(text: string): boolean {
  return given.has(text.replace(/^\d[\d.,]*%? | \d+(?:[.,]\d+)?%?$/g, ""));
}
function note(key: string): void {
  for (const text of twice.get(key) ?? []) given.add(text);
}
/** What the page shows for an English text of its own. Unlike t() it leaves no note: the next such text may be "Rate" itself. */
export function wordFor(key: string): string {
  const word = words[normalizeKey(key)];
  return word ? variant(word, "other") : key;
}
export function locale(): string {
  return language;
}
export function rtl(): boolean {
  return language === "ar" || language === "ur";
}
export function setDictionary(lang: string, dictionary: Dictionary) {
  language = lang;
  words = Object.assign(Object.create(null), dictionary);
  rules = undefined;
  twice = new Map();
  given.clear();
  for (const key of Object.keys(words)) {
    const again = words[key]
      .split(/\|\|(?:\w+=)?/)
      .map((part) => normalizeKey(part).replace(/^\{\w+\} | \{\w+\}$/g, ""))
      .filter((part) => part !== key && words[part] && normalizeKey(words[part]) !== part);
    if (again.length) twice.set(key, again);
  }
}
export function normalizeKey(s: string): string {
  return s.replace(/\s+/g, " ").trim();
}
function interpolate(text: string, vars?: Values): string {
  return vars
    ? text.replace(/\{([a-zA-Z_0-9]+)\}/g, (token, key: string) =>
        Object.hasOwn(vars, key) ? String(vars[key]) : token,
      )
    : text;
}
function variant(value: string, category: string): string {
  if (!value.includes("||")) return value;
  const [base, ...parts] = value.split(
    /\|\|(?=(?:zero|one|two|few|many|other)=)/,
  );
  return (
    parts
      .find((part) => part.startsWith(category + "="))
      ?.slice(category.length + 1) || base
  );
}
/** Use only application-owned keys. Interpolated values are opaque, never looked up. */
export function t(key: string, vars?: Values): string {
  const translated = words[normalizeKey(key)];
  if (translated) note(normalizeKey(key));
  return interpolate(translated ? variant(translated, "other") : key, vars);
}
export function plural(
  n: number,
  one: string,
  other: string,
  vars?: Values,
): string {
  rules ??= new Intl.PluralRules(language);
  const category = rules.select(n);
  const key = category === "one" ? one : other;
  const value = words[normalizeKey(key)];
  if (value) note(normalizeKey(key));
  return interpolate(
    value ? variant(value, category) : Math.abs(n) === 1 ? one : other,
    { ...vars, count: n },
  );
}
