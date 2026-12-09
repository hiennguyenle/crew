# Crew report, live on localhost

## Why

The report page (0.31.0) is a snapshot, so the user has to rebuild it and scp it again
to see newer state. The user wants it to update by itself and to open it at a localhost
address.

## Goals

- **One process.** The board pane (`status.js --watch <dir>`) also serves the report on
  `127.0.0.1`.
  - The port is 8765, or the next free one up to 8784.
  - It stops when the board ends. That was the user's choice.
- **Fresh on every load.** Each `GET /` rebuilds the page from the files as they are,
  which takes 0.2 s on the real task.
- **It reloads only when something changed** (the user's choice).
  - Every 5 s the page fetches `GET /version`, a hash of the name, size and mtime of each
    `.md` file in the folder.
  - When the hash changes, the page saves the scroll position and which sections are
    open in `sessionStorage`, then reloads and puts both back.
  - Each `<details>` carries a `data-key` made from its file and heading.
- **The board's header** shows the address line: `report http://localhost:<port> · ssh
  -L <port>:127.0.0.1:<port> <host>`.
- **The port is written down.** The board writes `{port, pid}` to
  `<dir>/idle/report.json`.
- **`/crew:report` finds a live server.** If that file names a live pid, `/crew:report`
  gives the address and the ssh line. Otherwise it writes `report.html` as in 0.31.0.
- **The snapshot stays as it was.** `node report.js <dir>` and the file it writes are
  unchanged: they hold no script, and the poll script is added only when the page is
  served.

## Non-goals

- No push channel such as websockets or SSE.
- No authentication.
- No other paths: anything but `/` and `/version` gets a 404, and no file is served by
  name.

## Constraints

- Bound to 127.0.0.1 only. Other users who are logged in on builder-105 itself could
  still open it. The board's header says nothing about this; the README notes it.
- Built-in modules only (`node:http`, `node:crypto`).
- If a server error happens, the board keeps drawing.

## Approaches

These were settled with the user:

- **Updates.** Chosen: reload when something changed, keeping your place. Rejected: an
  "updated" banner you click, and a blind meta refresh that closes the open sections.
- **Start.** Chosen: with the board pane. Rejected: by hand only, and started by
  `/crew:report` and kept running until the lead's session ends.

## Where it touches

- **`report.js`:**
  - `serve(dir, {port = 8765, host = os.hostname()}) -> Promise<{server, port}>`.
  - `version(dir)`.
  - `report(dir, {live: true})` adds the script.
  - `note()` reads `idle/report.json`.
- **`status.js` `--watch`:**
  - It calls `serve`, writes `idle/report.json`, and adds the address line to `board()`'s
    header.
  - It clears the file when it exits.
- **Tests:**
  - `version` changes when a file changes.
  - `serve` answers `/`, `/version` and a 404, and moves to the next port when one is
    taken.
  - The live page has the script; the snapshot has none.
  - `note()` with a live pid gives the URL.
- **README and version:** README "The report page", and version 0.32.0.
