"use client";
import { Send } from "lucide-react";
import { useId, useRef, useSyncExternalStore } from "react";
import { takersOf } from "./apps";
import { useKitText } from "./i18n";
import { currentApp, deliver } from "./save";

const never = () => () => undefined;

/**
 * A "Send to…" button with the apps that can take the next step with this file.
 * `like` says what will be sent; `make` makes it once an app has been chosen.
 */
export function SendMenu({ like, make, className = "", disabled = false }: { like: { name: string; type: string }; make: () => File[] | Promise<File[]>; className?: string; disabled?: boolean }) {
  const k = useKitText();
  const id = useId();
  const menu = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  // Which app this is only becomes known in the browser. Until then the button is there with an empty
  // menu, so the first markup and the first render agree.
  const known = useSyncExternalStore(
    never,
    () => true,
    () => false,
  );
  const takers = known ? takersOf(like, currentApp()) : [];
  if (known && !takers.length) return null;

  // Below the button when there is room, above it when there is not, and never outside the window.
  const place = () => {
    const box = button.current?.getBoundingClientRect();
    const sheet = menu.current;
    if (!box || !sheet) return;
    const { offsetWidth: width, offsetHeight: height } = sheet;
    const below = box.bottom + 8 + height <= window.innerHeight;
    sheet.style.top = `${Math.max(8, below ? box.bottom + 8 : box.top - 8 - height)}px`;
    sheet.style.left = `${Math.min(Math.max(8, box.right - width), window.innerWidth - width - 8)}px`;
  };
  return (
    <>
      <button ref={button} type="button" data-kit="" data-user-content="" className={className} popoverTarget={id} disabled={disabled}>
        <Send size={16} aria-hidden="true" />
        {k("Send to…")}
      </button>
      <div ref={menu} id={id} popover="auto" data-kit="" data-user-content="" className="k-menu" onToggle={(event) => (event.newState === "open" ? place() : undefined)}>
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
