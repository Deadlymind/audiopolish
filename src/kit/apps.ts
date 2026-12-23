// Every Loadout app: what it does, and which files it can take from another app.
// Shared by all 47 repositories. Change it in one place and copy it everywhere.

export const groups = {
  images: "Images and design",
  motion: "Video and audio",
  spatial: "3D and print",
  documents: "Documents and data",
  pages: "Links and pages",
  developer: "Developer",
  money: "Money",
  personal: "Chats and calendars",
} as const;
export type Group = keyof typeof groups;

/** The kinds of file that travel between apps. */
export type Kind = "image" | "svg" | "pdf" | "table" | "json" | "text" | "audio" | "model" | "mesh" | "track" | "calendar" | "font" | "chat";

export type App = {
  id: string;
  name: string;
  group: Group;
  /** One line, for the list of apps. */
  does: string;
  /** What this app would do with a file of each kind, for the "Send to" menu. */
  takes?: Partial<Record<Kind, string>>;
  /** The endings it can read, when it does not read every file of the kinds above. */
  only?: readonly string[];
  /** The page that receives files. */
  at: string;
  /** The host name, when it is not the id. */
  host?: string;
};

export const apps: readonly App[] = [
  { id: "imagepress", name: "ImagePress", group: "images", at: "/compress/", does: "Compress, resize and convert images, a whole batch at a time.", takes: { image: "Make it smaller" } },
  { id: "shotframe", name: "ShotFrame", group: "images", at: "/editor/", does: "Turn plain screenshots into polished, annotated images.", takes: { image: "Frame and annotate it" } },
  { id: "faviconforge", name: "FaviconForge", group: "images", at: "/generator/", does: "Make favicons and app icons from an image, initials or an emoji.", takes: { image: "Turn it into a favicon", svg: "Turn it into a favicon" } },
  { id: "palettelab", name: "PaletteLab", group: "images", at: "/generator/", does: "Build colour palettes and scales, and check their contrast.", takes: { image: "Pick its colours" } },
  { id: "gradientlab", name: "GradientLab", group: "images", at: "/lab/", does: "Design CSS gradients, shadows and glass effects by eye.", takes: { image: "Make a gradient from it" } },
  { id: "svgsmith", name: "SVGSmith", group: "images", at: "/optimize/", does: "Optimise, edit and convert SVG files.", takes: { svg: "Clean up the SVG" } },
  { id: "chartsnap", name: "ChartSnap", group: "images", at: "/editor/", does: "Paste your data and get a clean chart.", takes: { table: "Draw a chart" } },
  { id: "cardcraft", name: "CardCraft", group: "images", at: "/editor/", does: "Design a business card and get a print-ready PDF.", takes: { image: "Put it on a card", svg: "Put it on a card" } },
  { id: "qrstudio", name: "QRStudio", group: "images", at: "/", does: "QR codes for links, Wi-Fi and contact cards, with your logo.", takes: { image: "Use it as the logo", svg: "Use it as the logo" } },
  { id: "fontlab", name: "FontLab", group: "images", at: "/editor/", does: "Draw your own letters and turn them into a font.", takes: { image: "Trace the letters" } },
  { id: "brandos", name: "BrandOS", group: "images", at: "/editor/", does: "Build a visual identity guide from a logo.", takes: { image: "Build a brand guide", svg: "Build a brand guide", font: "Use it in a brand guide" } },

  { id: "motionforge", name: "MotionForge", group: "motion", at: "/editor/", does: "Turn a sequence of screenshots into a product video.", takes: { image: "Add it to a video", audio: "Use it as the soundtrack" } },
  { id: "soundcanvas", name: "SoundCanvas", group: "motion", at: "/editor/", does: "Turn audio into an animated music visualizer.", takes: { audio: "Make a visualizer" } },
  { id: "routereel", name: "RouteReel", group: "motion", at: "/editor/", does: "Animate a GPS route and export a replay.", takes: { track: "Animate the route" } },
  { id: "ghostframe", name: "GhostFrame", group: "motion", at: "/editor/", does: "Line up before and after photos and make a time-lapse.", takes: { image: "Line it up with another photo" } },
  { id: "audiopolish", name: "AudioPolish", group: "motion", at: "/editor/", does: "Trim, clean and normalize audio in your browser.", takes: { audio: "Trim and clean it" } },

  { id: "foldlab", name: "FoldLab", group: "spatial", at: "/editor/", does: "Preview custom boxes in 3D and print the folding pattern.", takes: { image: "Print it on a box", svg: "Print it on a box" } },
  { id: "roomcraft", name: "RoomCraft", group: "spatial", at: "/editor/", does: "Plan a room, arrange furniture and view it in 3D." },
  { id: "scenestage", name: "SceneStage", group: "spatial", at: "/editor/", does: "Stage a 3D product shot from a GLB model.", takes: { model: "Stage a product shot", image: "Put it on a product" } },
  { id: "paperworld", name: "PaperWorld", group: "spatial", at: "/editor/", does: "Create printable papercraft models with fold guides.", takes: { mesh: "Unfold it into paper" } },

  { id: "pdfkit", name: "PDFKit Tools", group: "documents", at: "/merge-pdf/", does: "Merge, split, rotate, convert and watermark PDF files.", takes: { pdf: "Merge, split or rotate it" } },
  { id: "formforge", name: "FormForge", group: "documents", at: "/editor/", does: "Turn a PDF into a fillable form.", takes: { pdf: "Add form fields" } },
  { id: "resumeforge", name: "ResumeForge", group: "documents", at: "/editor/", does: "A clean, ATS-friendly resume, as a PDF with real text." },
  { id: "invoicecraft", name: "InvoiceCraft", group: "documents", at: "/app/", does: "Write invoices and quotations and get the PDF at once.", takes: { table: "Put the rows on an invoice" }, only: ["csv", "tsv"] },
  { id: "signaturestudio", name: "SignatureStudio", group: "documents", at: "/editor/", does: "Professional email signatures in HTML.", takes: { image: "Put it in a signature" } },
  { id: "markdownpad", name: "MarkdownPad", group: "documents", at: "/editor/", does: "A Markdown editor with live preview and export.", takes: { text: "Edit the text" } },
  { id: "textkit", name: "TextKit", group: "documents", at: "/tools/text-cleaner/", does: "Count, convert, sort, compare and clean up text.", takes: { text: "Clean up the text" } },
  { id: "cleansheet", name: "CleanSheet", group: "documents", at: "/editor/", does: "Clean up CSV and Excel files: duplicates, blank rows, formats.", takes: { table: "Clean up the rows" } },
  { id: "labelflow", name: "LabelFlow", group: "documents", at: "/editor/", does: "Print personalized labels, badges and certificates in bulk.", takes: { table: "Print a label for every row" } },
  { id: "charttrace", name: "ChartTrace", group: "documents", at: "/editor/", does: "Recover an approximate data series from a chart image.", takes: { image: "Read the numbers off a chart" } },

  { id: "launchpage", name: "LaunchPage", group: "pages", at: "/builder/", does: "Coming-soon, waitlist and launch pages, as standalone HTML.", takes: { image: "Use it as the background" } },
  { id: "linkbio", name: "LinkBio", group: "pages", at: "/builder/", does: "A link-in-bio page you host yourself.", takes: { image: "Use it as the profile picture" } },
  { id: "demotrail", name: "DemoTrail", group: "pages", at: "/editor/", does: "Turn screenshots into a clickable product tour.", takes: { image: "Add it to a product tour" } },
  { id: "dataportal", name: "DataPortal", group: "pages", at: "/editor/", does: "Make a searchable catalogue from a spreadsheet.", takes: { table: "Publish it as a catalogue" } },
  { id: "calccanvas", name: "CalcCanvas", group: "pages", at: "/editor/", does: "Build an interactive pricing calculator for your website." },
  { id: "chatlink", name: "ChatLink", group: "pages", at: "/bulk/", does: "WhatsApp links, QR codes and chat buttons.", takes: { table: "Make a chat link for every row" } },

  { id: "jsonlens", name: "JSONLens", group: "developer", at: "/viewer/", does: "View, format, query, compare and repair JSON.", takes: { json: "Explore the JSON" } },
  { id: "regexlab", name: "RegexLab", group: "developer", at: "/tester/", does: "Test regular expressions and see what each part does.", takes: { text: "Search it with a pattern" } },
  { id: "bytekit", name: "ByteKit", group: "developer", at: "/tools/", does: "Everyday utilities for developers: encoders, hashes, JWT, UUID, timestamps." },
  { id: "seedmill", name: "SeedMill", group: "developer", at: "/generator/", does: "Realistic mock data as CSV, JSON, SQL or Excel." },
  { id: "keysmith", name: "Keysmith", group: "developer", at: "/generator/", does: "Strong passwords and passphrases, and how strong each one is." },
  { id: "metacraft", name: "MetaCraft", group: "developer", at: "/generator/", does: "Meta tags, Open Graph and social previews.", takes: { image: "Preview it as a link card" } },
  { id: "pixelproof", name: "PixelProof", group: "developer", at: "/editor/", does: "Compare screenshots and highlight changed pixels.", takes: { image: "Compare it with another version" } },

  { id: "loanlens", name: "LoanLens", group: "money", at: "/calculator/", does: "Loan and mortgage payments, with the full schedule." },
  { id: "tabsplit", name: "TabSplit", group: "money", at: "/app/", does: "Split a group’s expenses and see who owes whom." },

  { id: "chatrewind", name: "ChatRewind", group: "personal", at: "/editor/", does: "Discover the patterns in a WhatsApp chat export.", takes: { chat: "Look back at the chat" } },
  { id: "timemirror", name: "TimeMirror", group: "personal", at: "/editor/", does: "See how much time meetings take and what they leave in one piece.", takes: { calendar: "See where the time went" } },
];

