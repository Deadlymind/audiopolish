"use client";
import { LockKeyhole, Menu, Moon, Sun, X } from "lucide-react";
import { usePathname } from "next/navigation";
import { ThemeProvider, useTheme } from "next-themes";
import { useRef } from "react";
import { DesignSwitch } from "@/design/DesignSwitch";
import { Kit, LoadoutButton } from "@/kit";
import { LanguageMenu } from "./language";
import { product } from "./product";

const pages = [
  { href: "/editor/", title: "Editor" },
  { href: "/batch/", title: "Many files" },
  { href: "/guide/", title: "How it works" },
  { href: "/faq/", title: "FAQ" },
  { href: "/privacy/", title: "Privacy" },
] as const;

function ThemeButton() {
  const { resolvedTheme, setTheme } = useTheme();
  return (
    <button type="button" className="plain square" aria-label="Toggle theme" title="Toggle theme" onClick={() => setTheme(resolvedTheme === "dark" ? "light" : "dark")}>
      <Sun className="sun" size={20} aria-hidden="true" />
      <Moon className="moon" size={20} aria-hidden="true" />
    </button>
  );
}

function Frame({ children }: { children: React.ReactNode }) {
  const drawer = useRef<HTMLDialogElement>(null);
  const route = usePathname().replace(/\/?$/, "/");
  const links = pages.map(({ href, title }) => (
    <a key={href} href={href} aria-current={route === href ? "page" : undefined}>
      {title}
    </a>
  ));
  return (
    <>
      <a href="#main" className="skip">
        Skip to content
      </a>
      <header className="top">
        <div>
          <a href="/" className="brand" translate="no">
            {/* Not /icon.svg: the classic design has its own icon at that address, and the browser may still hold it. */}
            <img src={`/kit/icons/${product.id}.svg`} alt="" width={34} height={34} />
            {product.name}
          </a>
          <nav className="pages" aria-label="Pages">
            {links}
          </nav>
          <div className="tools">
            <DesignSwitch here="new" />
            <LanguageMenu />
            <ThemeButton />
            <button type="button" className="plain square burger" aria-label="Menu" aria-haspopup="dialog" onClick={() => drawer.current?.showModal()}>
              <Menu size={22} aria-hidden="true" />
            </button>
            <LoadoutButton className="plain square" />
          </div>
        </div>
      </header>
      <main id="main" tabIndex={-1} data-page={route === "/" ? "home" : route.split("/")[1]} className={route === "/" ? "home" : undefined}>
        {children}
      </main>
      <footer className="foot">
        <span>
          <LockKeyhole size={18} aria-hidden="true" />
          Files stay on your device
        </span>
        <a href="/privacy/">Privacy</a>
        <a href="/faq/">FAQ</a>
        <a href={`https://github.com/Deadlymind/${product.id}`}>View source</a>
        <a href="https://deadlymind.com/en/loadout" translate="no">
          Loadout
        </a>
      </footer>
      <dialog ref={drawer} className="drawer" aria-label="Menu" onClick={(event) => event.target === event.currentTarget && drawer.current?.close()}>
        <div className="drawer-top">
          <strong translate="no">{product.name}</strong>
          <button type="button" className="plain square" aria-label="Close" onClick={() => drawer.current?.close()}>
            <X size={22} aria-hidden="true" />
          </button>
        </div>
        <nav aria-label="Pages">
          <a href="/" aria-current={route === "/" ? "page" : undefined}>
            Home
          </a>
          {links}
        </nav>
        <DesignSwitch here="new" row />
      </dialog>
    </>
  );
}

export function Shell({ children }: { children: React.ReactNode }) {
  return (
    <ThemeProvider attribute="class" defaultTheme="system" disableTransitionOnChange>
      <Frame>{children}</Frame>
      <Kit app={product.id} pages={[{ href: "/", title: "Home" }, ...pages]} />
    </ThemeProvider>
  );
}
