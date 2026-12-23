/**
 * Give each exported route a localized social card before JavaScript runs.
 * Run from the app root after Next's static build. The original React payload,
 * prefetch files and body are deliberately identical in every version.
 */
import fs from "node:fs";
import path from "node:path";

const locales = {
  en: "en_US", fr: "fr_FR", ar: "ar_SA", tr: "tr_TR", es: "es_ES",
  de: "de_DE", it: "it_IT", pt: "pt_BR", nl: "nl_NL", pl: "pl_PL",
  ru: "ru_RU", uk: "uk_UA", hi: "hi_IN", bn: "bn_BD", id: "id_ID",
  vi: "vi_VN", ja: "ja_JP", ko: "ko_KR", zh: "zh_CN", ur: "ur_PK",
};
const languages = Object.keys(locales);
const report = ".social-missing.json";
const missing = [];
const read = file => fs.readFileSync(file, "utf8").replace(/^\uFEFF/, "");
const json = file => JSON.parse(read(file));
const normalize = text => text.replace(/\s+/g, " ").trim();
const escape = text => String(text).replaceAll("&", "&amp;").replaceAll("<", "&lt;")
  .replaceAll(">", "&gt;").replaceAll('"', "&quot;").replaceAll("'", "&#x27;");
const entities = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: "\u00a0" };
const decode = text => text.replace(/&(amp|lt|gt|quot|apos|nbsp|#x[\da-f]+|#\d+);/gi, (_, key) =>
  key[0] === "#" ? String.fromCodePoint(Number(key.slice(1).replace(/^x/i, "0x"))) : entities[key.toLowerCase()]);

function* pages(dir = "out", route = "") {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (/^[._]/.test(entry.name)) continue;
    const file = route + entry.name;
    if (entry.isDirectory()) yield* pages(path.join(dir, entry.name), file + "/");
    else if (entry.isFile() && file.endsWith(".html")) yield file;
  }
}