/** The three apps that go best with each one: what comes before it, after it or beside it. */
const besides: Record<string, string> = {
  imagepress: "shotframe pdfkit metacraft",
  shotframe: "imagepress motionforge demotrail",
  faviconforge: "svgsmith metacraft brandos",
  palettelab: "gradientlab brandos chartsnap",
  gradientlab: "palettelab launchpage shotframe",
  svgsmith: "faviconforge brandos imagepress",
  chartsnap: "cleansheet charttrace imagepress",
  cardcraft: "qrstudio brandos signaturestudio",
  qrstudio: "cardcraft chatlink linkbio",
  fontlab: "brandos cardcraft svgsmith",
  brandos: "palettelab fontlab cardcraft",
  motionforge: "shotframe soundcanvas demotrail",
  soundcanvas: "audiopolish motionforge palettelab",
  routereel: "ghostframe motionforge soundcanvas",
  ghostframe: "pixelproof motionforge imagepress",
  audiopolish: "soundcanvas motionforge routereel",
  foldlab: "brandos paperworld labelflow",
  roomcraft: "scenestage loanlens palettelab",
  scenestage: "paperworld imagepress motionforge",
  paperworld: "foldlab scenestage pdfkit",
  pdfkit: "formforge imagepress invoicecraft",
  formforge: "pdfkit labelflow dataportal",
  resumeforge: "pdfkit signaturestudio linkbio",
  invoicecraft: "pdfkit tabsplit calccanvas",
  signaturestudio: "cardcraft brandos imagepress",
  markdownpad: "textkit pdfkit jsonlens",
  textkit: "markdownpad regexlab cleansheet",
  cleansheet: "chartsnap labelflow dataportal",
  labelflow: "cleansheet seedmill pdfkit",
  charttrace: "chartsnap cleansheet pixelproof",
  launchpage: "metacraft faviconforge linkbio",
  linkbio: "qrstudio metacraft chatlink",
  demotrail: "shotframe motionforge launchpage",
  dataportal: "cleansheet seedmill labelflow",
  calccanvas: "invoicecraft launchpage loanlens",
  chatlink: "qrstudio linkbio chatrewind",
  jsonlens: "bytekit seedmill cleansheet",
  regexlab: "textkit bytekit jsonlens",
  bytekit: "jsonlens keysmith regexlab",
  seedmill: "jsonlens cleansheet dataportal",
  keysmith: "bytekit qrstudio seedmill",
  metacraft: "faviconforge launchpage imagepress",
  pixelproof: "shotframe ghostframe imagepress",
  loanlens: "tabsplit roomcraft calccanvas",
  tabsplit: "invoicecraft loanlens chatrewind",
  chatrewind: "chatlink timemirror shotframe",
  timemirror: "invoicecraft chatrewind chartsnap",
};

