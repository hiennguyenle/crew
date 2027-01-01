# The dashboard and the office

The two live pages of a task. Back to the [README](../../README.md).

## The dashboard

The dashboard shows the whole task at a glance, live: type `/crew:status` in the lead's
terminal for its link.

```
 battery-fix · CHANGE OPEN            ▓▓▓░░░░░ 9 of 32 done        ⚠ 1 needs you  Plan  ◐
 engineer-alex ○ idle 4m     engineer-ben ● working   qa-quinn ⏳ running 3m
 ┌ Backlog ───────┐ ┌ In progress ───┐ ┌ Blocked ──────────────┐ ┌ In review ─────┐ ┌ Done ──────────┐
 │ Change 32      │ │ Change 30      │ │ Change 29             │ │ Change 27      │ │ Change 28    ✓ │
 │ Soak report    │ │ Overlay        │ │ Flash proto1  2/4     │ │ Logs           │ │ Part 1       ✓ │
 │ TO PLAN        │ │ BUILDING 3/5   │ │ ⛔ engineer-alex waits │ │ QA TESTING     │ │ + 25 more done │
 │                │ │                │ │    for your answer    │ │                │ │                │
 └────────────────┘ └────────────────┘ └───────────────────────┘ └────────────────┘ └────────────────┘
```

- **The goal** stands under the header: its sentence, each "Done when" item with a tick
  once it is proven, and how many ideas wait in the Later list.
- **Cards.** Every `## Part N` and `## Change N` of the plan is a card (a plan with no
  parts has one card, "The plan", for its first build). The column comes from the task
  files:

  | Column | Pill | When |
  |---|---|---|
  | Backlog | to plan | no steps yet |
  | In progress | steps review / steps rejected | steps written, not approved |
  | In progress | building | steps approved, not done; the ticked steps show |
  | In progress | QA failed / QA blocked | a part whose QA run failed or was blocked |
  | In review | QA testing | the engineer marked it done; QA has not passed it |
  | Blocked | its own | it waits: see below |
  | Done | done | done and passed by QA, or `QA: not needed` |

