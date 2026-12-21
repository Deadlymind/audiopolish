"use client";
import { ThemeProvider, useTheme } from "next-themes";
import { useRef } from "react";
import {
  Moon,
  Sun,
  ArrowUpRight,
  LockKeyhole,
  CircleHelp,
  X,
} from "lucide-react";
import { product as p, Mark } from "./product";
function Frame({ children }: { children: React.ReactNode }) {
  const guide = useRef<HTMLDialogElement>(null),
    { resolvedTheme, setTheme } = useTheme();
  return (
    <>
      <a href="#workspace" className="skip-tool">
        Skip to workspace
      </a>
      <header className="site-top">
        <div className="site-width row">
          <div className="site-logo">
            <span>
              <Mark size={21} strokeWidth={2.1} />
            </span>
            {p.name}
          </div>
          <a
            className="site-home"
            href="https://deadlymind.com/en/loadout"
            target="_blank"
            rel="noreferrer"
          >
            Loadout <ArrowUpRight size={15} />
          </a>
          <button
            className="site-guide"
            type="button"
            onClick={() => guide.current?.showModal()}
            aria-label="How to use"
          >
            <CircleHelp size={17} />
            <span>How to use</span>
          </button>
          <button
            className="site-mode"
            type="button"
            aria-label="Toggle theme"
            onClick={() =>
              setTheme(resolvedTheme === "dark" ? "light" : "dark")
            }
          >
            <Sun size={18} />
            <Moon size={18} />
          </button>
        </div>
      </header>
      <main id="workspace" className="site-width" tabIndex={-1}>
        {children}
      </main>
      <footer className="site-width site-foot row">
        <span>
          <LockKeyhole size={14} /> Files stay on your device
        </span>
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
        >
          More free tools by Deadlymind <ArrowUpRight size={14} />
        </a>
      </footer>
      <dialog ref={guide} className="site-help" aria-labelledby="guide-title">
        <div className="row">
          <span className="eyebrow">Using {p.name}</span>
          <button
            type="button"
            className="btn"
            aria-label="Close guide"
            onClick={() => guide.current?.close()}
          >
            <X size={17} />
          </button>
        </div>
        <h2 id="guide-title">{p.headline}</h2>
        <p>{p.guide}</p>
        <hr />
        <h3>Privacy</h3>
        <p>
          Your files are processed in this tab. Export your work before you
          leave. Your theme preference is saved in this browser.
        </p>
      </dialog>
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
