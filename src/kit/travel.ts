// Moving from one app to another keeps the visitor's language, theme and design.
import { type App, answers, originOf } from "./apps";

/** The address of a page of another app, with the choices made here along. Only call it in the browser. */
export function addressOf(app: App, path = "/"): string {
  const address = new URL(path, originOf(app, location));
  if (answers(app, location.hostname)) address.searchParams.set("look", "new");
  try {
    const language = localStorage.getItem("loadout.language");
    const theme = localStorage.getItem("theme");
    if (language) address.searchParams.set("lang", language);
    if (theme === "dark" || theme === "light") address.searchParams.set("theme", theme);
  } catch {
    // Without storage there are no choices to take along.
  }
  return address.href;
}
