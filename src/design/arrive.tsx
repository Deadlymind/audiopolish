// This app has two designs at one address: the classic one and the new one. The server keeps both and
// reads a cookie to pick one. No cookie: the classic design. Both designs contain this folder.
//
// The address can ask for a design. The server answers with that design and sets the cookie:
//   ?look=new        a link somebody shared from the new design: for this visit
//   ?look=new-kept   the button in the classic design: remembered for a year, in all Loadout apps
//   ?look=classic    the button in the new design: deletes the cookie
//
// Most tools of the classic design keep an opened file only as long as the page is open. When somebody has begun
// to work there, the button opens the new design in a tab of its own, so nothing is lost: see DesignSwitch.tsx.

export type Design = "classic" | "new";

declare global {
  interface Window {
    /** Something on this page would be lost if the page went away. */
    loadoutOpenWork?: boolean;
    /** When somebody last typed or pressed something on a page that stores its work by itself, a moment later. */
    loadoutTouched?: number;
  }
}

/** Lets the browser draw the change from one design to the other. design.css says how. */
export const showChange = "@view-transition{navigation:auto;types:design}";

const settle = `(function(here,keeps,links){try{
var a=new URL(location.href),asked=a.searchParams.get("look"),isNew=here==="new",chosen=function(){return/loadout-look=new/.test(document.cookie)};
if(!isNew&&links&&new RegExp(links).test(a.search+a.hash)){if(!asked){a.searchParams.set("look","new");location.replace(a.href);return}a.search="?look=classic";a.hash=""}
if(!isNew&&links)addEventListener("hashchange",function(e){var u=new URL(e.newURL||location.href);if(new RegExp(links).test(u.search+u.hash)){u.searchParams.set("look","new");location.replace(u.href)}});
if(asked){
if((asked.indexOf("new")===0)!==isNew&&a.pathname!=="/"){a.pathname=a.pathname.replace(/[^/]+\\/?$/,"");location.replace(a.href);return}
a.searchParams.delete("look");history.replaceState(history.state,"",a);
if("onpagereveal"in window){var s=document.createElement("style"),gone=function(){s.remove()};s.textContent="${showChange}";s.setAttribute("data-design-change","");document.head.appendChild(s);
addEventListener("pagereveal",function(e){if(e.viewTransition)e.viewTransition.finished.then(gone,gone);else gone()},{once:true})}}
if(isNew){if(!chosen())document.cookie="loadout-look=new-visit;path=/;samesite=lax";
addEventListener("appinstalled",function(){fetch("?look=new-kept",{method:"HEAD"}).catch(function(){})})}
else{var worker=navigator.serviceWorker,clear=function(){
if(worker)worker.getRegistrations().then(function(l){l.forEach(function(r){r.unregister()})}).catch(function(){});
if(window.caches)caches.keys().then(function(l){l.forEach(function(n){if(n.indexOf("loadout-")===0&&n!=="loadout-shared")caches.delete(n)})}).catch(function(){})};
var later=function(){setTimeout(clear,3000)};
clear();if(worker){if(worker.controller)addEventListener("load",later);worker.addEventListener("controllerchange",later)}}
addEventListener("pageshow",function(e){if(e.persisted&&chosen()!==isNew)location.reload()});
if(!isNew&&!keeps){var board="canvas,svg,[role=application],[role=slider]",mark=function(e){var t=e.target,n=e.type;if(!t||!t.closest||t.closest(".ld-lang"))return;
if(n==="keydown"&&(!t.closest(board)||/^(Tab|Escape|Shift|Control|Alt|Meta)$/.test(e.key)))return;
if(n==="click"||n==="pointerup"||n==="keydown"){var bar=t.closest("header");
if(t.closest("a,nav,footer")||bar&&bar.querySelector("nav")||!t.closest("button,[role=button],[contenteditable],"+board)||!document.querySelector("canvas,textarea,input,[contenteditable],[role=application]"))return}
window.loadoutOpenWork=true};
["input","change","drop","paste","click","pointerup","keydown"].forEach(function(n){addEventListener(n,mark,true)})}
if(!isNew&&keeps)["input","change","drop","paste","click","pointerup","keydown"].forEach(function(n){addEventListener(n,function(e){
if(!e.target||!e.target.closest||!e.target.closest(".ld-lang"))window.loadoutTouched=Date.now()},true)})
}catch(e){}})`;

/**
 * The script that settles what the address asked for, before anything is painted. It takes the request out of
 * the address. A page that only the other design has gives way to the one above it, at last to the home page.
 * Somebody who opened a page that only the new design has stays in that design for the visit. The classic design
 * does not work offline, so it clears away what the new one kept for that. The worker of the new design still
 * serves the page that comes right after it and keeps its files again, so a second time a little later. A worker that
 * was still being installed can take the page over after that, so once more when it does.
 *
 * Whoever installs the new design as an app keeps it: the choice is remembered as if the button had been pressed.
 *
 * In the classic design it also notes when somebody has begun to work: typed, chosen or dropped something, pressed
 * a button of a tool, or drawn on a board. No click follows a stroke with a finger or with the arrow keys, so those
 * are heard as well; a finger that only scrolls ends in "pointercancel". The buttons of the site's header do not count.
 */
export const settles = (here: Design, keeps = false, links = ""): string => `${settle}("${here}",${keeps},${JSON.stringify(links)});`;

/**
 * The first thing in <head>. In <body> it comes too late: the browser may draw its first picture as soon as there
 * is a body, and by then the page must have agreed to the picture change. `keeps` is for apps that store open work by
 * themselves, so that leaving the page loses nothing. Most do so a moment after the last key, so the button waits for that.
 *
 * `links` is for a classic design that cannot read the links people have shared from the new one: a regular expression
 * for what stands after ? or # in them. Such a link opens the new design for the visit, also when it was made without look=new,
 * and also when it is pasted into the address of a page that is already open.
 */
export function DesignArrives({ here, keeps = false, links }: { here: Design; keeps?: boolean; links?: string }) {
  // biome-ignore lint/security/noDangerouslySetInnerHtml: a fixed text, nothing from outside goes in
  return <script data-keeps={keeps || undefined} dangerouslySetInnerHTML={{ __html: settles(here, keeps, links) }} />;
}
