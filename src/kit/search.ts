// Finding things by name: every word has to match, and a match at the start of a word counts most.
const plain = (text: string) =>
  text
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase();

function score(text: string, word: string): number {
  const at = text.indexOf(word);
  if (at < 0) return 0;
  if (at === 0) return 4;
  return /[\s\-/(]/.test(text[at - 1]) ? 3 : 1;
}

/** The entries that match, best first. An empty query keeps the order as it is. */
export function find<T>(entries: readonly T[], query: string, texts: (entry: T) => readonly (string | undefined)[]): T[] {
  const words = plain(query).split(/\s+/).filter(Boolean);
  if (!words.length) return [...entries];
  return entries
    .map((entry, order) => {
      const [title = "", ...rest] = texts(entry).map((text) => plain(text ?? ""));
      let total = 0;
      for (const word of words) {
        const best = Math.max(score(title, word) * 3, ...rest.map((text) => score(text, word)), 0);
        if (!best) return { entry, order, total: 0 };
        total += best;
      }
      return { entry, order, total };
    })
    .filter((found) => found.total > 0)
    .sort((a, b) => b.total - a.total || a.order - b.order)
    .map((found) => found.entry);
}
