# Crew 0.23.0: `/crew:status` and `/crew:brief`

Date: 2026-12-05. Status: approved by the user on 2026-12-05.

## Intent

The user wants to ask the lead two things at any moment, without interrupting anybody:

- **Where does the plan stand?** The whole plan, item by item, each completed or pending.
- **What is this task for?** Its goal, what is expected when it is completed, and a short
  version of where it stands.

The board and the status-bar line (0.21.0) show who is working and how far each
checklist is. They do not show the plan's own items, and they say nothing about the goal.
`/crew:standup` gives each role's own words, but it interrupts every teammate.

This reverses a non-goal of the 0.21.0 design ("a `/crew:status` command, and the lead
narrating progress in its replies"). The user asked for it on 2026-12-05.

## Goals, non-goals, anti-goals

Goals:

- `/crew:status`: every work item of `plan.md`, in the plan's order and with the plan's
  own numbers, each marked `done`, `in progress` or `pending`; then the open plan
  changes; then one closing line (how many done, where QA stands).
- `/crew:brief`: the task's goal, what is expected when it is completed, then the short
  version of the status (stage, how many items done, what comes next, what is needed
  from the user).
- Both work on every task, also one planned before this version.
- Both only read. No notice to a teammate, no file written, no step started, nothing
  approved.

Non-goals:

- A fixed numbering or fixed `Goal:` lines in `plan.md` (the user picked "the lead maps"
  and "the lead summarises").
- Showing plan items on the board or in the status-bar line.
- Running either command for another task than the session's own, or from a session
  that is not the lead.
- Changing `/crew:standup`.

Anti-goal: an item reported `done` that no file shows as done.

## Decided by the user (2026-12-05)

- **What a row is:** a work item of `plan.md` as the lead wrote it. The lead marks it by
  reading the checklists, the change markers and QA's verdict.
- **Where the goal comes from:** the lead sums up `plan.md` as written.
- **Names:** `/crew:status` and `/crew:brief`.

## Approaches

- **A. Hook note plus skill text (picked, my call).** As `/crew:standup` works: on the
  command the plugin's hook puts a note in front of the skill text with the facts code
  can know (task, task folder, stage, each teammate's progress words, open changes, the
  files to read). The skill text tells the lead how to map the plan's items onto them.
  The facts come from `status()` in `status.js`, the code behind the board, so the
  command and the board use the same words.
- B. Skill text only. Less code. But the lead would work out the stage by itself and
  could word it differently from the board, and "lead only" would rest on the model
  noticing its role.
- C. Printed by code with no model turn. Code cannot tell which plan item a checklist
  step belongs to, so it cannot give what the user picked.

## Design

### The note

`role-hook.js` handles `/crew:status` and `/crew:brief` in `UserPromptSubmit`, next to
`/crew:standup`, with one shared function. The note starts `CREW STATUS` or `CREW BRIEF`.

- **No role, or not the lead, or another task named:** the note says to report nothing
  and to tell the user to type the command in the lead's terminal of the task. Same
  wording pattern as the standup note.
- **The lead:** the task and its folder; the stage word; one line per teammate the plan
  staffs (its parts, its progress words, whom it waits for, and its state when a team
  file exists); each open change with where it stands; the full paths of `plan.md`, the
  checklists and `qa-report.md` that exist. When there is no `plan.md` yet, the note says
  so.

The note is a few hundred characters; the 10,000-character limit is far away.

### `/crew:status` (skill text)

1. No lead note: tell the user what the note says and stop.
2. Read `plan.md` and the files the note lists, as they are now. Memory does not count.
3. List the plan's work items in the plan's order. Use the plan's own numbers; when the
   plan does not number them, number them in order. With parts, group the items under
   each part.
4. Mark each item:
   - `done`: a file shows it. Its steps are ticked, or its engineer's checklist carries
     `## Implementation done`; for an item that is QA's, the verdict is in
     `qa-report.md`.
   - `in progress`: some of its steps are ticked, or it is the next unticked step of an
     engineer the note calls working. Add who and the step count.
   - `pending`: everything else. Add `(QA)` or the engineer when it is not obvious.
   - `unclear`: the files do not let you tell. Never guess `done`.
5. Then the open changes, in the note's words. Then one line: `<n> of <m> done`, and
   where QA stands.
6. Write no file, send no notice, start no step, approve nothing.

What the user sees:

```
crew duo20 · building

 1  Lockfile            done
 2  Pin root folder     done
 3  CI uses npm ci      in progress (alex, step 3/8)
 4  Docs                pending
 5  Local check         pending
 6  CI green            pending (QA)

change 1  retry flag    steps approved, not done

2 of 6 done · QA: cases approved, not run
```

Before a plan exists the report is one line: no plan yet, the task is in planning.

### `/crew:brief` (skill text)

1. As step 1 and 2 above.
2. **Goal:** two or three sentences from `plan.md`: what the task is for.
3. **Done when:** what the plan says is expected at the end (its acceptance or "done"
   section, its scope limits when they matter), in a few lines. When the plan does not
   say, say so; do not invent one.
4. **Where it stands:** the stage from the note, `<n> of <m>` plan items done (counted as
   `/crew:status` counts them), what comes next, and what is needed from the user, if
   anything.
5. Write no file, send no notice, start no step, approve nothing.

What the user sees:

```
crew duo20 · building

Goal: close the roadmap item "run npm install, commit the lockfile, CI green".
Done when: package-lock.json is committed, CI uses npm ci, and the run on the new
commit is green.
Where it stands: 2 of 6 plan items done. Next: alex finishes the CI change, then QA
runs its cases. Nothing is needed from you.
```

### Everything else the change reaches

- Two skill folders, `crew/skills/status/` and `crew/skills/brief/`, with
  `disable-model-invocation: true` as every crew command.
- `COMMANDS` in `role-hook.js` gets both names.
- README: the two commands in the command list, with the difference to `/crew:standup`
  (reads only, interrupts nobody) and to the board (shows the plan's items and the goal).
- `RULES.md`: nothing. No other role does anything for these commands.
- Version 0.23.0; an entry in `docs/workflow-build-ledger.md`.

## Constraints

- No dependency, Node only.
- The hook stays silent and fast for every other prompt: the two commands are matched
  by one regular expression before any file is read.
- The progress words are the ones `status()` already returns. No second wording.

## Left to the builder

- The exact wording of the note and of the two skill texts.
- Whether the note for both commands is one text with a different first word, or two.

## Checks before it ships

- `node --test crew/hooks/role-hook.test.js` passes, with tests for the note: the lead of
  a team, the lead in three terminals, a non-lead, no role, another task named, no
  `plan.md` yet, an open change; and that the skill texts and the README say what this
  design says.
- One short live run on a cheap model: a lead with a plan and a half-ticked checklist
  answers `/crew:status` and `/crew:brief`, marks nothing `done` that no file shows, and
  sends nobody a message.

## Not covered

- The mapping from plan item to checklist step is the lead's reading. A plan whose items
  and steps do not line up gives `unclear` rows, not exact ones.
- Each command costs one turn of the lead. While the lead is in a turn, the command
  waits for it, as any prompt does.

## As built (0.23.0), where it differs

- **No parts in a teammate's line of the note.** A part's title is text of `plan.md` that no code checks; the lead reads the parts in `plan.md` itself.
- **The files to read** are the ones the stage is read from: `plan.md`, the checklist of each role the plan staffs, `qa-report.md`. A file that merely sits in the folder is never listed.
- **A QA item is `done` only with `Verdict: pass`.** After a failed or blocked run it is `pending`, and an item that a failed run or an open plan change sent back is `in progress`. The first wording ("the verdict is in `qa-report.md`") would have counted a failed run as done.
- **A task folder that is gone** gets its own note, not "in planning".
- **A lead in three terminals gets no working or idle state.** Seen live: Claude Code keeps a team file for every session, with the lead alone in it, which read as `not spawned`. The status-bar line of such a lead shows the stage only.