- **Blocked.** A card goes to Blocked while it waits, and says what for:
  - ⛔ red: its engineer (or, for a card in review, its QA) waits for your answer.
    Open the card to read the question, its options and what it blocks. The lead asks
    you about it in its terminal: answer there, and the lead writes the answer down and
    tells the teammate.
  - ⏸ amber: its engineer waits for the lead's review of its steps.
  - ⏳ grey: a change not started while its engineer still builds an earlier card ("waits
    for Part 1"). An engineer builds its parts first, then its changes in number order;
    a card with QA leaves it free. Engineers never wait on each other, so this is the only
    card that waits on another card.

  Once the wait ends, the card goes back to its column. "⚠ needs you" in the header
  opens the first card that waits for you.
- **Team.** One tile per teammate: a green pulsing dot while it works, violet while a job
  it started runs, grey while idle, with what it does now. A tile that waits for you is
  red.
- **A card, opened.** A click opens it over the board: its details (engineer, QA, files,
  steps ticked), its text from the plan, and every section of the task files about it,
  folded (the steps, the reviews, QA's cases and results, questions and answers). Esc
  or a click outside closes it. A link ending in `#change-33` opens that card.
- **Plan** opens the plan's text before its first part or change, and **Notes** the
  sections that belong to no card. ◐ switches light and dark; it starts from your
  system's setting.
- **Live.** Every 4 seconds the page asks the server for the board and redraws only what
  changed: a card that moves slides to its new column, the progress bar grows. An open
  card stays open, where you scrolled it.

A section of a task file belongs to the change its heading names (`Change 20`), or
whose id it carries (`C22-0`, `F-C22-1`); a section with neither goes with the section
before it in its file and says "placed by position". An engineer's own sections tied
to no change go to its first part. Every section of every file is on the page once.

**A snapshot.** With `CREW_REPORT=file`, or from any shell:

```
node <plugin folder>/hooks/report.js <task folder>
```

It writes `report.html` in the task folder and prints how to copy it to your machine
(`scp <host>:<task folder>/report.html .`). It is the same dashboard, frozen: it needs
nothing but a browser, and asks no server. Run the command again for newer state.

**Live, a link to click.** `/crew:status` gives a link to the live page, like this:

```
report http://localhost:8765/?k=3f9c1a…
```

Open it in the browser. When the task runs on another machine, forward the port first:
`ssh -L 8765:127.0.0.1:8765 buildhost` on your Mac (`/crew:status` prints that line
with the right port), or let your editor's port forwarding do it, like VS Code Remote's.
`/crew:status` starts the server in the background
(`node <plugin folder>/hooks/status.js --serve <task folder>`), on port 8765 or the next
free one up to 8784, and it stops after 30 minutes with no page open. Type
`/crew:status` again for a new link. A board you run by hand serves the page too.

The server listens only on `127.0.0.1`, and it is also guarded by the key in the link
(`?k=…`, 32 random hex characters), because anyone logged in on that machine can reach
its ports. A request without the key gets nothing, and the page's reloads keep the key
from the link. The key is new each time a server starts, and it is kept in
`idle/report.json`, which only you can read. To have `/crew:status` start no server, set
`CREW_REPORT=file`: `/crew:status` then writes `report.html` and gives the `scp` line.

## The office

The same task as a small pixel-art office, to keep open in a tab and glance at. Type
`/crew:visualize` in the lead's terminal (`$crew visualize` in Codex):

```
office http://localhost:8765/office?k=3f9c1a…
```

It is served by the dashboard's own server, with the same key and the same `ssh -L` line
for a task on another machine, and each of the two pages has a button to the other. The
page asks for the task's state every 4 seconds. It costs no model turn, writes nothing and
sends nothing to the team.

Nobody in the room acts at random. Every place and pose comes from the task files and from
what the sessions last did:

| You see | It means |
|---|---|
| Somebody bobs at the desk, the screen flickers | It works right now. The label under the name is its real progress. |
| Somebody sits still at the desk | It is idle, or done with its part. |
| Somebody stands at the coffee corner | It waits for somebody else. The label at its desk says for whom. |
| A `?` beside a head | It asked a question that only you can answer. |
| The lead stands next to YOU with a `!` | An answer is needed from you. The tab's title counts who waits for your answer, like `(1) battery-fix: crew office`, so you notice it from another tab. |
| A sheet lies in front of the lead | A checklist waits for the lead's review. |
| Somebody walks over to a colleague and a bubble shows | A notice was just sent. The bubble holds its real one-line text. |
| An empty desk with a dark screen | That teammate is laid off, gone, or not started yet. |
| A card flies | A part or a change of the plan moved: from the NEXT stack by the lead to an engineer's desk, on to QA's desk, and into the DONE box when it passed. |
| A tick blinks on the wall | An item of the goal's "Done when" list was just reached. |
| The lights dim, everybody sleeps | The task is paused. |
| Confetti, everybody jumps | The lead closed the task. |

Under the room, one line says in words the last thing that happened.

**The whip.** You are in the room too, at the front, with a leather whip. Click anybody (or
move to it with Tab and press Enter): you walk over and crack the whip, and the one you hit
jumps and hurries for a few seconds. It is a joke of the page alone. Nothing is sent to the
team, and the labels keep saying what the task files say.

What to know:

- **Three terminals show less.** Without a team there are no session records to read: nobody
  types or walks over to a colleague. The cards, the goal, the questions, the pause and the
  close still show. **Codex** shows who works and who waits, but no notices.
- **`CREW_REPORT=file`** keeps pages off the network, so there is no office with it.
- **Right after an update of the plugin**, the first `/crew:visualize` of a task replaces a
  page server that an older version started. A dashboard that was open on that one needs its
  new link from `/crew:status`.
- With "reduce motion" set in the system, nobody walks or jumps: places switch at once, and
  the bubbles and the line of text still show.