export const appOf = (id: string): App | undefined => apps.find((app) => app.id === id);

export const besidesOf = (id: string): App[] => (besides[id] ?? "").split(" ").flatMap((one) => appOf(one) ?? []);

/** File name endings for each kind, the first one being the usual one. */
export const endings: Record<Kind, readonly string[]> = {
  image: ["png", "jpg", "jpeg", "webp", "avif", "gif", "bmp"],
  svg: ["svg"],
  pdf: ["pdf"],
  table: ["csv", "tsv", "xlsx", "xls", "xlsm", "ods"],
  json: ["json", "geojson", "yaml", "yml"],
  text: ["txt", "md", "markdown", "log"],
  audio: ["wav", "mp3", "m4a", "ogg", "flac", "aac", "opus"],
  model: ["glb"],
  mesh: ["obj"],
  track: ["gpx", "kml", "geojson"],
  calendar: ["ics"],
  font: ["otf", "ttf", "woff", "woff2"],
  chat: ["zip", "txt"],
};

const types: Partial<Record<Kind, RegExp>> = {
  svg: /^image\/svg\+xml/,
  image: /^image\/(png|jpe?g|webp|avif|gif|bmp)/,
  pdf: /^application\/pdf/,
  table: /^text\/(csv|tab-separated-values)|spreadsheet|ms-excel/,
  json: /^application\/(geo\+)?json/,
  audio: /^audio\//,
  model: /^model\/gltf-binary/,
  calendar: /^text\/calendar/,
  font: /^font\//,
};

