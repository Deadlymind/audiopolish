// What the browser needs to install the app, open files with it and take files
// from a phone's share menu.
import type { MetadataRoute } from "next";
import { type App, appOf, endings, type Kind } from "./apps";

const mime: Record<Kind, string> = {
  image: "image/*",
  svg: "image/svg+xml",
  pdf: "application/pdf",
  table: "text/csv",
  json: "application/json",
  text: "text/plain",
  audio: "audio/*",
  model: "model/gltf-binary",
  mesh: "model/obj",
  track: "application/gpx+xml",
  calendar: "text/calendar",
  font: "font/otf",
  chat: "application/zip",
};

type Extra = { description: string; themeColor: string; backgroundColor: string; shortcuts?: { name: string; url: string }[] };

export function appManifest(id: string, { description, themeColor, backgroundColor, shortcuts }: Extra): MetadataRoute.Manifest {
  const app = appOf(id) as App;
  const kinds = Object.keys(app.takes ?? {}) as Kind[];
  return {
    id: "/",
    name: app.name,
    short_name: app.name,
    description,
    start_url: app.at,
    scope: "/",
    display: "standalone",
    theme_color: themeColor,
    background_color: backgroundColor,
    icons: [
      // The classic design has an icon of the same name.
      { src: "/icon.svg?look=new", sizes: "any", type: "image/svg+xml" },
      { src: "/icons/192.png", sizes: "192x192", type: "image/png" },
      { src: "/icons/512.png", sizes: "512x512", type: "image/png" },
      { src: "/icons/maskable.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
    shortcuts,
    ...(kinds.length
      ? {
          launch_handler: { client_mode: "focus-existing" },
          // Only the new design opens files that the system hands over.
          file_handlers: [{ action: `${app.at}?look=new`, accept: Object.fromEntries(kinds.map((kind) => [mime[kind], endings[kind].map((ending) => `.${ending}`)])) }],
          share_target: {
            action: "/share/",
            method: "post",
            enctype: "multipart/form-data",
            params: { files: [{ name: "files", accept: kinds.flatMap((kind) => [mime[kind], ...endings[kind].map((ending) => `.${ending}`)]) }] },
          },
        }
      : {}),
  } as MetadataRoute.Manifest;
}
