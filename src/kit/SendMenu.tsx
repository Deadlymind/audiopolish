"use client";
import { Send } from "lucide-react";
import { useId, useRef, useSyncExternalStore } from "react";
import { answers, takersOf } from "./apps";
import { useKitText } from "./i18n";
import { currentApp, deliver } from "./save";

const never = () => () => undefined;
// Browsers without popovers would show the menu open on the page, so they go without it.
const canOpen = () => "popover" in HTMLElement.prototype;
const later = () => null;

/**
 * A "Send to…" button with the apps that can take the next step with this file.
 * `like` says what will be sent; `make` makes it once an app has been chosen.
 * `iconSize` fits the icon to the app's own ones; 0 leaves it out. `iconOnly` leaves out the words where there is no room.
 * `idle` says why there is nothing to send now, in the app's own words; the button rests as long as it is given.
 */
export function SendMenu({ like, make, className = "", disabled = false, idle, iconSize = 16, iconOnly = false }: { like: { name: string; type: string }; make: () => File[] | Promise<File[]>; className?: string; disabled?: boolean; idle?: string; iconSize?: number; iconOnly?: boolean }) {
  const k = useKitText();
  const id = useId();
  const menu = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  // Which app this is only becomes known in the browser. Until then the button is there with an empty
  // menu, so the first markup and the first render agree.
  const works = useSyncExternalStore<boolean | null>(never, canOpen, later);
  const takers = works ? takersOf(like, currentApp()).filter(({ app }) => answers(app, location.hostname)) : [];
  if (works !== null && !takers.length) return null;

  // Below the button when there is room, above it when there is not, and never outside the window.
  const place = () => {
    const box = button.current?.getBoundingClientRect();
    const sheet = menu.current;
    if (!box || !sheet) return;
    const { offsetWidth: width, offsetHeight: height } = sheet;
    const below = box.bottom + 8 + height <= window.innerHeight;
    sheet.style.top = `${Math.max(8, below ? box.bottom + 8 : box.top - 8 - height)}px`;
    sheet.style.visibility = "";
    sheet.style.left = `${Math.min(Math.max(8, box.right - width), window.innerWidth - width - 8)}px`;
  };
  return (
    <>
      <button ref={button} type="button" data-kit="" data-user-content="" className={className} popoverTarget={id} disabled={disabled || idle !== undefined} title={idle ?? (iconOnly ? k("Send to…") : undefined)} aria-label={iconOnly ? k("Send to…") : undefined}>
        {iconSize ? <Send size={iconSize} aria-hidden="true" /> : null}
        {iconOnly ? null : k("Send to…")}
      </button>
      <div ref={menu} id={id} popover="auto" data-kit="" data-user-content="" className="k-menu" onBeforeToggle={(event) => {
          // Its size is only known once it is open: until it has its place, nobody sees it.
          if (event.newState === "open") event.currentTarget.style.visibility = "hidden";
        }} onToggle={(event) => (event.newState === "open" ? place() : undefined)}>
        <p>{k("Opens in a new tab with your file. Nothing is uploaded.")}</p>
        {takers.map(({ app, does }) => (
          <button
            key={app.id}
            type="button"
            onClick={() => {
              menu.current?.hidePopover();
              // The tab has to open during the click, so the file is made while it loads.
              void deliver(app, Promise.resolve().then(make));
            }}
          >
            <img src={`/kit/icons/${app.id}.svg`} alt="" width={28} height={28} loading="lazy" />
            <span>
              <strong>{k(does)}</strong>
              <small translate="no">{app.name}</small>
            </span>
          </button>
        ))}
      </div>
    </>
  );
}
