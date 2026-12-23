# The crew office: `/crew:visualize`

Date: 2026-12-23. Target release: Crew 1.8.0. Status: approved by the user on 2026-12-23; the whip was added on the user's request the same day.

## Intent

The user wants to watch a crew at work for the pleasure of it ("something fun", "relax for my
hobby"): a pixel-art office in the browser where the lead, the engineers and QA are small
characters who work, wait, talk to each other and pass task cards around. It is driven by the
real state of a running task, so a glance also tells where the task stands and whether the
team waits for the user.

## What the user decided

Each of these was shown as an animated mockup and picked by the user.

1. **Live**: a page kept open while a task runs. Not a snapshot, not a replay.
2. **Pixel-art office** (over a soft cartoon look and a terminal look).
3. **The task stack sits next to the lead**: the cards nobody has started lie in a pile by the
   lead's desk (the user's own addition).
4. **"Office folk" characters** (over bots, critters and a quest party): people with one prop
   per role. The first avatars were rejected as "too bad design"; the ones in the appendix are
   the redrawn, approved ones.
5. **Six moments**, with the rule that nobody acts at random: working, waiting, a message,
   needs you, a change passes, task closed (and paused as its opposite). Invented idle scenes
   and a calmer no-walking version were offered and not chosen.
6. **Its own page**, reached by `/crew:visualize`, served by the background server that already
   serves the `/crew:status` page, with a button from each page to the other.

7. **The whip** (asked for while the page was being built, after the mockups): "I want the main
   character to be me, holding a leather whip. My character can walk up to the other characters
   and whip them to push them to work faster." YOU holds a coiled whip instead of the mug; see
   "The whip" under the design. The mockups do not show it.

The mockups are kept next to this file, in `2026-12-23-crew-office-mockups/`: `office.html`
(the whole room with the approved characters) and `moments.html` (the six moments). They are
HTML fragments that open in a browser as they are. They show the look and the motion; they are
not code to ship.

## Goals

- `/crew:visualize` in the lead's terminal gives a link; the page behind it shows the office of
  that task and keeps itself up to date.
- Every pose, card position, tick and speech bubble comes from the task files and the
  sessions' records. Decoration (blinking, the cloud, coffee steam, screen flicker) is the only
  invented motion.
- The page shows when the team waits for the user, in the scene and in the browser tab's title.
- It works for a team of any size the plan names.

## Non-goals

- A replay or time-lapse of a finished task (a follow-up idea; needs an event log that does
  not exist).
- Sound.
- Doing anything to the task from the page: it only shows.
- Other character styles or a style switch, a light theme, a phone layout.
- Any change to the terminal board or to what the dashboard shows.

## Anti-goals

The feature has failed, even if it draws, when it:

- costs a model turn or makes the lead or a teammate do anything (no notice, no file written
  in the task folder);
- slows down or breaks the `/crew:status` dashboard;
- shows something the data does not say (a character "working" that is idle);
- puts text from a task file or a session record into the page as HTML;
- can be opened by anyone the dashboard's link rule would refuse.

## Constraints

- Node built-ins only, no dependency, no build step, as in the rest of the plugin.
- The page is one HTML response with its CSS and JavaScript inlined, like the dashboard. No
  image files, no fonts, no request to any other host.
- The access rule of the dashboard's keyed link: bound to 127.0.0.1, and every request must
  carry the link's key (`?k=`). The office is never served without a key.
- The page asks for fresh data every 4 seconds, like the dashboard.
- One answer of the office's data route takes at most 300 ms on a task folder of 10 MB with
  four teammates. The builder measures it and writes the number in the pull request. If it is
  slower, cache the part built from the task files by `version(dir)` (report.js has it); do
  not poll less often.
