// Runs after the build: writes out/sw.js with the list of files to keep on the
// device. See scripts/sw.js for what the worker does with them.
import { createHash } from "node:crypto";
import { readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import path from "node:path";

const out = "out";
const files = [];
const walk = (dir) => {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(full);
    else files.push(full);
  }
};
try {
  walk(out);
} catch {
  process.exit(0); // `next build` without a static export: nothing to do.
}
const address = (file) => `/${path.relative(out, file).split(path.sep).join("/")}`;
const all = new Map(files.map((file) => [address(file), file]));

// Browsers fetch the manifest without cookies, so its address says which of the two designs it belongs to.
// The markup and the data that React compares it with have to say the same.
for (const [name, file] of all) {
  if (!/\.(html|txt)$/.test(name)) continue;
  const text = readFileSync(file, "utf8");
  const next = text.replace(/(rel(?:=|\\?":)\\?"manifest\\?"[ ,]\\?"?href(?:=|\\?":)\\?"\/manifest\.webmanifest)(?!\?)/g, "$1?look=new");
  if (next !== text) writeFileSync(file, next);
}

// Each typeface comes with a stand-in: Arial, stretched to the width of that typeface, for the moment until it is there.
// Browsers also took it for letters the typeface does not have, so Russian or Vietnamese stood in Arial up to 40 % too
// large, and cut off at the top. It may only stand in for letters that the typeface itself brings.
const styles = new Map([...all].filter(([name]) => name.endsWith(".css")).map(([, file]) => [file, readFileSync(file, "utf8")]));
const face = /@font-face\s*\{([^{}]*)\}/g;
const said = (rules, key) => rules.match(new RegExp(`(?:^|;)\\s*${key}\\s*:\\s*([^;]+)`))?.[1].trim().replace(/^["']|["']$/g, "");
const letters = new Map();
for (const text of styles.values()) {
  for (const [, rules] of text.matchAll(face)) {
    const name = said(rules, "font-family");
    const range = said(rules, "unicode-range");
    if (range && !name.endsWith(" Fallback")) letters.set(name, new Set([...(letters.get(name) ?? []), ...range.split(/\s*,\s*/)]));
  }
}
for (const [file, text] of styles) {
  const next = text.replace(face, (whole, rules) => {
    const own = letters.get(said(rules, "font-family")?.replace(/ Fallback$/, ""));
    return own && said(rules, "font-family").endsWith(" Fallback") && !said(rules, "unicode-range") ? whole.replace(/;?\s*\}$/, `;unicode-range:${[...own].join(",")}}`) : whole;
  });
  if (next !== text) writeFileSync(file, next);
}

// The start page of the tool, from the shared list of apps.
const id = JSON.parse(readFileSync("package.json", "utf8")).name.replace("pdfkit-tools", "pdfkit");
const list = readFileSync("src/kit/apps.ts", "utf8");
const entry = list.match(new RegExp(`id: "${id}",.*? at: "([^"]+)"`))?.[1] ?? "/";

// Pages, and exactly the code, styles and fonts that their markup asks for.
const pages = [...all.keys()].filter((name) => name.endsWith(".html") && !/^\/(_|404)/.test(name) && !/^\/[^/]*_not-found/.test(name));
const pageAddress = (name) => name.replace(/index\.html$/, "").replace(/\.html$/, "") || "/";
const wanted = new Set();
for (const name of pages) {
  const html = readFileSync(all.get(name), "utf8");
  for (const [, found] of html.matchAll(/(?:src|href)="(\/_next\/static\/[^"?]+)[^"]*"/g)) if (all.has(found)) wanted.add(found);
}
const isMap = (name) => name.endsWith(".map");
const shell = [...pages.map(pageAddress), ...[...wanted].filter((name) => !isMap(name)), ...["/icon.svg", "/manifest.webmanifest"].filter((name) => all.has(name))];

// Fonts come in one file per alphabet. The ones a page needs are in the shell;
// the others are kept as soon as a text uses them.
const whole = [...all.keys()].filter((name) => name.startsWith("/_next/static/") && !wanted.has(name) && !isMap(name) && !/\.(woff2?|ttf|otf)$/.test(name) && !/_(ssg|build)Manifest|_clientMiddlewareManifest/.test(name));
// What the router asks for on the way from page to page. Without it a browser that has no connection loads the next page
// from the start, and all that only this visit knows is lost.
const steps = pages.map((name) => name.replace(/\.html$/, ".txt")).filter((name) => all.has(name));
// What the tool loads by itself while it runs, such as samples, word lists and workers.
const own = [...all.keys()].filter((name) => /^\/(samples?|data|workers?|wasm|fonts|kit)\//.test(name) && !name.startsWith("/kit/locales/"));

const release = createHash("sha256").update([...all.keys()].sort().join("\n")).update(readFileSync("out/index.html")).digest("hex").slice(0, 12);
const lines = (names) => names.map((name) => JSON.stringify(name)).join(", ");
const worker = readFileSync("scripts/sw.js", "utf8")
  .replace("@@RELEASE@@", release)
  .replace("@@ENTRY@@", entry)
  .replace("/*@@SHELL@@*/", () => lines(shell))
  .replace("/*@@WHOLE@@*/", () => lines([...whole, ...steps, ...own]));
writeFileSync(path.join(out, "sw.js"), worker);

const size = (names) => (names.reduce((sum, name) => sum + (all.has(name) ? statSync(all.get(name)).size : 0), 0) / 1e6).toFixed(1);
console.log(`offline: ${shell.length} files to open every page (${size([...wanted])} MB), ${whole.length + steps.length + own.length} more for the whole app (${size([...whole, ...steps, ...own])} MB)`);
