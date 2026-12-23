import { DesignArrives } from "@/design/arrive";
import { LanguageRuntime } from "./language";
import type { Metadata } from "next";
import "@fontsource-variable/dm-sans/index.css";
import "@fontsource-variable/space-grotesk/index.css";
import "./globals.css";
import { product as p } from "./product";
import { Shell } from "./chrome";
export const metadata: Metadata = {
  metadataBase: new URL(p.url),
  title: p.name + " — " + p.headline.replace(/\.$/, ""),
  description: p.guide,
  alternates: { canonical: "/" },
  openGraph: {
    title: p.name,
    description: p.headline,
    url: p.url,
    type: "website",
  },
  twitter: { card: "summary_large_image" },
};
export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        <DesignArrives here="classic" />
      </head>
      <body>
        <Shell>{children}</Shell>
        <LanguageRuntime />
      </body>
    </html>
  );
}
