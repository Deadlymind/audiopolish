// A tiny static server for the exported site. It answers the way the live
// server does: /faq/ is faq/index.html or faq.html, and an unknown address
// gets 404.html with status 404.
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

/** Send `pathname` from `root`. */
export function answer(root, request, response) {
  let pathname = "/";
  try {
    pathname = new URL(request.url ?? "/", "http://localhost").pathname;
  } catch {
    // Keep the front page for an address that cannot be read.
  }
  // A worker that only tells its own address, for the test in kit.spec.ts.
  if (pathname === "/_next/static/where-am-i.js") {
    response.writeHead(200, { "content-type": types[".js"] }).end("postMessage(self.location.href)");
    return;
  }
  let file;
  try {
    file = resolveFile(root, pathname);
  } catch {
    file = undefined;
  }
  const status = file ? 200 : 404;
  const found = file ?? resolveFile(root, "/404.html");
  if (!found) {
    response.writeHead(404, { "content-type": "text/plain" }).end("Not found");
    return;
  }
  response.writeHead(status, {
    "content-type": types[path.extname(found).toLowerCase()] ?? "application/octet-stream",
    "cache-control": pathname.startsWith("/_next/static/") ? "public, max-age=31536000, immutable" : "no-cache",
    "x-content-type-options": "nosniff",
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
