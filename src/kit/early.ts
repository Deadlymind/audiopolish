// No "use client" here: the layout prints `noteEarly` into the page while it is built.
// The page can be seen, typed into and clicked a moment before React listens. On a slow phone that
// moment is long. <Arrive> notes down what somebody does until then, and <Kit> repeats it.

declare global {
  interface Window {
    /** The fields somebody went into, and what they hold now. null: nothing was typed. */
    typedEarly?: Map<EventTarget, string | null>;
    /** The last button somebody pressed, and when. */
    clickedEarly?: { button: HTMLButtonElement; at: number };
  }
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
