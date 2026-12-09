# crew 0.39.0: the report page becomes a live kanban dashboard

## Why

The user opens the report on builder-105 to learn what is going on, and the page today is
one long document: nothing says at a glance what is done, what moves and what is stuck.
They want it to read like a Jira board, alive, so that one look tells them the state of the
task. The board pane in tmux becomes redundant once the page does this, so it goes.

## Goals

- Three columns, **Backlog · In progress · Done**; every `## Part N` and `## Change N` of
  the plan is a card.
- Blocking is visible on the card (red edge, the reason), sorted first, and counted in a
  "needs you" button in the header.
- A click on a card opens it as an overlay: what it is (the plan's text for it), who works
  on it, its progress, and the task files' sections about it, folded.
- Alive: the board updates in place; a card that changes column slides there; working
  teammates pulse; the progress bar grows.
- Light and dark, following the system, with a toggle that the browser remembers.
- No tmux board pane any more.

## Non-goals

- No editing from the page: it reads only.
- No new data: everything comes from what `status.js` and `continue.js` already compute.
- No outside code (no CDN, no framework).

## Anti-goals

- A card in the wrong column, or a blocked card without a badge: worse than the old page.
- A page that jumps, closes the open card or loses its scroll on each update.

## Approaches (picked: 1)

1. **Live data, in place (picked).** The page loads once, then asks `/data?k=<key>`
   every 4 s and redraws the board in place, animating what moved. The `report.html`
   snapshot is the same page with the data built in and no polling.
2. Reload, kanban layout: simpler, but a reload cannot slide a card between columns.
3. A framework from a CDN: needs internet from the browser, and the plugin has used no
   outside code. Ruled out.

## Design (as agreed on the visual companion mockup)

**Header:** task name, the stage (as the board said it), a progress bar "N of M done", a red
"⚠ N needs you" button (opens the first card that waits for the user), a "Plan" button
(the plan's text before its first part or change, as an overlay), a "Notes" button (the
sections tied to no card), and ◐ for light or dark.

**Team strip:** one tile per teammate: a dot (green pulsing: working; violet pulsing: running
a job; grey: idle), its state with time ("idle 40m", "running 4m"), what it does now, and
whom it waits for. A teammate waiting for the user is red.

**Cards and columns.** A change's state comes from `continue.js`'s open changes:

| Plan item | Column | Pill |
|---|---|---|
| change not open (done and passed, or QA not needed) | Done | done |
| `no steps yet` | Backlog | to plan |
| `steps not reviewed` | In progress | steps review |
| `steps rejected` | In progress | steps rejected |
| `steps approved` | In progress | building |
| `done, QA not passed` | In progress | QA testing |

A part goes by its engineer's checklist: none → Backlog, to plan; not approved → In
progress, steps review (or steps rejected); approved and not done → building, with the
ticked boxes; done and no QA verdict yet → QA testing; done and QA has run → Done. A plan
with no parts has one card for the whole first build, "The plan".

The title is the heading after "Change N"/"Part N" unless that is only a parenthesis like
`(user, 2026-12-09)`; then it is the first line of the body that is not an `Engineer:`,
`QA:` or `Files:` line, cut to 90 characters.

**Blocked:** a card is blocked when the engineer working on it (its first open card) waits
for an answer from the user (red, counted in "needs you") or for the lead's review (amber,
"waits for the lead's review"); a card in QA testing is blocked when QA waits for an
answer. In each column blocked cards come first, then by number; Done shows the 10
highest numbers and "+ N more" opens the rest.

**Overlay:** a centered box over the dimmed board: the card's number, title and pill; the
blocked reason; Engineer, QA, Files and progress; "From the plan" (the plan text of the
card and the plan sections under it); then the task files' sections about it (the same
placing as today), folded. Esc, × or a click outside close it. The address takes
`#change-33` / `#part-2`, so a link opens that card.

**Live:** `/data?k=<key>` answers the board as JSON. The page redraws only when the JSON
changed, keeps the open card, its scroll and its open sections, and slides moved cards
(FLIP). `prefers-reduced-motion` turns the motion off.

**Snapshot:** `report.html` holds the same page with the JSON inside it and no polling.

**Serving:** unchanged from 0.38.1 (localhost and the key; `CREW_REPORT=file`).

**No board pane:** after a spawn the plugin no longer opens the board in tmux. It still
writes down which tmux server holds the teammates (the dashboard reads their panes), and
the first time it tells the lead to tell the user that `/crew:status` gives the dashboard
link. `status.js --watch` stays for anyone who wants the terminal board by hand.

## Left to the builder

Exact colors (the mockup's), spacing, the poll interval within 3 to 5 s, and how the JSON
is shaped.
