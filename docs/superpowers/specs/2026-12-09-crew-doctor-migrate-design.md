# Crew: the doctor converts the task too

## Why

The user wants one command that leaves everything compatible with the plugin: when
`/crew:doctor` passes, both the machine and the task are current. Today that takes two
commands, `/crew:doctor` for the machine and `/crew:migrate` for the task. On top of
that, migrate refuses any task folder that holds a link, which blocks the real task on
builder-105 (16 links).

## Decisions (the user's)

- **`/crew:doctor` checks the machine in any session**, as it does now.
- **In a lead's terminal it also checks that lead's task:** old place, old names, stale
  role records, and links.
- **When something is old, the doctor runs the conversion:** pause and stop the
  teammates, convert, spawn them again. This is the flow `/crew:migrate` runs today.
- **"Passed" means the machine and this task are current.**
- **`/crew:migrate` is removed.**
- **Links are copied as links.** The target is never read or copied, and a relative link
  keeps its exact text.

## The note and the skill

- **The note** (`CREW DOCTOR`):
  - The machine checks, as now.
  - Then, for a lead, a `Task:` part. It is either `Task <name>: current`, or the
    migrate note's lines: what is old, the pause notices and the exact command.
  - Then one last line: `PASSED: …` when nothing is marked `TO SET UP`, `FOR THE USER`
    or old in the task. Otherwise, what is left.
- **The skill, in order:**
  1. Show all the checks.
  2. If the task is old: ask once, then pause, stop, convert and respawn, as the migrate
     skill says today.
  3. Then the settings fix, which needs a restart, so it comes last.
  4. If anything was changed, tell the user to run `/crew:doctor` again until it says
     `PASSED`.

## Links

- `stage()` copies with `verbatimSymlinks: true`.
- `verify()` accepts a link when the copy is a link with the same `readlink` text.
- `look()` no longer refuses a folder that holds links.
- A task folder that is itself a link is still refused: it is not the plugin's to move.

## Also

- `/crew migrate` (with a space) joins the list of removed commands. Its message points
  to `/crew:doctor`.
- The resume note's "OLD PLACE" line, RULES ("Migrate"), the README (the command table,
  "Bringing an old task up to date", the pane-commands line) and the doctor's own
  sections now point to `/crew:doctor`.

## Version

0.34.0.
