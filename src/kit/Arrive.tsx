// Takes over the theme of the app the visitor came from, before anything is painted.
// Goes first in <body> of the root layout. See travel.ts for the other end. In <head> it would come too early: the
// pages for link previews put their language back there, see scripts/social.mjs.
// Also asks for the words of the visitor's language, and notes down what somebody does before the page is awake: see early.ts.
import { callWords, noteEarly } from "./early";

const script = `try{var a=new URL(location.href),t=a.searchParams.get("theme");if(t==="dark"||t==="light"){localStorage.setItem("theme",t);a.searchParams.delete("theme");history.replaceState(history.state,"",a)}}catch(e){}`;

export function Arrive() {
  // biome-ignore lint/security/noDangerouslySetInnerHtml: a fixed text, nothing from outside goes in
  return <script dangerouslySetInnerHTML={{ __html: `${script}${callWords}${noteEarly}` }} />;
}
