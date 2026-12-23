// No "use client" here: the layout prints `noteEarly` into the page while it is built.
// The page can be seen, typed into and clicked a moment before React listens. On a slow phone that
// moment is long. <Arrive> notes down what somebody does until then, and <Kit> repeats it.
// It also asks for the words of the visitor's language, so that they are there as soon as React is.

export type Words = Record<string, string>;

declare global {
  interface Window {
    /** The fields somebody went into, and what they hold now. null: nothing was typed. */
    typedEarly?: Map<EventTarget, string | null>;
    /** The last button somebody pressed, and when. */
    clickedEarly?: { button: HTMLButtonElement; at: number };
    /** The words of the visitor's language: the app's own, and those of the kit. */
    wordsEarly?: { lang: string; app?: Promise<Words>; kit?: Promise<Words> };
  }
}

/** English, and every language with a file in public/locales. */
export const spoken = "en ar bn de es fr hi id it ja ko nl pl pt ru tr uk ur vi zh";

/**
 * The language of a visit, by the rule of deadlymind.com: the one the address asks for, else the one picked
 * here before, else the first one the browser asks for that we speak, else English.
 */
export function languageOf(search: string, picked: string | null, asked: readonly string[]): string {
  const known = (code: string | null | undefined): code is string => Boolean(code) && ` ${spoken} `.includes(` ${code} `);
  const wanted = new URLSearchParams(search).get("lang");
  if (known(wanted)) return wanted;
  if (known(picked)) return picked;
  return asked.map((tag) => tag.toLowerCase().split("-")[0]).find(known) ?? "en";
}

/**
 * Runs while the page arrives. Follows `languageOf`, asks for the words, and keeps the page out of sight until
 * they are in place. After 800 ms English is better than nothing.
 * Files that both designs of the app have under one name are asked for with ?look=new and without cookies: so the
 * answer is right even while another tab shows the classic design, and it sets no cookie.
 */
export const callWords = `try{(function(h,s){function k(v){return !!v&&s.indexOf(" "+v+" ")>=0}var w=new URLSearchParams(location.search).get("lang");if(!k(w)){try{w=localStorage.getItem("loadout.language")}catch(e){}if(!k(w))w=(navigator.languages||[]).map(function(t){return t.toLowerCase().split("-")[0]}).find(k)||"en"}if(w==="en")return;function g(p){var f=fetch(p+w+".json?look=new",{credentials:"omit"}).then(function(r){if(!r.ok)throw Error(r.status);return r.json()});f.catch(function(){});return f}if(w==="ar"||w==="ur")h.dir="rtl";h.dataset.arriving="";setTimeout(function(){delete h.dataset.arriving},800);window.wordsEarly={lang:w,app:g("/locales/"),kit:g("/kit/locales/")}})(document.documentElement," ${spoken} ")}catch(e){}`;

/** The words that were asked for early. Each part can be taken once. */
export function takeWords(part: "app" | "kit", lang: string): Promise<Words> | undefined {
  const early = window.wordsEarly;
  if (early?.lang !== lang) return undefined;
  const words = early[part];
  delete early[part];
  return words;
}

/** The words are in place, or will not come. */
export function showPage(): void {
  delete document.documentElement.dataset.arriving;
}

/**
 * Runs before anything else on the page. React gives a text area its default value once more when it
 * wakes up, which would take away a selection: the setter is out of order until then.
 */
export const noteEarly = `typedEarly=new Map;addEventListener("input",function(e){var m=window.typedEarly,b=e.target;if(m)m.set(b,/^(checkbox|radio)$/.test(b.type)?String(b.checked):b.value)},true);addEventListener("focusin",function(e){var m=window.typedEarly,b=e.target;if(!m||b.tagName!=="TEXTAREA")return;if(!m.has(b))m.set(b,null);Object.defineProperty(b,"defaultValue",{configurable:true,get:function(){return this.textContent},set:function(){}})},true);addEventListener("click",function(e){var b=e.target.closest&&e.target.closest("button");if(window.typedEarly&&b)window.clickedEarly={button:b,at:performance.now()}},true);`;

/** A value the field does not have now. React only listens when it differs from the last one it saw. */
const another = (type: string, value: string): string =>
  type === "color" ? (value === "#000000" ? "#ffffff" : "#000000") : /^(number|range)$/.test(type) ? (value === "0" ? "1" : "0") : /^(date|time|month|week|datetime-local)$/.test(type) ? "" : `${value}.`;

function repeat(field: EventTarget, held: string): void {
  if (field instanceof HTMLSelectElement) {
    field.value = held;
    field.dispatchEvent(new Event("change", { bubbles: true }));
  } else if (field instanceof HTMLInputElement && field.type === "file") {
    field.dispatchEvent(new Event("change", { bubbles: true }));
  } else if (field instanceof HTMLInputElement && /^(checkbox|radio)$/.test(field.type)) {
    field.checked = held !== "true";
    field.click();
  } else if (field instanceof HTMLInputElement || field instanceof HTMLTextAreaElement) {
    const { selectionStart: from, selectionEnd: to } = field;
    field.value = another(field.type, held);
    Object.getOwnPropertyDescriptor(Object.getPrototypeOf(field), "value")?.set?.call(field, held);
    if (field === document.activeElement && from !== null) field.setSelectionRange(from, to);
    field.dispatchEvent(new Event("input", { bubbles: true }));
  }
}

/** Used by <Kit>, once the page is awake. */
export function repeatEarly(): void {
  const { typedEarly: typed, clickedEarly: click } = window;
  Reflect.deleteProperty(window, "typedEarly");
  Reflect.deleteProperty(window, "clickedEarly");
  typed?.forEach((held, field) => {
    Reflect.deleteProperty(field, "defaultValue");
    if (held !== null && (field as Node).isConnected) repeat(field, held);
  });
  // Some buttons work without scripts, and nobody waits longer than a few seconds for the others.
  const button = click && performance.now() - click.at < 5000 ? click.button : undefined;
  if (!button?.isConnected || button.disabled || button.hasAttribute("popovertarget") || button.hasAttribute("commandfor") || (button.type === "submit" && button.form)) return;
  setTimeout(() => button.click());
}
