// Runs automatically after `next build` (npm "postbuild").
//
// Next.js writes one prefetch file per route segment into the static export, named like
// `__next.(site).faq.__PAGE__.txt`. When the build runs on Windows, the path separators inside
// that name are not converted, so the file lands in nested folders instead
// (`__next.(site)/faq/__PAGE__.txt`). The browser then gets a 404 for the name it asks for and
// client-side navigation shows an empty page.
//
// This script moves those files to the names the client requests. On macOS and Linux the
// export is already correct and the script finds nothing to do.
import { readdir, rename, rm } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const outDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "out");

/** Every file below `dir`, as paths relative to it. */
async function filesBelow(dir, prefix = []) {
  const found = [];
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    const parts = [...prefix, entry.name];
    if (entry.isDirectory()) found.push(...(await filesBelow(path.join(dir, entry.name), parts)));
    else found.push(parts);
  }
  return found;
}

async function fix(dir) {
  let moved = 0;
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    if (!entry.isDirectory()) continue;
    const full = path.join(dir, entry.name);
    if (entry.name.startsWith("__next.")) {
      for (const parts of await filesBelow(full)) {
        await rename(path.join(full, ...parts), path.join(dir, [entry.name, ...parts].join(".")));
        moved += 1;
      }
      await rm(full, { recursive: true });
    } else if (entry.name !== "_next") {
      moved += await fix(full);
    }
  }
  return moved;
}

try {
  const moved = await fix(outDir);
  if (moved > 0) console.log(`fix-export: renamed ${moved} segment prefetch file${moved === 1 ? "" : "s"} written with Windows path separators`);
} catch (error) {
  if (error?.code !== "ENOENT") throw error;
}
