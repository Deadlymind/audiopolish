"use client";
import { Search, X } from "lucide-react";
import { useState } from "react";
import { useLocale } from "../use-locale";
import { type App, appOf, apps, besidesOf, type Group, groups } from "./apps";
import { useKitText } from "./i18n";
import { installApp, useOffline } from "./offline";
import { Sheet, showPanel } from "./panels";
import { currentApp } from "./save";
import { find } from "./search";
import { addressOf } from "./travel";

/** The dotted square that opens the list of apps. Goes in the app's header. */
export function LoadoutButton({ className = "" }: { className?: string }) {
  const k = useKitText();
  return (
    <button type="button" data-kit="" data-user-content="" className={`k-loadout ${className}`} onClick={() => showPanel("apps")} aria-haspopup="dialog" aria-label={k("All Loadout apps")} title={k("All Loadout apps")}>
      <svg viewBox="0 0 20 20" width="20" height="20" aria-hidden="true" fill="currentColor">
        {[3, 10, 17].flatMap((y) => [3, 10, 17].map((x) => <rect key={`${x}-${y}`} x={x - 2} y={y - 2} width="4" height="4" rx="1.1" />))}
      </svg>
    </button>
  );
}

function Shelf({ title, list, here }: { title: string; list: readonly App[]; here: string }) {
  const k = useKitText();
  return (
    <section aria-label={title}>
      <h2>{title}</h2>
      <ul>
        {list.map((app) => (
          <li key={app.id}>
            <a href={addressOf(app)} aria-current={app.id === here ? "page" : undefined}>
              <img src={`/kit/icons/${app.id}.svg`} alt="" width={36} height={36} />
              <span>
                <strong>{app.name}</strong>
                <small>{app.id === here ? k("You are here") : k(app.does)}</small>
              </span>
            </a>
          </li>
        ))}
      </ul>
    </section>
  );
}

function Contents() {
  const k = useKitText();
  const [query, setQuery] = useState("");
  const offline = useOffline();
  const found = find(apps, query, (app) => [app.name, k(app.does), app.does, k(groups[app.group])]);
  const here = currentApp();
  const sections = (Object.keys(groups) as Group[]).map((group) => ({ group, list: found.filter((app) => app.group === group) })).filter(({ list }) => list.length);
  const beside = query.trim() ? [] : besidesOf(here);
  // The page about Loadout itself is written in five languages.
  const language = useLocale();
  const about = `https://deadlymind.com/${["fr", "ar", "tr", "es"].includes(language) ? language : "en"}/loadout`;
  return (
    <div className="k-apps">
      <header>
        <div className="k-field">
          <Search size={18} aria-hidden="true" />
          <input
            type="search"
            enterKeyHint="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            onKeyDown={(event) => {
              // A search field keeps Escape to itself and only empties: here it closes the sheet.
              if (event.key !== "Escape") return;
              event.preventDefault();
              showPanel(null);
            }}
            placeholder={k("Find an app")}
            aria-label={k("Find an app")}
            autoComplete="off"
            spellCheck={false}
          />
        </div>
        <button type="button" className="k-icon-button" aria-label={k("Close")} onClick={() => showPanel(null)}>
          <X size={20} aria-hidden="true" />
        </button>
      </header>
      <div className="k-shelves">
        {beside.length ? (
          <div className="k-beside">
            <Shelf title={k("Goes well with {app}", { app: appOf(here)?.name ?? "" })} list={beside} here={here} />
          </div>
        ) : null}
        <div className={query.trim() ? "k-found" : "k-columns"}>
          {query.trim() ? found.length ? <Shelf title={k("Apps")} list={found} here={here} /> : null : sections.map(({ group, list }) => <Shelf key={group} title={k(groups[group])} list={list} here={here} />)}
        </div>
        {found.length ? null : <p className="k-nothing">{k("No app matches that. Try another word.")}</p>}
      </div>
      <footer>
        <span>{offline.state === "ready" ? k("Saved on this device. It works without a connection.") : k("Free, no account, and your files stay on this device.")}</span>
        {offline.canInstall ? (
          <button type="button" className="k-text-button" onClick={() => void installApp()}>
            {k("Install this app")}
          </button>
        ) : null}
        <a href={about}>{k("About Loadout")}</a>
      </footer>
    </div>
  );
}

export function Launcher() {
  const k = useKitText();
  return (
    <Sheet panel="apps" label={k("All Loadout apps")} className="k-sheet-apps">
      <Contents />
    </Sheet>
  );
}