- The full suite (581 passing at 1.7.0, by the runner's own count) stays green; `claude plugin validate crew` and
  `claude plugin validate .` pass.
- Both packages (`crew/.claude-plugin/plugin.json`, `crew/.codex-plugin/plugin.json`) and the
  version asserts in `crew/hooks/role-hook.test.js` and `crew/codex/hook.test.js` go to 1.8.0.

## Approaches

1. **Its own page on the existing page server (picked).** A new route next to the dashboard's.
   The office gets the whole window, the dashboard's client code is not touched, and the link,
   key, idle stop and port forwarding are the ones users already know.
2. **A view inside the dashboard.** One link for both, but the office would sit under the
   dashboard's header and the dashboard's client would grow by the whole office: more risk to
   a page that works, less room for the scene.
3. **A replay of a finished task.** A different thing to watch, and it needs an event log
   written during the task. The user chose live. Left as a follow-up idea.

The user picked 1 because the office is something to watch full-window while the dashboard is
something to work with, and because it leaves the working page alone.

## Design

Marked **(call)**: a decision the author made, not the user. The user can overrule it.

### The command

`/crew:visualize`, typed in the lead's terminal, like `/crew:status`.

- `crew/skills/visualize/SKILL.md`, with `disable-model-invocation: true`: give the lines
  under `Office page:` of the hook's note unchanged, add nothing but one line saying what the
  page shows. If the note says there is nothing to show, say what it says and stop. Write no
  file, send no notice.
- `crew/hooks/role-hook.js`: a `/crew:visualize` prompt gets the note
  `require('./office.js').note(sessionId, argText, env)`, the way `/crew:status` gets
  `status.js`'s. `'visualize'` joins `COMMANDS`, so no task can take the name.
- The note starts `CREW OFFICE`. It refuses exactly where `status.js`'s `note()` refuses, with
  the same wording pattern: no role, not the lead, another task named, the task folder gone.
  With no `plan.md` yet it says the office opens once the plan exists. Otherwise it gives:

  ```
  Office page:
  office http://localhost:8765/office?k=<key>
  Open the link in the browser; ... (the dashboard's line about forwarding the port)
  ```

- It uses the dashboard's server: the one already running for the task (`liveAddress`), or a
  new one (`start`), with the same 30-minute idle stop.
- `CREW_REPORT=file` keeps pages off the network: the note says the office needs the live
  page and that this setting switches it off. No file is written.
- **(call)** Only a server that knows the office and has a key may serve it. `record()` adds
  `"office": true` to `idle/report.json`. When the running server's record lacks that field
  (it was started before the update) or has no key (a board run by hand under
  `CREW_REPORT=file`), `/crew:visualize` starts a new server, whose record takes the old
  one's place, and gives the new link. An older `status.js --serve` then ends by itself
  within a minute (it checks that the record is still its own), so a status page that was
  open on it shows its "server gone" bar. The note says so in one line: a status page that was
  open needs its new link from `/crew:status`. Nothing restarts or stops a server otherwise:
  `/crew:restart` does not touch it, and no board pane has been opened since 0.39.0.
- **(call)** Codex: `$crew visualize` gives the same link through `crew/codex/hook.js`, next
  to its `status` branch. `visualize` joins that file's `commands` list (or `$crew visualize`
  would start a task of that name), and the command is named in
  `crew/codex/skills/crew/SKILL.md` where `status` is. See "Less to show" for what a Codex
  crew's office lacks.

### The server

`report.js`'s `serve()` gets two routes, under the same key check:

- `/office`: the page, from `office.js`'s `page(dir, scene)`: HTML with `office.css` and
  `office.client.js` inlined and the first scene as `window.CREW_OFFICE`, with `<` written as
  `\u003c` in that JSON the way `report()` does it.
- `/office/data`: the scene as JSON.

The dashboard gets one link in its header's tools, only when it is served live:
`<a class="btn" href="/office" onclick="this.href='/office'+location.search">Office</a>`.
The office has the same kind of link back to `/`. `dashboard.css` styles only `button.btn`
today, so that selector takes `a.btn` in. Nothing else of the dashboard changes:
`dashboard.client.js` is not touched and `/data` keeps its shape.

### The scene: what the server sends

**(call)** The server decides every pose and every card's place; the page only draws. That
keeps the rules in Node, where the tests are. `crew/hooks/office.js` exports
`scene(dir, { rows, acts, lead, now })`, built on `report.js`'s `board()` so the cards, the
goal, the stage and the pause are the dashboard's own:

```js
{
  task: 'support-slate-device',
  stage: 'building',              // board().stage
  closed: false,                  // continue.js: stage(dir).closed (a paused task's stage word reads "paused (done)")
  paused: '',                     // board().paused: '' or since when
  now: 1798011574000,             // the server's clock; the page never uses its own
  goal: { text: '...', items: [{ n: 1, done: true, text: 'image boots' }] },
  cards: [{ id: 'change-12', mark: '12', title: 'mic gain', at: 'engineer-alex' }],
  lead: { pose: 'review', label: 'review due: impl-checklist.md' },
  people: [{ name: 'engineer-alex', role: 'engineer', pose: 'typing', label: 'building 1/2 · Bash: make' }],
  notices: [{ id: 'toolu_...', from: 'engineer-alex', to: 'lead', text: 'Change 12 steps ready for review', at: 1798011570000 }],
  needs: 0                        // how many things wait for the user
}
```

