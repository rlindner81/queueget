# AGENTS.md

Guidance for coding agents working in this repository.

## Project Overview

`queueget` is a zero-runtime-dependency Node.js CLI (`queueget`) and daemon (`queuegetd`) that downloads URLs from a text queue file (`queue.txt`). It supports resumable downloads (`.partial` files), bandwidth throttling, base64-encoded queue entries, hoster-specific loaders, and router IP refreshing.

## Commands

- **Test:** `npm test` (runs Vitest with V8 coverage over `src/**`)
- **Lint & format check:** `npm run lint` (runs `oxlint` and `oxfmt --check`)
- **Auto-fix lint & formatting:** `npm run lint:fix`
- **Individual checks:** `npm run oxlint`, `npm run oxfmt`, `npm run oxlint:fix`, `npm run oxfmt:fix`
- **Run CLI locally:** `node bin/cli.js --help`

Always run `npm test` and `npm run lint` after making changes. Oxfmt checks all supported non-ignored files including Markdown and YAML, not just JavaScript.

## Repository Structure

- `bin/` — Executable entrypoints:
  - `cli.js` — Main `queueget` CLI entrypoint.
  - `daemon.js` — `queuegetd` detached background runner (manages `queueget.pid` and `queueget.txt`).
  - `refreshIp.js` — Standalone helper to trigger a Fritzbox IP refresh.
- `src/` — Core implementation:
  - `args.js` — CLI argument parser, `usageText()`, and `versionText()`.
  - `queue.js` — Main queue processing loop, base64 decoding, retries, history logging, and adapter lookup.
  - `filestack.js` — File-backed line stack (`peek`, `pop`, `push`, `pushTop`, `pushBottom`, `backup`, `restore`).
  - `request.js` — Minimal `http`/`https` wrapper (`requestRaw`, `request`).
  - `helper.js` — Utilities (regex `group`, `assert`, `sleep`, base64/AES crypto helpers, `readableBytes`, `tryAccess`).
  - `datetime.js` — Relative time formatting.
- `src/loader/` — File-hoster download adapters:
  - `index.js` — Maps URL `hostname` to loader module, with `fallback` as default.
  - `common.js` — Shared `commonload()` helper handling directory creation, `.partial` resume, HTTP range requests, progress dots, bandwidth throttling, and optional `chunkTransform`.
  - `1fichier-com.js`, `gofile-io.js`, `mega-nz.js`, `www-filefactory-com.js`, `fallback.js` — Hoster loaders.
- `src/router/` — Router IP-refresh adapters:
  - `index.js` — Maps `--router` type name to router module.
  - `fritzbox.js` — Fritzbox UPnP SOAP reconnect implementation.
- `test/` — Vitest test suite (`*.test.js`).
- `temp/` — Gitignored local scratch directory for manual runs.

## Code Style & Conventions

- **Zero runtime dependencies:** Do not add runtime `dependencies` to `package.json`; use Node.js built-in modules only (with the `node:` prefix, e.g., `node:fs`, `node:path`).
- **ES Modules:** The package uses `"type": "module"`. Use `import`/`export` with explicit `.js` extensions on relative imports and explicit `vitest` imports in tests (no magic globals).
- **Formatting & Linting:** Oxfmt with `printWidth: 120` (`.oxfmtrc.json`) and Oxlint (`.oxlintrc.json`, with the built-in `vitest` plugin on tests).
- **Adapters:** Loaders and routers default-export `{ name: import.meta.filename.slice(import.meta.dirname.length + 1, -3), ... }` and are registered in `src/loader/index.js` or `src/router/index.js`.
  - Loaders expose `load(url, urlParts, { flatten, queueStack, limit, router })` and return an array of downloaded file paths (or push expanded links onto `queueStack`).
  - Routers expose `refreshIp()`.
- **Internal helpers:** Module-private helpers are conventionally prefixed with `_` (e.g., `_getAdapter`).

## Testing & CI Gotchas

- `test/args.test.js` asserts that `usageText()` in `src/args.js` matches the `## Usage` code block in `README.md`. Whenever CLI flags or help text change, update both `src/args.js` and `README.md` together.
- CI (`.github/workflows/ci-main.yml`) runs `npm test` on Node 22, 24, and 26, and `npm run lint` on Node 24. Avoid deprecated Node APIs (e.g., use WHATWG `new URL()` instead of `url.parse()`).
- Only `bin` and `src` are included in the published npm package (`package.json` `files`).