// Only inspect static Next head tags. Skip script and style bodies, comments,
// and escaped markup inside attributes. Never edit a flight record or JSON-LD.
const tokens = /<!--[\s\S]*?-->|<(script|style|noscript|template)\b[^>]*>[\s\S]*?<\/\1\s*>|<title\b[^>]*>[\s\S]*?<\/title\s*>|<(?:link|meta)\b(?:[^>"']|"[^"]*"|'[^']*')*>/gi;
function attributes(tag) {
  const attrs = {};
  for (const m of tag.matchAll(/\s+([\w:-]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g)) {
    attrs[m[1].toLowerCase()] = decode(m[2] ?? m[3]);
  }
  return attrs;
}
function markup([tag, attrs, text]) {
  if (tag === "title") return "<title>" + escape(text) + "</title>";
  const pairs = Object.entries(attrs).map(([k, v]) => ' ' + k + '="' + escape(v) + '"').join("");
  return "<" + tag + pairs + "/>";
}

// Executed synchronously at the end of the head. Restore Next's exact source
// values and tag positions before hydration. Only element, attribute and text
// operations are used. The runtime receives the card copy for language changes.
function restoreHead() {
  const self = document.currentScript;
  const bytes = Uint8Array.from(atob(self.dataset.ldRestore), c => c.charCodeAt(0));
  const { original, lang, dir, social } = JSON.parse(new TextDecoder().decode(bytes));
  window.__loadoutSocial = social;
  const html = document.documentElement;
  if (lang == null) html.removeAttribute("lang");
  else html.lang = lang;
  if (dir == null) html.removeAttribute("dir");
  else html.dir = dir;
  let preview = false, index = 0;
  for (const node of [...document.head.childNodes]) {
    if (node.nodeType === 8 && node.data === "ld-preview") preview = true;
    if (preview) {
      if (node.nodeType === 8 && node.data === "/ld-preview") preview = false;
      node.remove();
    } else if (node.nodeType === 8 && node.data === "ld-meta") {
      const [tag, attrs, text] = original[index++];
      const el = document.createElement(tag);
      for (const [key, value] of Object.entries(attrs)) el.setAttribute(key, value);
      if (tag === "title") el.textContent = text;
      node.replaceWith(el);
    }
  }
  self.remove();
}

// Support rerunning the postbuild step on the same export.
function originalHead(head) {
  const prior = head.match(/<script data-ld-restore="([a-zA-Z0-9+/=]+)">[\s\S]*?<\/script>/);
  if (!prior) return head;
  const { original } = JSON.parse(Buffer.from(prior[1], "base64").toString("utf8"));
  let index = 0;
  return head.replace(prior[0], "").replace(/<!--ld-preview-->[\s\S]*?<!--\/ld-preview-->/, "")
    .replaceAll("<!--ld-meta-->", () => markup(original[index++]));
}

function inspect(html, file) {
  const headStart = /<head\b[^>]*>/i.exec(html);
  const end = html.indexOf("</head>");
  if (!headStart || end < headStart.index) throw Error("No exported head for " + file);
  const start = headStart.index + headStart[0].length;
  const before = html.slice(0, start), after = html.slice(end);
  const root = attributes(before.match(/<html\b[^>]*>/i)[0]);
  const original = [], fields = {};
  const head = originalHead(html.slice(start, end)).replace(tokens, tag => {
    const kind = /^<(title|link|meta)\b/i.exec(tag)?.[1].toLowerCase();
    if (!kind) return tag;
    const attrs = attributes(tag);
    let text;
    if (kind === "title") {
      text = decode(tag.slice(tag.indexOf(">") + 1, tag.lastIndexOf("<")));
      fields.title = text;
    } else if (kind === "meta") {
      const key = (attrs.name || attrs.property || "").toLowerCase();
      fields[key] = attrs.content;
      if (key !== "description" && !/^(og|twitter):/.test(key)) return tag;
    } else if (attrs.rel !== "canonical") return tag;
    original.push([kind, attrs, text]);
    return "<!--ld-meta-->";
  });
  if (!fields.title || !fields.description) throw Error("Missing title or description in " + file);
  return { before, head, after, root, original, fields };
}

function translated(key, words, name, unresolved) {
  const lookup = part => {
    if (part === name) return part;
    const text = words[part] || words[part + "."];
    if (!text) return "";
    const [base, ...variants] = text.split(/\|\|(?=(?:zero|one|two|few|many|other)=)/);
    return variants.find(x => x.startsWith("other="))?.slice(6) || base;
  };
  const source = normalize(key);
  if (lookup(source)) return lookup(source);
  function label(value) {
    if (lookup(value)) return lookup(value);
    const pieces = value.split(/\s+—\s+/).map(part => {
      const text = lookup(part);
      if (!text) unresolved(part);
      return text;
    });
    return pieces.every(Boolean) ? pieces.join(" — ") : "";
  }
  const parts = source.split(/(\s+[·|]\s+)/).map((part, i) => i % 2 ? part : label(part));
  return parts.every(Boolean) ? parts.join("") : "";
}

function preview(file, fields, lang, dictionary, social, site) {
  const { name, copy } = social;
  const url = new URL("/" + file.replace(/(^|\/)index\.html$/, "$1").replace(/\.html$/, ""), site);
  if (lang !== "en") url.searchParams.set("lang", lang);
  // Sites that show a card for a link fetch the picture without cookies. The classic design has one of the same name.
  const image = new URL("/social/" + lang + ".png?look=new", site).href;
  const alt = name + " — " + copy[lang];
  const local = (field, key, fallback) => lang === "en" ? key :
    translated(key, dictionary, name, part => missing.push({ page: file, lang, field, key: part })) || fallback;
  const title = local("title", fields.title, alt);
  const description = local("description", fields.description, copy[lang]);
  const og = {
    type: fields["og:type"] || "website", site_name: name, locale: locales[lang],
    title, description, url: url.href, image, "image:type": "image/png",
    "image:width": "1200", "image:height": "630", "image:alt": alt,
  };
  const twitter = { card: "summary_large_image", title, description, image, "image:alt": alt };
  return "<!--ld-preview-->" + [
    ["title", {}, title],
    ["meta", { name: "description", content: description }],
    ["link", { rel: "canonical", href: url.href }],
    ...Object.entries(og).map(([key, content]) => ["meta", { property: "og:" + key, content }]),
    ...Object.entries(twitter).map(([key, content]) => ["meta", { name: "twitter:" + key, content }]),
  ].map(markup).join("") + "<!--/ld-preview-->";
}

function run() {
  if (!fs.existsSync("out/index.html")) {
    if (process.env.STATIC_EXPORT === "1") throw Error("Missing static export");
    return;
  }
  const copy = json("public/social/copy.json");
  // Signs without a width only steer the lines of the share picture.
  for (const [lang, text] of Object.entries(copy)) copy[lang] = String(text).replace(/[\u200b\u2060]/g, "");
  const dictionaries = {};
  for (const lang of languages) {
    if (typeof copy[lang] !== "string" || !copy[lang].trim()) throw Error("Missing social copy for " + lang);
    if (lang !== "en") dictionaries[lang] = Object.assign(Object.create(null), json("public/locales/" + lang + ".json"));
  }
  const home = inspect(read("out/index.html"), "index.html").fields;
  const name = home["og:site_name"] || home["application-name"] || home.title.split(" — ")[0];
  const social = { name, copy };
  const app = json("package.json").name;
  const host = app === "pdfkit-tools" ? "pdfkit" : app;
  const site = new URL(process.env.NEXT_PUBLIC_SITE_URL || "https://" + host + ".deadlymind.com");
  const files = [...pages()];
  for (const file of files) {
    const source = inspect(read(path.join("out", file)), file);
    const { before, head, after, root, original, fields } = source;
    const data = Buffer.from(JSON.stringify({ original, lang: root.lang, dir: root.dir, social })).toString("base64");
    const restore = '<script data-ld-restore="' + data + '">(' + restoreHead.toString() + ")()</script>";
    const offset = head.match(/^\s*<meta\s+charset=[^>]*>(?:\s*<meta\s+name="viewport"[^>]*>)?/i)?.[0].length || 0;
    for (const lang of languages) {
      const rtl = lang === "ar" || lang === "ur";
      const prefix = lang === "en" ? before : before.replace(/<html\b[^>]*>/i,
        tag => tag.replace(/\s+(?:lang|dir)="[^"]*"/gi, "").replace(/^<html/i,
          '<html lang="' + lang + '" dir="' + (rtl ? "rtl" : "ltr") + '"'));
      const tags = preview(file, fields, lang, dictionaries[lang], social, site);
      const dest = lang === "en" ? path.join("out", file) : path.join("out", "_localized", lang, file);
      fs.mkdirSync(path.dirname(dest), { recursive: true });
      fs.writeFileSync(dest, prefix + head.slice(0, offset) + tags + head.slice(offset) + restore + after);
    }
  }
  if (missing.length) {
    fs.writeFileSync(report, JSON.stringify(missing, null, 2) + "\n");
    console.warn("Review " + missing.length + " unresolved metadata keys in " + report);
  } else if (fs.existsSync(report)) fs.unlinkSync(report);
  console.log("Social previews: " + files.length + " pages in " + languages.length + " languages");
}
run();
