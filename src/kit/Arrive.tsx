// Takes over the theme of the app the visitor came from, before anything is painted.
// Goes first in <head> or <body> of the root layout. See travel.ts for the other end.
// Also notes down what somebody does before the page is awake, see early.ts.
import { noteEarly } from "./early";

const script = `try{var a=new URL(location.href),t=a.searchParams.get("theme");if(t==="dark"||t==="light"){localStorage.setItem("theme",t);a.searchParams.delete("theme");history.replaceState(history.state,"",a)}}catch(e){}`;

export function Arrive() {
  // biome-ignore lint/security/noDangerouslySetInnerHtml: a fixed text, nothing from outside goes in
  return <script dangerouslySetInnerHTML={{ __html: `${script}${noteEarly}` }} />;
}
