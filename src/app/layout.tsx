import type { Metadata, Viewport } from "next";
import { Michroma, Titillium_Web } from "next/font/google";
import { DesignArrives } from "@/design/arrive";
import { Arrive } from "@/kit/Arrive";
import "./globals.css";
import { Shell } from "./chrome";
import { LanguageRuntime } from "./language";
import { product } from "./product";

const engraved = Michroma({ weight: "400", subsets: ["latin"], variable: "--michroma", display: "swap" });
const text = Titillium_Web({ weight: ["400", "600", "700"], subsets: ["latin"], variable: "--titillium", display: "swap" });

const title = `${product.name} — Trim, clean and normalize audio in your browser`;
export const metadata: Metadata = {
  metadataBase: new URL(product.url),
  title,
  description: product.description,
  alternates: { canonical: "/" },
  openGraph: { title: product.name, description: product.description, url: product.url, siteName: product.name, type: "website", images: [{ url: "/social/en.png", width: 1200, height: 630 }] },
  twitter: { card: "summary_large_image", images: ["/social/en.png"] },
  icons: { icon: [{ url: "/icon.svg", type: "image/svg+xml", sizes: "any" }], apple: "/icons/apple.png" },
};
export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#dde2e9" },
    { media: "(prefers-color-scheme: dark)", color: "#171c23" },
  ],
};

export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${engraved.variable} ${text.variable}`} suppressHydrationWarning>
      <head>
        <DesignArrives here="new" />
      </head>
      <body>
        <Arrive />
        <Shell>{children}</Shell>
        <LanguageRuntime />
      </body>
    </html>
  );
}