/** Every kind a file could be read as. A GeoJSON file is both a route and JSON. */
const endingOf = (name: string): string => name.slice(name.lastIndexOf(".") + 1).toLowerCase();
export function kindsOf(file: { name: string; type: string }): Kind[] {
  const ending = endingOf(file.name);
  const byName = (Object.keys(endings) as Kind[]).filter((kind) => endings[kind].includes(ending));
  if (byName.length) return byName;
  return (Object.keys(types) as Kind[]).filter((kind) => types[kind]?.test(file.type));
}

/** Apps that can do something with this file, with what they would do. */
export function takersOf(file: { name: string; type: string }, except?: string): { app: App; does: string }[] {
  // A chat comes from a phone. A ZIP or text file that an app has just made never is one.
  const kinds = kindsOf(file).filter((kind) => kind !== "chat");
  return apps.flatMap((app) => {
    if (app.id === except || (app.only && !app.only.includes(endingOf(file.name)))) return [];
    const kind = kinds.find((one) => app.takes?.[one]);
    return kind ? [{ app, does: app.takes?.[kind] ?? "" }] : [];
  });
}

/**
 * Online these only have their classic design, which cannot take files. Each one leaves this list when its new design is
 * there as well. An app that has not heard of it yet offers one app less, and nothing is broken.
 */
const notYet = new Set(
  "bytekit cardcraft chartsnap charttrace chatlink cleansheet faviconforge gradientlab imagepress invoicecraft jsonlens launchpage linkbio loanlens markdownpad metacraft palettelab pdfkit regexlab resumeforge seedmill signaturestudio svgsmith tabsplit textkit".split(" "),
);
export const answers = (app: App, hostname: string): boolean => !notYet.has(app.id) || !hostname.endsWith(".deadlymind.com");

/** Where an app lives. A local preview of one app talks to local previews of the others. */
export function originOf(app: App, here: { protocol: string; hostname: string; port: string }): string {
  const name = app.host ?? app.id;
  if (here.hostname.endsWith(".localhost")) return `${here.protocol}//${name}.localhost${here.port ? `:${here.port}` : ""}`;
  return `https://${name}.deadlymind.com`;
}
