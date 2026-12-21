"use client";
import { ThemeProvider, useTheme } from "next-themes";
import { useRef } from "react";
import { usePathname } from "next/navigation";
import {
  Moon,
  Sun,
  ArrowUpRight,
  LockKeyhole,
  CircleHelp,
  X,
  Menu,
} from "lucide-react";
import { product as p, Mark } from "./product";
import { guide as g } from "./guide-data";
import { LanguageMenu } from "./language";
import "./site.css";

const navigation = [
  ["/", "Home"],
  ["/editor/", "Editor"],
  ["/guide/", "How it works"],
  ["/faq/", "FAQ"],
  ["/privacy/", "Privacy"],
] as const;
function Frame({ children }: { children: React.ReactNode }) {
  const help = useRef<HTMLDialogElement>(null),
    drawer = useRef<HTMLDialogElement>(null);
  const { resolvedTheme, setTheme } = useTheme();
  const route = usePathname().replace(/\/?$/, "/");
  const editing = route === "/editor/";
  const links = navigation.map(([href, title]) => (
    <a
      key={href}
      aria-current={route === href ? "page" : undefined}
      href={href}
      target={editing && href !== route ? "_blank" : undefined}
      rel="noreferrer"
      onClick={(e) => {
        if (href === route) e.preventDefault();
        drawer.current?.close();
      }}
    >
      {title}
    </a>
  ));
  return (
    <>
      <a href="#workspace" className="skip-tool">
        Skip to workspace
      </a>
      <header className="site-top">
        <div className="site-width row">
          <a
            href="/"
            translate="no"
            className="site-logo"
            target={editing ? "_blank" : undefined}
            rel="noreferrer"
          >
            <span>
              <Mark size={21} strokeWidth={2.1} />
            </span>
            {p.name}
          </a>
          <nav className="site-nav">{links.slice(1)}</nav>
          <div className="site-actions">
            {editing && (
              <button
                type="button"
                className="site-guide"
                aria-label="How to use"
                onClick={() => help.current?.showModal()}
              >
                <CircleHelp size={18} />
                <span>How to use</span>
              </button>
            )}
            <LanguageMenu />
            <button
              type="button"
              aria-label="Toggle theme"
              className="site-mode"
              onClick={() =>
                setTheme(resolvedTheme === "dark" ? "light" : "dark")
              }
            >
              <Sun size={18} />
              <Moon size={18} />
            </button>
            <button
              type="button"
              className="site-menu"
              aria-label="Menu"
              aria-haspopup="dialog"
              onClick={() => drawer.current?.showModal()}
            >
              <Menu size={20} />
            </button>
          </div>
        </div>
      </header>
      <main id="workspace" className="site-width" tabIndex={-1}>
        {children}
      </main>
      <footer className="site-width site-foot row">
        <span>
          <LockKeyhole size={14} />
          Files stay on your device
        </span>
        <a
          href="/privacy/"
          target={editing ? "_blank" : undefined}
          rel="noreferrer"
        >
          Privacy
        </a>
        <a
          href={"https://github.com/Deadlymind/" + p.id}
          target="_blank"
          rel="noreferrer"
        >
          View source <ArrowUpRight size={14} />
        </a>
        <a
          href="https://deadlymind.com/en/loadout"
          target="_blank"
          rel="noreferrer"
          translate="no"
        >
          Loadout <ArrowUpRight size={14} />
        </a>
      </footer>
      <dialog ref={drawer} className="site-help" aria-label="Menu">
        <div className="row">
          <strong translate="no">{p.name}</strong>
          <button
            type="button"
            className="btn"
            aria-label="Close"
            onClick={() => drawer.current?.close()}
          >
            <X size={18} />
          </button>
        </div>
        <nav className="site-list">{links}</nav>
      </dialog>
      {editing && (
        <dialog ref={help} className="site-help" aria-labelledby="guide-title">
          <div className="row">
            <span className="eyebrow">{g.kind}</span>
            <button
              type="button"
              className="btn"
              aria-label="Close guide"
              onClick={() => help.current?.close()}
            >
              <X size={17} />
            </button>
          </div>
          <h2 id="guide-title">{p.headline}</h2>
          <ol className="site-quick">
            {g.steps.map((s) => (
              <li key={s}>{s}</li>
            ))}
          </ol>
          <hr />
          <a className="btn" href="/guide/" target="_blank" rel="noreferrer">
            How it works <ArrowUpRight size={15} />
          </a>
        </dialog>
      )}
    </>
  );
}
export function Shell({ children }: { children: React.ReactNode }) {
  return (
    <ThemeProvider
      attribute="class"
      defaultTheme="system"
      disableTransitionOnChange
    >
      <Frame>{children}</Frame>
    </ThemeProvider>
  );
}
