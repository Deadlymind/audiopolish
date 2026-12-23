# AudioPolish

[Open AudioPolish](https://audiopolish.deadlymind.com) · [More free tools](https://deadlymind.com/en/loadout)

Trim, clean and normalize audio in your browser. Load a recording, set its range and processing, listen to the result and save a WAV file.

## Two designs

Two designs of this app live at the same address: the classic one, which visitors see first, and the new one. The button in the header changes between them, and a cookie remembers the choice. This branch holds the classic design; the new one is in the branch [`new-design`](https://github.com/Deadlymind/audiopolish/tree/new-design). `.github/workflows/publish.yml` builds both and publishes them together, and `src/design/` explains how the change works.

## Running locally

Use Node.js 26.15.1 and npm 12. Run `npm ci` and `npm run dev`, then open http://localhost:3000.

## Quality checks

Run `npm run check` for Biome lint, strict TypeScript, Vitest and a production static build. The tool and its tests live in `src/tool`. The shell, metadata and theme live in `src/app`.

## Privacy and deployment

All processing happens in the browser. There is no application server, account, analytics SDK or file upload. Fonts ship with the site. Shared or downloaded files may contain your content.

Serve the contents of `out/` at the website root. On a push to main, GitHub Actions checks the project and publishes the static site archive and SHA-256 checksum to the live release. No deployment secrets are needed.
