// Keyboard shortcuts written as text: "mod+shift+z", "?", "space", "arrowleft".
// "mod" is Command on Apple devices and Ctrl elsewhere.

export type Stroke = { key: string; ctrlKey: boolean; metaKey: boolean; shiftKey: boolean; altKey: boolean };

export const isApple = (): boolean => typeof navigator !== "undefined" && /Mac|iP(hone|ad|od)/.test(navigator.platform || navigator.userAgent);
/** The pages are built without knowing the device. Its own signs may only show once the page has taken over. */
const appleNow = () => typeof document !== "undefined" && document.documentElement.dataset.loadout === "ready" && isApple();

const named: Record<string, string> = { space: " ", plus: "+", esc: "escape", del: "delete", left: "arrowleft", right: "arrowright", up: "arrowup", down: "arrowdown" };

export function matches(combination: string, stroke: Stroke): boolean {
  const parts = combination.toLowerCase().split("+");
  const last = parts.pop() ?? "";
  const key = named[last] ?? last;
  if (stroke.key.toLowerCase() !== key) return false;
  if ((stroke.ctrlKey || stroke.metaKey) !== parts.includes("mod")) return false;
  if (stroke.altKey !== parts.includes("alt")) return false;
  // "?" and "+" already need Shift on many keyboards, so Shift only counts for letters and named keys.
  const symbol = key.length === 1 && !/[a-z0-9 ]/.test(key);
  return symbol || stroke.shiftKey === parts.includes("shift");
}

const signs: Record<string, [apple: string, other: string]> = {
  mod: ["⌘", "Ctrl"],
  shift: ["⇧", "Shift"],
  alt: ["⌥", "Alt"],
  enter: ["↩", "Enter"],
  escape: ["esc", "Esc"],
  esc: ["esc", "Esc"],
  delete: ["⌫", "Delete"],
  backspace: ["⌫", "Backspace"],
  tab: ["⇥", "Tab"],
  space: ["Space", "Space"],
  left: ["←", "←"],
  right: ["→", "→"],
  up: ["↑", "↑"],
  down: ["↓", "↓"],
  arrowleft: ["←", "←"],
  arrowright: ["→", "→"],
  arrowup: ["↑", "↑"],
  arrowdown: ["↓", "↓"],
  pageup: ["Page Up", "Page Up"],
  pagedown: ["Page Down", "Page Down"],
  home: ["Home", "Home"],
  end: ["End", "End"],
  plus: ["+", "+"],
};

/** The keys to print on screen, one entry per key. In a component use `<Keys>`, or `useApple()` for the second value. */
export function printed(combination: string, apple = appleNow()): string[] {
  return combination.split("+").map((part) => signs[part.toLowerCase()]?.[apple ? 0 : 1] ?? (/^(.|f\d+)$/i.test(part) ? part.toUpperCase() : part));
}

/** True while someone is writing, when single letters are text and not shortcuts. */
export function isWriting(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  if (target.isContentEditable || target.closest(".cm-editor")) return true;
  if (target instanceof HTMLTextAreaElement || target instanceof HTMLSelectElement) return true;
  return target instanceof HTMLInputElement && !/^(button|checkbox|color|file|image|radio|range|reset|submit)$/.test(target.type);
}
