# Crew report: one HTML page per task

## Why

The board shows who is busy right now. It does not explain the task. On
support-slate-device the plan is 3,400 lines across 29 changes, and the checklists come
to about 1.5 MB across three engineers. Nobody can follow that from a terminal. The user
wants one page that answers three questions: what is the whole plan, what is each
change, and what has been done on it.

## Goals

- `node report.js <task dir>` writes `<task dir>/report.html` and prints its path, plus
  the `scp` line to copy it to the Mac.
- `/crew:report` in the lead runs that command and shows the same output.
- The page is a snapshot. Rebuild it to see newer state.
- The page stands alone: inline CSS, no script, no network, no dependency. It opens from
  a file on the Mac.
- It is laid out per change (the user's choice).

## Non-goals

- No live server and no auto refresh. The user chose a file copied with scp.
- No transcript reading beyond what `status()` already does for the board.
- No editing. It reads only.

## Anti-goals

- **A section silently left out.** A missing section is a failure even when the rest
  looks right, because the lead's reviews are the "what has been done" the user asked
  for. Every `## ` section of every task file appears exactly once on the page.
- **Agent text treated as HTML.** All file text is escaped.

## Approaches

These were settled with the user:

- **Delivery.** Chosen: a file in the task folder, copied with scp. Rejected: a live page
  through an ssh tunnel (a server to keep running), and building the page on the Mac
  (needs ssh and the plugin there, and has no board).
- **Layout.** Chosen: per change. Rejected: each file rendered in order, which always
  works but leaves the user to piece each change together.

## The page

1. **Header.** The task name, the time the page was built, and the `Start:` line of
   `plan.md`.
2. **Board.** The rows `status()` gives: name, state, change and progress, now, and
   waits for. It is built the same way as `--watch` (`current(dir, leadOf(dir))`).
3. **The plan before the changes.** Every section of `plan.md` before the first
   `## Change`: Intent, Decisions, Goals, Design and so on.
4. **One block per plan change** (`## Change N` in `plan.md`), in plan order:
   - A title line: the change's heading, its state and engineer from `stage()` in
     continue.js (the same data the board uses), and a count of ticked and open
     checkboxes in its steps.
   - Its text from `plan.md`. Plan sections that are not changes but come after one
     (`## Goal`, `## Result of Change 11`) stay with the change above them.
   - Then, in this order, collapsed with `<details>`, every section of the other task
     files that belongs to the change: the engineers' steps, the lead's and the
     principal's reviews and rulings, QA's cases, QA's report, questions and answers,
     and handoffs. Each one is labelled with its file and heading.
5. **Not tied to a change.** The sections that match no change, under their file, in
   file order. The standups, `layoffs.md` and any other `.md` in the folder (for
   example `fps-report.md`) go here too, collapsed.

## How a section finds its change

The real headings on builder-105 vary a lot: `## Review 3 by principal-engineer (Change
20, …)`, `## Lead review (Change 22): the patches, C22-0 …`, `## engineer-2, 2026-12-08
14:02 (from \`date\`): F-C22-1 …`, `## Question 4`. The rule:

1. A heading that names `Change N` or `Changes N, M` belongs to the first N named.
2. Otherwise, a heading with an id like `C20.2`, `C22-0` or `F-C22-1` belongs to change
   20 or 22. The pattern is `\bC(\d+)[.-]`, and it also matches inside `F-C22-1`.
3. Otherwise, the section takes the change of the section before it in the same file,
   and is marked "placed by position". The task files are appended in time order, so a
   dated review follows the steps it reviews.
4. A section before any matched section in its file goes to "Not tied to a change".
5. A number with no `## Change N` in the plan goes to "Not tied to a change" as well.

Each section is placed exactly once. A test checks that the page holds every heading of
the fixture's files.

## Rendering

A small markdown-to-HTML converter, inside report.js:

- **It handles:** headings, paragraphs, `-`, `*` and `1.` lists, `[ ]` and `[x]`
  checkboxes, fenced code, inline code, bold, and `|` tables, which are shown as
  preformatted text.
- **Escaping:** everything is escaped first.
- **Unknown markup** shows as plain text.

## Where it touches

- **New `crew/hooks/report.js`:**
  - `report(dir, { status, now }) -> string`, which builds the HTML.
  - `sections(text) -> [{heading, body}]`.
  - `place(files, planChanges)`, which runs the join.
  - The CLI.
- **New `crew/skills/report/SKILL.md`:** the lead runs the CLI and passes on its output.
  It writes no other file and sends no notice.
- **Tests** in `role-hook.test.js`:
  - Every heading appears once.
  - The joins: `Change N`, `C20.2`, `F-C22-1`, placed by position, and nothing before
    the first match.
  - `<script>` in the plan comes out escaped.
  - A folder with only `plan.md` works.
  - The CLI writes the file.
- **Docs and version:** a README line and the file list, and version 0.31.0.
- **report.html does no harm in the task folder.** migrate reads only `.md`, cleanup
  removes the whole folder, and the board redraws on a timer, not on file changes.

## Left to the builder

The CSS, and the exact wording of labels. On the real task the page will be about 2.5 MB
of HTML. That is acceptable for a browser, and the per-section `<details>` keeps it
readable.
