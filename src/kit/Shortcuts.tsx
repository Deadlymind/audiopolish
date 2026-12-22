"use client";
import { X } from "lucide-react";
import { t } from "../i18n";
import { type Command, keysOf, useCommandList } from "./commands";
import { useKitText } from "./i18n";
import { Keys } from "./Palette";
import { Sheet, showPanel } from "./panels";

function Contents() {
  const k = useKitText();
  const own: Command[] = [
    { id: "k-palette", title: k("Search or run a command"), group: k("Everywhere"), keys: "mod+k", run: () => undefined },
    { id: "k-shortcuts", title: k("Show this list"), group: k("Everywhere"), keys: "?", run: () => undefined },
  ];
  // Commands without a title are the kit's own two, listed under "Everywhere".
  const list = useCommandList().filter((command) => command.title && keysOf(command).length);
  const sections = new Map<string, Command[]>();
  for (const command of list) {
    const group = command.group ? t(command.group) : k("In this app");
    sections.set(group, [...(sections.get(group) ?? []), { ...command, title: t(command.title) }]);
  }
  sections.set(k("Everywhere"), own);
  return (
    <div className="k-shortcuts">
      <header>
        <h2>{k("Keyboard shortcuts")}</h2>
        <button type="button" className="k-icon-button" aria-label={k("Close")} onClick={() => showPanel(null)}>
          <X size={20} aria-hidden="true" />
        </button>
      </header>
      {/* biome-ignore lint/a11y/noNoninteractiveTabindex: a list that scrolls must be reachable with the keyboard */}
      <div className="k-shortcut-groups" tabIndex={0}>
        {[...sections].map(([group, commands]) => (
          <section key={group}>
            <h3>{group}</h3>
            <dl>
              {commands.map((command) => (
                <div key={command.id}>
                  <dt translate="no">{command.title}</dt>
                  <dd>
                    {keysOf(command).map((keys) => (
                      <Keys key={keys} combination={keys} />
                    ))}
                  </dd>
                </div>
              ))}
            </dl>
          </section>
        ))}
      </div>
    </div>
  );
}

export function Shortcuts() {
  const k = useKitText();
  return (
    <Sheet panel="keys" label={k("Keyboard shortcuts")} className="k-sheet-keys">
      <Contents />
    </Sheet>
  );
}
