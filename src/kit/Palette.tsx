"use client";
import { Search } from "lucide-react";
import { useRouter } from "next/navigation";
import { useTheme } from "next-themes";
import { type KeyboardEvent, useEffect, useId, useRef, useState, useSyncExternalStore } from "react";
import { languages } from "../app/language";
import { t } from "../i18n";
import { apps } from "./apps";
import { keysOf, type Listed, runCommand, useCommandList, useKeyList } from "./commands";
import { useKitText } from "./i18n";
import { isApple, printed } from "./keys";
import { Sheet, showPanel } from "./panels";
import { currentApp } from "./save";
import { find } from "./search";
import { addressOf } from "./travel";

export type Page = { href: string; title: string };

const never = () => () => undefined;
/** True on a Mac, an iPhone or an iPad, from the moment the page has taken over from its built version. */
export const useApple = (): boolean => useSyncExternalStore(never, isApple, () => false);

export function Keys({ combination }: { combination: string }) {
  const apple = useApple();
  return (
    <span className="k-keys" translate="no">
      {printed(combination, apple).map((key, index) => (
        // biome-ignore lint/suspicious/noArrayIndexKey: the keys of one combination never move
        <kbd key={index}>{key}</kbd>
      ))}
    </span>
  );
}

/** The keys that open the palette in this app. */
export const usePaletteKey = (): string => keysOf(useKeyList().find((command) => command.id === "kit-palette") ?? { keys: "mod+k" })[0];
const spoken = (combination: string, mod: string) =>
  combination
    .split("+")
    .map((part) => (part === "mod" ? mod : part[0].toUpperCase() + part.slice(1)))
    .join("+");

/** A button that opens the command palette and shows its keys. Goes in the app's header or toolbar. */
export function PaletteButton({ className = "", label }: { className?: string; label?: string }) {
  const k = useKitText();
  const keys = usePaletteKey();
  return (
    <button type="button" data-kit="" data-user-content="" className={`k-palette-button ${className}`} onClick={() => showPanel("palette")} aria-haspopup="dialog" aria-keyshortcuts={`${spoken(keys, "Control")} ${spoken(keys, "Meta")}`}>
      <Search size={16} aria-hidden="true" />
      <span>{label ?? k("Search or run a command")}</span>
      <Keys combination={keys} />
    </button>
  );
}

type Row = { id: string; title: string; group: string; keys?: string; also?: string; icon?: string; run: () => void };

function Contents({ pages }: { pages: readonly Page[] }) {
  const k = useKitText();
  const id = useId();
  const commands = useCommandList();
  const { resolvedTheme, setTheme } = useTheme();
  const [query, setQuery] = useState("");
  const [at, setAt] = useState(0);
  const list = useRef<HTMLDivElement>(null);
  const router = useRouter();
  const go = (href: string) => () => {
    location.href = href;
  };
  const rows: Row[] = [
    ...commands.flatMap(({ onlyKeys, run, ...command }: Listed) => (onlyKeys || !run ? [] : [{ id: command.id, title: t(command.title), group: command.group ? t(command.group) : k("Do"), keys: keysOf(command)[0], also: `${command.also ?? ""} ${command.title}`, run: () => runCommand(command.id) }])),
    ...pages.map((page) => ({ id: `page-${page.href}`, title: t(page.title), group: k("Go to"), also: page.title, run: () => router.push(page.href) })),
    { id: "k-theme", title: resolvedTheme === "dark" ? k("Switch to light colours") : k("Switch to dark colours"), group: k("Settings"), also: "theme dark light mode", run: () => setTheme(resolvedTheme === "dark" ? "light" : "dark") },
    { id: "k-keys", title: k("Keyboard shortcuts"), group: k("Settings"), keys: "?", also: "keys help", run: () => showPanel("keys") },
    { id: "k-apps", title: k("All Loadout apps"), group: k("Settings"), run: () => showPanel("apps") },
    // Long lists wait until someone looks for them.
    ...(query.trim()
      ? [
          ...Object.entries(languages).map(([code, name]) => ({ id: `lang-${code}`, title: name, group: k("Language"), also: `${code} language`, run: () => window.dispatchEvent(new CustomEvent("loadout-select", { detail: code })) })),
          ...apps.filter((app) => app.id !== currentApp()).map((app) => ({ id: `app-${app.id}`, title: app.name, group: k("Other apps"), also: `${k(app.does)} ${app.does}`, icon: app.id, run: go(addressOf(app)) })),
        ]
      : []),
  ];
  const found = find(rows, query, (row) => [row.title, row.also, row.group]).slice(0, 60);
  const chosen = Math.min(at, found.length - 1);

  useEffect(() => {
    list.current?.querySelector("[aria-selected=true]")?.scrollIntoView({ block: "nearest" });
  }, [chosen, query]);

  const choose = (row: Row | undefined) => {
    if (!row) return;
    showPanel(null);
    // After the sheet is gone, so the command finds the page and its focus as they were.
    setTimeout(row.run, 0);
  };
  const press = (event: KeyboardEvent) => {
    const move = { ArrowDown: 1, ArrowUp: -1, PageDown: 8, PageUp: -8 }[event.key];
    if (move) {
      event.preventDefault();
      setAt(Math.abs(move) === 1 ? (chosen + move + found.length) % Math.max(1, found.length) : Math.max(0, Math.min(found.length - 1, chosen + move)));
    } else if (event.key === "Enter" && !event.nativeEvent.isComposing) {
      event.preventDefault();
      choose(found[chosen]);
    }
  };
  return (
    <div className="k-palette">
      <div className="k-field">
        <Search size={18} aria-hidden="true" />
        <input
          type="text"
          role="combobox"
          aria-expanded="true"
          aria-controls={`${id}-list`}
          aria-activedescendant={found[chosen] ? `${id}-${chosen}` : undefined}
          aria-label={k("Search or run a command")}
          placeholder={k("What do you want to do?")}
          value={query}
          onChange={(event) => {
            setQuery(event.target.value);
            setAt(0);
          }}
          onKeyDown={press}
          autoComplete="off"
          spellCheck={false}
        />
        <Keys combination="esc" />
      </div>
      <div className="k-rows" id={`${id}-list`} role="listbox" aria-label={k("Commands")} ref={list}>
        {found.map((row, index) => (
          <div key={row.id}>
            {!query && row.group !== found[index - 1]?.group ? (
              <p className="k-row-group" role="presentation">
                {row.group}
              </p>
            ) : null}
            {/* biome-ignore lint/a11y/useKeyWithClickEvents: the field above has the keyboard */}
            {/* biome-ignore lint/a11y/useFocusableInteractive: the field above keeps the focus */}
            <div role="option" id={`${id}-${index}`} aria-selected={index === chosen} className="k-row" onClick={() => choose(row)} onPointerMove={() => (index === chosen ? undefined : setAt(index))}>
              {row.icon ? <img src={`/kit/icons/${row.icon}.svg`} alt="" width={20} height={20} /> : null}
              <span translate="no">{row.title}</span>
              {query ? <small>{row.group}</small> : null}
              {row.keys ? <Keys combination={row.keys} /> : null}
            </div>
          </div>
        ))}
        {found.length ? null : <p className="k-nothing">{k("Nothing matches that. Try another word.")}</p>}
      </div>
    </div>
  );
}

export function Palette({ pages }: { pages: readonly Page[] }) {
  const k = useKitText();
  return (
    <Sheet panel="palette" label={k("Commands")} className="k-sheet-palette">
      <Contents pages={pages} />
    </Sheet>
  );
}
