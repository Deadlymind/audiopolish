// A tiny static server for the exported site. It answers the way the live
// server does: /faq/ is faq/index.html or faq.html, and an unknown address
// gets 404.html with status 404. An app can have a second design in the folder
// _new: the address or a cookie asks for it, see src/design/arrive.tsx.
//
//   node e2e/serve.mjs [folder] [port]
import { createServer } from "node:http";
import { createReadStream, statSync } from "node:fs";
import path from "node:path";

const types = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".webmanifest": "application/manifest+json; charset=utf-8",
  ".txt": "text/plain; charset=utf-8",
  ".xml": "application/xml; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".avif": "image/avif",
  ".gif": "image/gif",
  ".ico": "image/x-icon",
  ".woff": "font/woff",
  ".woff2": "font/woff2",
  ".ttf": "font/ttf",
  ".otf": "font/otf",
  ".wasm": "application/wasm",
  ".pdf": "application/pdf",
  ".glb": "model/gltf-binary",
  ".mp3": "audio/mpeg",
  ".wav": "audio/wav",
};

const isFile = (file) => {
  try {
    return statSync(file).isFile();
  } catch {
    return false;
  }
};

/** The file that answers `pathname` inside `root`, or undefined. */
export function resolveFile(root, pathname) {
  const base = path.resolve(root);
  const wanted = path.resolve(base, "." + path.posix.normalize("/" + decodeURIComponent(pathname)));
  if (wanted !== base && !wanted.startsWith(base + path.sep)) return undefined;
  return [wanted, path.join(wanted, "index.html"), wanted + ".html"].find(isFile);
}

const forget = "loadout-look=; Path=/; Max-Age=0";
const cookies = { new: "loadout-look=new-visit; Path=/; SameSite=Lax", "new-kept": "loadout-look=new; Path=/; Max-Age=31536000; SameSite=Lax", classic: forget };

/** Send `pathname` from `root`. */
export function answer(root, request, response) {
  let pathname = "/";
  let asked = "";
  try {
    const address = new URL(request.url ?? "/", "http://localhost");
    pathname = address.pathname;
    asked = address.searchParams.get("look") ?? "";
  } catch {
    // Keep the front page for an address that cannot be read.
  }
  const kept = /(?:^|;\s*)loadout-look=([^;]*)/.exec(request.headers.cookie ?? "")?.[1] ?? "";
  const second = path.join(root, "_new");
  // The design that was asked for, then the classic one. What only the new one has is found last.
  const roots = `${asked}${kept}`.startsWith("new") ? [second, root] : [root, second];
  const look = (wanted) => roots.map((folder) => resolveFile(folder, wanted)).find(Boolean);
  // A worker that only tells its own address, for the test in kit.spec.ts.
  if (pathname === "/_next/static/where-am-i.js") {
    response.writeHead(200, { "content-type": types[".js"] }).end("postMessage(self.location.href)");
    return;
  }
  let file;
  try {
    file = look(pathname);
  } catch {
    file = undefined;
  }
  const status = file ? 200 : 404;
  const found = file ?? look("/404.html");
  if (!found) {
    response.writeHead(404, { "content-type": "text/plain" }).end("Not found");
    return;
  }
  response.writeHead(status, {
    "content-type": types[path.extname(found).toLowerCase()] ?? "application/octet-stream",
    "cache-control": pathname.startsWith("/_next/static/") ? "public, max-age=31536000, immutable" : "no-cache",
    "x-content-type-options": "nosniff",
    vary: "Cookie",
    ...(Object.hasOwn(cookies, asked) ? { "set-cookie": cookies[asked] } : {}),
  });
  if (request.method === "HEAD") response.end();
  else createReadStream(found).pipe(response);
}

if (process.argv[1]?.replaceAll("\\", "/").endsWith("e2e/serve.mjs")) {
  const root = process.argv[2] ?? "out";
  const port = Number(process.argv[3] ?? 4173);
  createServer((request, response) => answer(root, request, response)).listen(port, "127.0.0.1", () => {
    console.log(`Serving ${root} at http://127.0.0.1:${port}`);
  });
}