`people` holds every engineer and QA the plan staffs, in `staffed(dir)`'s own order (the
fixed seat order: all engineers, then all QA). That list always has at least `engineer-alex`
and `qa-quinn`. `rows` are `status.js`'s rows, as `serve()` gets them today.

**A card's `mark`**: the change's number (`12`), `P<n>` for a part, `plan` for the card
labelled "The plan".

**A card's place `at`**, first match:

1. column `done`: `'done'`.
2. column `backlog`, or blocked with kind `task` (queued behind another card): `'stack'`.
3. its pill is `qa`: the QA named on the card if the plan staffs it, else the first QA.
4. its engineer, if the plan staffs it.
5. else `'stack'`.

**A teammate's pose**, first match, from its row:

| # | When | Pose | Label |
|---|------|------|-------|
| 1 | the task is closed | `cheer` | |
| 2 | the task is paused | `rest` | |
| 3 | state is `gone`, `not spawned`, `stopped` or `laid off` | `away` | the state |
| 4 | it waits for `an answer` | `question` | `asked a question` |
| 5 | state is `working`, or a job runs | `typing` | progress and `now`, joined by ` · ` |
| 6 | it waits for somebody | `coffee` | `waits for <whom>` |
| 7 | otherwise (also when no state is known) | `desk` | progress, or `idle` |

**The lead's pose**, first match:

| # | When | Pose | Label |
|---|------|------|-------|
| 1 | closed | `cheer` | |
| 2 | paused | `rest` | |
| 3 | `needs > 0` | `you` | `needs your answer` |
| 4 | a row has `due` (the first such row) | `review` | `review due: <file>` |
| 5 | the lead's session record is younger than 20 s | `typing` | its last action |
| 6 | otherwise | `desk` | |

A closed task that is also paused counts as closed (row 1 comes first in both tables).

**(call)** `needs` is the dashboard's own number (`board().needs`: the rows that wait for
`an answer`), so both pages always agree. Only when that is 0 and the lead's own last tool
call is an `AskUserQuestion` without a result yet, it is 1. A teammate's question that the
lead passes on to the user is therefore counted once, not twice. A teammate that is `away`
with an open question still counts, as on the dashboard: its chair is empty, and the lead
stands by YOU.

These tables apply to every row as it is, with or without a team: a row whose state is not
known still carries whom it waits for, read from the task files.

### Messages and the lead's activity

`crew/hooks/activity.js`'s `activity()` already reads the tail of a session's record. It
returns three more things:

- `notices`: each `SendMessage` tool call in the tail that carries a time, once per tool-call
  id: `{ id, to, text, at }`. `to` is the call's `to`, with `team-lead` read as `lead`. `text`
  is the call's `summary`; without one, the `ask:` line of its `message`; without that, the
  message's first line; cut to 60 characters with the file's own `cut()`. A call whose result
  is an error (the plugin's hook refused the notice) is no notice.
- `asking`: true when the newest tool call is `AskUserQuestion` and no result for its id
  follows.
- `at`: the time of the newest record.

Checked on session records of a test run on this machine: a notice is a `SendMessage` call
with `to`, `summary` ("Change 1 steps ready for review") and `message` (the `[crew] ...` text),
on a record with a `timestamp`. The same call can appear a second time on a record without a
timestamp: that one is skipped. The builder confirms `asking` on a real lead record before
relying on it.

The lead's record is read with the same function: `<project folder>/<lead session id>.jsonl`,
the project folder being the one `status.js`'s `activities()` already computes. Its `notices`
are the lead's messages to teammates, its `at` and `asking` feed the lead's pose.

The scene's `notices` are all of these together with `from` set to the record's owner, only
those to the lead or to a staffed name, only those younger than 10 minutes, oldest first, the
newest 20 at most.

### The page

`crew/hooks/office.client.js` and `crew/hooks/office.css`.

- **(call)** Drawn as one inline SVG with CSS animations and transitions, the way the mockups
  are: no canvas, no game loop. A walk is a CSS transition of a group's `transform`.
- The characters are built once from the pixel grids in the appendix into images
  (a canvas per character, `toDataURL()`), drawn with `image-rendering: pixelated`.
- A role decides the outfit: lead (glasses, tie), engineer (headphones), QA (lab coat,
  magnifier), you (beanie, a coiled leather whip). The first engineer and the first QA look as in the mockup;
  each further one of a role gets the next hair and shirt colors of a fixed list, by its
  place in `people`, so a teammate looks the same on every load.
- Every text from the scene (names, labels, bubble texts, card titles, goal items) is set
  with `textContent`. A label too long for its place is cut with `…` and carries the whole
  text in a `<title>`.
- Under the scene, one line of plain text says the last thing that happened
  ("engineer-alex → lead: Change 12 steps ready for review", "Change 12 passed"), in an
  `aria-live="polite"` element. **(call)** A bubble is gone after seconds; this line stays.
- The tab's title is `<task>: crew office`, with `(n) ` in front while `needs` is n > 0.
- After three polls in a row without an answer, a bar says the page lost its server and that
  `/crew:visualize` in the lead's terminal gives a new link. It goes away when a poll answers.
- With `prefers-reduced-motion`: no walking, hopping, flying or confetti. Places and poses
  switch at once; bubbles and the line of text still show.

**The room** (as in `office.html`): a wall with a window, the goal board (the goal's items
with their ticks, `n of m`, a bar) and the DONE box; the lead's desk at the left with the NEXT
stack on a side table beside it; a desk for each teammate; a coffee corner; YOU at the front
right.

- **NEXT stack**: up to three sheets, the top one showing the mark of the first card (lowest
  rank); under it `NEXT n` and the next three marks.
- **A desk**: the cards placed there lie on it, two at most, then `+n`.
- **DONE box**: `DONE n`, the last two cards peeking out.
- **More teammates**: desks stand three to a row, engineers first; each further row adds its
  height to the scene, and the front strip (coffee corner, YOU) moves down with it.

**Where a character is**:

| Pose | Place and look |
|------|----------------|
| `typing` | behind its desk, bobbing, the screen's lines flickering |
| `desk` | behind its desk, still, the screen steady |
| `question` | behind its desk with a `?` bubble |
| `coffee` | at the coffee corner, in the next free slot |
| `away` | not drawn: the chair is empty and the screen dark; the label stays |
| `rest` | at its desk with `zzz`; the whole scene dimmed, a sign `PAUSED since <when>` |
| `cheer` | at its desk, jumping; a `TASK DONE` banner on the wall |
| `you` (lead) | standing next to YOU with a blinking `!`; YOU's label says `answer needed` |
| `review` (lead) | behind its desk with a sheet in front of it |

### What moves: from one scene to the next

The page gets whole scenes, so every movement comes from comparing the last scene with the new
one. `office.client.js` holds that as a pure function, `diff(prev, next, seen)`, which returns
the events in the order they play, and exports it when loaded by Node
(`if (typeof module !== 'undefined')`), so it is tested without a browser.

- **The first scene** draws as it is: no event, no replay. `seen` starts at the newest
  notice's time.
- **A notice** newer than `seen` and younger than 60 s (by the scene's `now`): the sender
  walks to the receiver's place, the text shows in a bubble for 4 s, the sender walks back to
  where its pose puts it. Older ones are skipped (a tab in the background is throttled).
  When several are new, the newest three play, one after the other. `seen` moves on either
  way. A sender in pose `away` or `rest` shows only the line of text.
- **A card whose `at` changed** flies from the old place to the new one.
- **A goal item newly done** gets its tick, which blinks three times.
- **A changed pose** walks the character to its new place.
- **`closed` turning true**: confetti for 10 s, once; the banner stays.
- **`paused` turning on or off**: the lights dim or come back.

### The whip

The one thing on the page that the user does, not the task.

- Every character but YOU is a button (a click, or Enter or Space on it; its label is
  `Crack the whip at <NAME>`). YOU walks over and stands beside it, the whip cracks (a lash, a
  spark, `CRACK!`), and YOU walks back.
- The one whipped jumps, then hurries for 6 s: a faster bob and sweat drops. Somebody asleep
  (`rest`) only jumps. Somebody `away`, or on its way to deliver a notice, cannot be whipped, and
  neither can anybody while YOU is still on the way.
- Because the picture now holds buttons, it is a `group` for a screen reader, not an `img` (an
  image's children are hidden from it). An `away` character is no button: no stop for the Tab key
  (`tabindex="-1"`) and `aria-hidden`, until somebody sits there again.
- **(call)** It is a joke of the page alone. Nothing is sent: the page still makes one kind of
  request, the scene. Poses, places and labels keep coming from the task, so nobody looks busier
  in the data than it is. The line under the scene says so each time:
  `You crack the whip at ALEX. Only for fun: nothing is sent to the team.`
- With `prefers-reduced-motion`, YOU is beside the character at once and the lash shows without
  blinking.

### Less to show

- **Three terminals** (no team): the rows carry no state and there are no session records to
  read, so nobody is `typing` or `away`, the lead never shows `review` or `typing`, and there
  are no messages: no walk to a colleague, no speech bubble. What the task files say still
  shows, by the same tables: `question` with its `?`, the lead by YOU and the count in the
  tab's title, `coffee` for a QA that waits for an engineer, and the cards, stack, DONE box,
  goal, pause and close.
- **Codex**: states come from the store's members (working or idle), so typing, desk and
  coffee work; there are no notices and the lead only knows `you` (from questions), `review`
  and `desk`.
- **`CREW_REPORT=file`**: no office (see the command).

## Tests

New `crew/hooks/office.test.js` (`node:test`), added to the parallel run:

- `scene()`: each teammate pose and each lead pose with its precedence, table-driven, with
  rows that have a state and rows that have none; each card place, including a QA and an
  engineer the plan does not staff; paused; closed; closed and paused; no rows; `needs` with a
  teammate's question, with the lead's own pending question, and with both (1, not 2); a title
  with `<script>` in it arrives as text in the JSON and as `\u003c` in the page.
- `activity()`: notices from `SendMessage` records (one per id, the record without a time
  skipped, a refused call skipped, `team-lead` read as `lead`, summary before `ask:` before
  first line, cut at 60); `asking` with a pending and with an answered `AskUserQuestion`; `at`.
- `serve()`: `/office` and `/office/data` answer with the key and are refused without; `/`
  and `/data` answer as before; the dashboard has the Office link only when live.
- The note: for the lead (the link's form), for a non-lead, with no role, with another task
  named, with no plan, with `CREW_REPORT=file`; with a running server whose record lacks
  `office` and with one that has no key (a new server's link and the line about the status
  page, in both).
- `diff()`: first scene gives nothing; a new notice gives one event; one older than 60 s
  gives none; five new give the newest three; a moved card; a new tick; closed; paused and
  resumed.
- Codex hook: `visualize` gives the link.

Shown by the builder, since the drawing has no automated test: headless-browser screenshots
of `/office` for a made-up task with two teammates and with five; a live team run in which a
message walk and a card's move were seen; the dashboard unchanged beside its new link.

## Docs

`README.md`: a row for `/crew:visualize` in the command table, a section "The office" after
the dashboard's, with what each pose means and the two "less to show" cases, the Codex command
where the Codex ones are listed, and the contents list.

## Left to the builder

- Pixel positions, sizes and timings beyond what the mockups show, and the furniture of the
  coffee corner.
- The extra hair and shirt colors, as long as five people of one role all look different.
- How `scene()` gets the activities and the lead's record (today `current()` returns the
  status object and `serve()`'s callers pass on only its rows): the smallest change to
  `status.js` that hands them over.
- The split of `office.client.js` into functions, and whether the note lives in `office.js`
  or beside `status.js`'s.
- The caching named under Constraints, if the measurement asks for it.

## Limits accepted

- Three terminals and Codex show less (above).
- The page shows state every 4 s: something that starts and ends between two polls is not
  seen, except notices, which are kept for 10 minutes.
- A lead that asks the user in plain text, without `AskUserQuestion`, does not raise `needs`.
- Right after a plugin update, the first `/crew:visualize` of a task replaces its older page
  server, and a status page open on that one needs its new link (the command).
- A working teammate with an open question keeps typing; the question shows through the lead
  standing by YOU, as the dashboard counts it.

## Appendix: the characters

A character is a 20 × 26 grid. The base figure below is 16 wide and 20 high and sits at
column 2, row 4 of the grid (the rows above are room for hats). A patch is
`[column, row, 'characters']`, relative to the base, written over it; a space in a patch
leaves the pixel as it is. Each character is one palette key; `.` is see-through. The page
draws a character at 1.6 times its grid size in the scene's units.

```js
// Shared palette. h/H: hair and its light; c/C: shirt and its shade; x/X: the prop's two tones.
const PAL = { o: '#1b1b2a', s: '#f6cfa6', e: '#1b1b2a', b: '#f29a8a', m: '#b5523d', w: '#ffffff',
  W: '#cfd8e3', p: '#2f3556', g: '#c9d1d9', G: '#30363d', l: '#bfe6ff', n: '#7d4f2a', r: '#e5534b' };

const HUMAN = [
  '....oooooooo....', '...ohhhhhhhho...', '..ohhHHhhhhhho..', '..ohhhhhhhhhho..', '..ohhhsssshhho..',
  '..ohssssssssho..', '..ossessssesso..', '..ossessssesso..', '..osbssssssbso..', '..ossssmmsssso..',
  '...osssssssso...', '....oooooooo....', '...occcccccco...', '..ocCccccccCco..', '..ocCccccccCco..',
  '..osCccccccCso..', '..ooppppppppoo..', '...opppoopppo...', '...opppoopppo...', '...oooo..oooo...',
];

const FOLK = {
  lead: { pal: { h: '#3b2a55', H: '#5d478a', c: '#a371f7', C: '#7d4fd6' }, patches: [
    [3, 4, 'hhhhhssssh'], [3, 5, 'hhsssssssh'], [3, 6, 'sGGGssGGGs'], [3, 7, 'sGeGGGGeGs'], [3, 8, 'sGGGssGGGs'],
    [6, 12, 'wrrw'], [7, 13, 'rr'], [7, 14, 'rr'], [7, 15, 'rr']] },
  engineer: { pal: { h: '#7a4b2a', H: '#a06a3c', c: '#58a6ff', C: '#2f7fd6', x: '#30363d', X: '#8b949e' }, patches: [
    [4, 1, 'xxxxxxxx'], [3, 2, 'x'], [12, 2, 'x'], [3, 3, 'x'], [12, 3, 'x'], [3, 4, 'x'], [12, 4, 'x'], [4, 4, 'hshhsshh'],
    [1, 4, 'oo'], [13, 4, 'oo'], [1, 5, 'oX'], [13, 5, 'Xo'], [1, 6, 'oX'], [13, 6, 'Xo'], [1, 7, 'oX'], [13, 7, 'Xo'],
    [1, 8, 'oX'], [13, 8, 'Xo'], [1, 9, 'oo'], [13, 9, 'oo'], [6, 13, 'w'], [9, 13, 'w'], [6, 14, 'w'], [9, 14, 'w'], [6, 15, 'CCCC']] },
  qa: { pal: { h: '#d9682f', H: '#f08c4a', c: '#3fb950', C: '#2a8a3b' }, patches: [
    [3, 4, 'hhhhsshhhh'], [14, 2, 'oo'], [13, 3, 'hHo'], [13, 4, 'hho'], [13, 5, 'oho'], [14, 6, 'oo'],
    [4, 12, 'wwwccwww'], [3, 13, 'wWwwccwwWw'], [3, 14, 'wWwwccwwWw'], [3, 15, 'sWwwccwwWs'], [4, 16, 'wwppppww'],
    [15, 9, 'gg'], [14, 10, 'gllg'], [14, 11, 'gllg'], [15, 12, 'gg'], [14, 12, 'n'], [14, 13, 'n'], [14, 14, 'n']] },
  you: { pal: { h: '#2a2a3a', H: '#4a4a60', c: '#f0883e', C: '#c96a22', x: '#39c5cf', X: '#1f8a94', N: '#c98a52' }, patches: [
    [7, -2, 'oo'], [6, -1, 'owwo'], [4, 1, 'xxxxxxxx'], [3, 2, 'xxxxxxxxxx'], [3, 3, 'XXXXXXXXXX'],
    // the coiled whip; N ('#c98a52', in this character's own palette) is the leather's light
    [-1, 11, 'ooo'], [-2, 12, 'onNno'], [-2, 13, 'onono'], [-2, 14, 'onNno'], [-1, 15, 'ono'], [0, 16, 'ono'], [1, 17, 'on']] },
};
```

A blink is the same character with its `e` pixels drawn in skin (`s`) for about 170 ms, every
few seconds.
