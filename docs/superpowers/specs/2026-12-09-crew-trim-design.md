# Crew: one status command; no layoff, rehire or PM

## Why

`/crew:report`, `/crew:status` and `/crew:brief` all answer the same question: where does
the task stand? Since the live report page (0.32.0), the PM session and the lead's
item-by-item list repeat what the page shows for free. The user also finds
`/crew:layoff` and `/crew:rehire` redundant.

## Decisions (the user's)

- **One `/crew:status`.** The hook gives the report page, which is the live address
  while the board runs, otherwise `report.html` with its scp line. The lead adds three
  lines from the files: the goal, what is done, and what is blocking or waiting on the
  user.
  - `/crew:report` and `/crew:brief` are removed.
- **`/crew:layoff` and `/crew:rehire` are removed:** both commands, their notes, the
  handoff request, and the handoff rules.
  - **An existing `layoffs.md` is still read.** A closed seat stays closed: the board
    shows "laid off", and continue and spawns skip it.
  - **Bringing a seat back:** add `<name>: back` to `layoffs.md`.
- **`/crew:pm` is removed:** `agents/pm.md`, `skills/pm`, `pmNote`, and the PM-only
  checks in the hook.

## Approaches

- **Keep which.** Chosen: one `/crew:status`, which keeps the name the user types.
  Rejected: `/crew:report` alone, which gives no summary in the terminal; and report plus
  brief, which still leaves two commands.
- **Old layoffs.** Chosen: still honour old files. Rejected: remove everything, which
  would respawn the engineers that builder-105 laid off.

## Not changed

- `/crew:standup`, the board, `report.js` and `node report.js <dir>`.
- `handoff-*.md` files, which still show in the report.
- The `handoff` kind in migrate.

## Version

0.33.0.
