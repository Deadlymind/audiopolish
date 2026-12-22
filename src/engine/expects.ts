// Whether something of the visitor's own is about to open in the editor. It has to be
// known before any larger storage answers, or the sample would flash up first.
const key = "audiopolish.own";

export function expectOwn(own: boolean): void {
  try {
    if (own) localStorage.setItem(key, "1");
    else localStorage.removeItem(key);
  } catch {
    // Without storage nothing is kept, and the sample is what opens.
  }
}

export function expectsOwn(): boolean {
  try {
    return localStorage.getItem(key) !== null || /[?&]receive=/.test(location.search);
  } catch {
    return false;
  }
}

/** The same for the page before its scripts have loaded. The style sheet then hides the sample. */
export const beforeScripts = `try{if(localStorage.getItem(${JSON.stringify(key)})||/[?&]receive=/.test(location.search))document.documentElement.dataset.own=""}catch{}`;
