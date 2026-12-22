// Whether something of the visitor's own is about to open in the editor, or on the page for many files.
// It has to be known before any larger storage answers, or the samples would flash up first.
const keys = { editor: "audiopolish.own", batch: "audiopolish.many" } as const;
type Page = keyof typeof keys;

export function expectOwn(page: Page, own: boolean): void {
  try {
    if (own) localStorage.setItem(keys[page], "1");
    else localStorage.removeItem(keys[page]);
  } catch {
    // Without storage nothing is kept, and the samples are what opens.
  }
}

export function expectsOwn(page: Page): boolean {
  try {
    return localStorage.getItem(keys[page]) !== null || /[?&]receive=/.test(location.search);
  } catch {
    return false;
  }
}

/** The same for a page before its scripts have loaded. The style sheet then hides the samples. */
export const beforeScripts = (page: Page): string => `try{if(localStorage.getItem(${JSON.stringify(keys[page])})||/[?&]receive=/.test(location.search))document.documentElement.dataset.own=""}catch{}`;
