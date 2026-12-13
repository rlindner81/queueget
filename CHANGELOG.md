# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](http://keepachangelog.com/en/1.0.0/)
and this project adheres to [Semantic Versioning](http://semver.org/spec/v2.0.0.html).

<!-- order is REMOVED, CHANGED, ADDED, FIXED -->

## v0.6.0 - 2026-12-13

### REMOVED

- cli: removed unused `--retain` CLI option (retained queue file remains `queue_retain.txt`).

### CHANGED

- core: migrated codebase from CommonJS to ES Modules (`"type": "module"`) using `node:` built-in import specifiers and `import.meta.main` / `import.meta.dirname` / `import.meta.filename`.
- core: require Node.js `>=22.18.0` (dropped Node 20; CI tests on Node 22, 24, and 26).
- cli: switched argument parsing to Node's built-in `util.parseArgs` with strict validation for numeric, string, and boolean flags.
- tooling: replaced ESLint, Prettier, and Jest with Oxlint, Oxfmt, and Vitest.

### ADDED

- gofile-io: added loader for `gofile.io` / `www.gofile.io` with guest account auth, website token generation, folder pagination, nested subfolders, `--flatten` support, and rate-limit IP refresh.
- tests: added unit test suites for `args`, `commonload`, `daemon`, `filestack`, `gofile-io`, `helper`, `queue`, and `request`.

### FIXED

- security: added path traversal validation (`resolveSafeFilepath`) in `commonload` before creating directories or making network requests.
- daemon: validated PIDs before calling `process.kill` and matched `stop`/`kill` commands strictly.
- commonload: fixed `.partial` resume handling (including truncating when servers ignore `Range` and return `200`), redirect following with relative `Location` headers, wildcard `Content-Range`, and skipping `.partial` rename when `errorStatusHandler` returns `false`.
- queue: fixed base64 URL detection so plain words are ignored, removed processed entries by value when loaders push new links, recorded failed entries in history, and set a non-zero `exitCode` when the queue file is missing.
- filestack: atomic temp-file writes and error propagation on flush failures.
- request: added default request timeout, protocol validation, and proper multi-chunk JSON parsing with charset parameters.
- mega-nz: more precise attribute stripping before `JSON.parse` and clearer decryption error reporting.
- bin: fixed bin script paths in `package.json`.

## v0.5.23 - 2026-08-09

### CHANGED

- queue: replaced deprecated `url.parse()` with WHATWG `new URL()`.
- tooling: upgraded ESLint to v10, Jest, Prettier, and GitHub Actions workflows.

### ADDED

- router: added standalone `bin/refreshIp.js` helper to trigger a Fritzbox IP refresh.

### FIXED

- mega-nz: handle more complex node key entries during folder decryption.

## v0.5.22 - 2025-10-31

### CHANGED

- ci: modernized npm publish workflow and upgraded dependencies.

### ADDED

- queue: added `queue_retain.txt` support to append retained links to the bottom of the queue on startup.

## v0.5.21 - 2023-07-05

### CHANGED

- cli: updated package and bin naming for `npx` compatibility (`queueget` / `queuegetd`).

## v0.5.20 - 2023-07-04

### CHANGED

- tooling: dependency updates and publish workflow adjustments.

## v0.5.19 - 2023-02-18

### CHANGED

- ci: introduced GitHub Actions workflows and removed Renovate.
- router: improvements to Fritzbox `refreshIp`.

## v0.5.18 - 2022-10-24

### ADDED

- mega-nz: preserve full folder filepaths by default, with `--flatten` switch to ignore directories.

### FIXED

- queue: startup now works when only a restore file exists without an existing queue file.

## v0.5.17 - 2022-07-28

### ADDED

- mega-nz: download folder files in sorted order.
- cli: added `--version` flag.
- router: improved logging on IP change.

## v0.5.16 - 2022-01-06

### FIXED

- queue: terminate cleanly on an empty queue.
- commonload: fixed progress dot output for small downloads.

## v0.5.15 - 2021-12-31

### ADDED

- queue: support base64-encoded links in the queue file.

### FIXED

- commonload: fixed `chunkTransform` finalizing too early in some cases.

## v0.5.14 - 2021-12-30

### FIXED

- mega-nz: added retry workaround for sporadic SSL `EPROTO` errors.

## v0.5.13 - 2021-12-29

### ADDED

- commonload: added `[...]` boundaries for progress dots.

### FIXED

- queue: fixed comment handling in queue file and recording downloaded filenames in history.
- commonload: improved `chunkTransform` interface to support initialization and finalization.

## v0.5.12 - 2021-06-03

### ADDED

- cli: added `--limit` option to throttle download speed in bytes per second.

## v0.5.11 - 2021-05-11

### ADDED

- filefactory: added `www.filefactory.com` loader.

## v0.5.10 - 2020-12-23

### CHANGED

- tooling: upgraded lockfile and dev dependencies.

## v0.5.9 - 2020-11-29

### FIXED

- commonload: improved error handling for bad HTTP responses.

## v0.5.8 - 2020-11-29

### ADDED

- mega-nz: added support for the new `/file/` URL format.

## v0.5.7 - 2020-11-29

### ADDED

- commonload: auto-resume by appending to partially loaded `.partial` files for all loaders.

## v0.5.6 - 2020-11-28

### ADDED

- mega-nz: added support for the new `/folder/` URL format.

## v0.5.5 - 2020-07-22

### CHANGED

- tooling: upgraded dev dependencies.

## v0.5.4 - 2020-04-01

### CHANGED

- commonload: improved default `errorStatusHandler`.
- filestack: improved stack push behavior.

## v0.5.3 - 2020-01-06

### ADDED

- commonload: introduced shared download helper to minimize custom loader code.
- 1fichier: added `1fichier.com` loader.
- queue: log human-readable byte sizes and downloaded filenames to history.

## v0.5.2 - 2019-12-30

### CHANGED

- queue: push to and pop from the top of the queue.
- core: removed `fs.promises` dependency for older Node compatibility.

### ADDED

- daemon: added `queuegetd` daemon mode.
- loader: added `fallback` loader.

## v0.5.1 - 2019-12-27

### FIXED

- cli: fixed entrypoint execution.

## v0.5.0 - 2019-12-27

### ADDED

- initial beta release with basic queue-based downloading.
