// The pages of both designs, as they lie in the packed site.
import { readdirSync } from "node:fs";
import path from "node:path";
import { type Design, other } from "./steps";

export const site = path.resolve(process.env.SITE_FOLDER ?? "../site");

/** Every page of a design, by its folder. */
function pagesOf(folder: string, at = "/"): string[] {
  return readdirSync(path.join(folder, at), { withFileTypes: true }).flatMap((entry) => {
    if (entry.isFile()) return entry.name === "index.html" ? [at] : /^(?!404|_)[^.]+\.html$/.test(entry.name) ? [`${at}${entry.name.slice(0, -5)}`] : [];
    return entry.isDirectory() && !entry.name.startsWith("_") && entry.name !== "404" ? pagesOf(folder, `${at}${entry.name}/`) : [];
  });
}
export const plain = (route: string) => (route === "/" ? route : route.replace(/\/$/, ""));
export const pages = { classic: pagesOf(site), new: pagesOf(path.join(site, "_new")) };
export const inBoth = pages.new.filter((route) => pages.classic.some((one) => plain(one) === plain(route)));
export const onlyIn = (design: Design) => pages[design].filter((route) => !pages[other(design)].some((one) => plain(one) === plain(route)));
/** The page where people work, if it is not the home page. */
export const tool = inBoth.find((route) => /^\/(editor|generator|app|lab|compress|viewer|builder|calculator|optimize|tester|bulk|merge-pdf|tools\/[^/]+)\/?$/.test(route)) ?? "/";
