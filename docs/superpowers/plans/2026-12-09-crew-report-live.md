# Crew report live Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** The board pane serves the report on `127.0.0.1`, and the page reloads by itself, keeping its place, when the task files change.

**Architecture:** `report.js` gains `version()`, `serve()` and a `live` option for `report()`. `status.js --watch` starts `serve()` in its own process, writes `idle/report.json`, and shows the address in the board's header. `note()` points `/crew:report` at a live server.

**Tech Stack:** Node built-ins (`node:http`, `node:crypto`) and `node --test`.

**Spec:** `docs/superpowers/specs/2026-12-09-crew-report-live-design.md`

## Global Constraints

- The server binds 127.0.0.1 only. Ports run from 8765 to 8784, and the server takes the first free one.
- It serves `/` and `/version` only. Every other path gets a 404.
- The snapshot (`node report.js <dir>`) contains no `<script>`.
- The poll runs every 5 s. The scroll position and the open `<details>` survive a reload, through `sessionStorage`.
- A server failure never stops the board.
- The version goes to 0.32.0. The `.version, '0.31.0'` pins move to `'0.32.0'`.
- No attribution lines in commits.

## Review Focus

- **All 20 ports taken:** the board still draws, with no address line.
- **A file deleted or added while the board runs:** `/version` changes, and nothing throws.
- **`report()` throws on a request:** the server answers 500 and stays up.
- **The board ends:** `idle/report.json` is removed, so `/crew:report` falls back to writing the file.
- **A stale `idle/report.json` with a dead pid:** `/crew:report` writes the file.

---

### Task 1: report.js: version, live page, serve, note

**Files:**
- Modify: `crew/hooks/report.js`
- Test: `crew/hooks/role-hook.test.js` (a section `// --- 0.32.0: the live report ---`)

**Interfaces:**
- **Produces:**
  - `version(dir) -> string`: a sha1 of the sorted `name:size:mtimeMs` of each `.md` file. It gives `''` when the folder is unreadable.
  - `report(dir, {rows, now, live = false})`: with `live`, it adds the poll script and a `data-key` on each `<details>`.
  - `serve(dir, {port = 8765, last = 8784, rows = () => null}) -> Promise<{server, port}>`. It rejects when every port is taken.
  - `note()` reads `<dir>/idle/report.json` as `{port, pid}`. When the pid is alive (`process.kill(pid, 0)`), it gives `report http://localhost:<port> · ssh -L <port>:127.0.0.1:<port> <hostname>` and writes no file.
  - `address(port) -> string`: that same line, so the board can use it too.
- **Consumes:** the existing `report()` and `write()`.

- [ ] **Step 1: Write the failing tests.**
  - `0.32.0: version changes with a file; live page has the script, the snapshot none`:
    - Take `version` of a fixture, append to `plan.md` with a different size, and check that the version differs.
    - `report(dir, {live: true})` contains `<script>`, `/version` and `data-key="`.
    - `report(dir)` contains no `<script`.
  - `0.32.0: serve answers /, /version and 404, and takes the next free port`:
    - Hold a port with `http.createServer().listen(0, '127.0.0.1')` and pass it as `port`, with `last` set to port + 5.
    - `serve` gives a different port.
    - `GET /` gives 200 HTML, `/version` gives 200 matching `version(dir)`, and `/x` gives 404.
    - Close both servers.
  - `0.32.0: /crew:report names a live server; a dead pid falls back to the file`:
    - Write `idle/report.json` with `{port: 8799, pid: process.pid}`. The note matches `/http:\/\/localhost:8799/` and `report.html` is not created.
    - With pid `999999`, the file is written.
- [ ] **Step 2: Run the tests.** `node --test --test-name-pattern=0.32.0 crew/hooks/role-hook.test.js`. Expected: FAIL.
- [ ] **Step 3: Implement.**
  - **The script, about 15 lines, inline:**
    - On load, restore `scrollY` and the open keys from `sessionStorage['crew-report']`.
    - Every 5 s, `fetch('/version')`. If the text differs from the version the page was built with (baked into the page as a JS string through `JSON.stringify`), save the state and call `location.reload()`.
  - **`data-key`:** `esc(file + '·' + heading)`.
  - **`serve`:**
    - Try each port in turn, moving on on `EADDRINUSE`.
    - In the handler, catch errors and answer 500.
    - Answer `Cache-Control: no-store`.
- [ ] **Step 4: Run the tests.** Same command. Expected: PASS.
- [ ] **Step 5: Commit.** `git commit -am "feat: report.js serves the report on localhost and the page reloads when the task files change"`

### Task 2: the board starts it; docs; version

**Files:**
- Modify: `crew/hooks/status.js` (`--watch`, and `board()`'s header), `README.md`, `crew/.claude-plugin/plugin.json`, and the test pins.

**Interfaces:**
- **Consumes:** `serve` and `address` from Task 1.
- **Produces:**
  - `board(st, now, color, url = '')`. When `url` is set, it adds the address line as the second header line.
  - `--watch`:
    - It calls `serve(dir, {rows: () => current(...).rows})`. On success it writes `idle/report.json` (creating `idle/` if needed) and keeps the line for `board()`.
    - On failure it draws without the line.
    - It removes `idle/report.json` on `exit`, on `SIGTERM` and on `SIGINT`.

- [ ] **Step 1: Write the failing tests.**
  - `0.32.0: the board shows the report address`: `board(st, NOW, false, 'report http://localhost:8765 · ssh …')` has that line second.
  - `0.32.0: --watch serves the report and clears its file on exit`:
    - Spawn `status.js --watch <fixture dir>` with `once` unset.
    - Poll with `Atomics.wait` until `idle/report.json` exists, for up to 5 s.
    - `GET http://127.0.0.1:<port>/version` gives 200.
    - Kill it with SIGTERM, wait for the exit, and check that the file is gone.
  - Move the version pins to `'0.32.0'`.
- [ ] **Step 2: Run the tests.** Expected: FAIL.
- [ ] **Step 3: Implement it, and update the README section "The report page"** with the live address, the ssh line, and the note that it's local to builder-105 users. Set plugin.json to 0.32.0.
- [ ] **Step 4: Run the whole suite.** `node --test crew/hooks/role-hook.test.js`. Expected: all pass.
- [ ] **Step 5: Commit.** `git commit -am "feat: the board pane serves the live report and shows its address; 0.32.0"`
