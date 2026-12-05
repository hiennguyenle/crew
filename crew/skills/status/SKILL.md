---
name: status
description: The lead lists the plan's work items of this session's crew task, each done, in progress or pending. Reads only; asks no teammate.
disable-model-invocation: true
---

Report where the plan of this session's crew task stands. $ARGUMENTS

The user wants the whole plan, item by item, each completed or pending. It is given in
the lead's terminal. It only reads: you write no file, send no notice, start no step
and approve nothing. No teammate is asked; `/crew:standup` is the command for that.

A note above this text, starting `CREW STATUS`, names the task, its folder, its stage,
where each engineer and QA stands, the open plan changes and the files to read. Work
only from that note. If the note is missing, the plugin's hook did not run: tell the
user and stop.

1. If the note says to report nothing (this session is not the lead, holds no role, or
   another task was named): tell the user what it says and stop. If it says there is no
   `plan.md` yet: say that in one line and stop.
2. Read `plan.md` and every other file the note lists, as they are now. If `plan.md`
   names a file next to it as holding the plan, read that too. What you remember does
   not count.
3. List the plan's work items in the plan's order, with the plan's own numbers. If the
   plan does not number them, number them in order. If the plan has parts, group the
   items under each part, with its engineer.
4. Mark each item with one of these words:
   - `done`: a file shows it. Its steps in the checklist are ticked, or the checklist
     of its engineer carries `## Implementation done`. An item that is QA's to do is
     `done` only when `qa-report.md` starts with `Verdict: pass`.
   - `in progress`: some of its steps are ticked, or it holds the next unticked step
     of an engineer the note calls working. Add who, and the step count from the note.
     An item that an open plan change reworks, or that a failed run sent back to its
     engineer, is `in progress` too, whatever its old ticks say.
   - `pending`: everything else. Add the engineer or `QA` when the plan does not make
     it obvious. With `Verdict: fail` or `Verdict: blocked` in `qa-report.md`, QA's
     item is `pending`, with `(run failed)` or `(run blocked)`.
   - `unclear`: the files do not let you tell which steps belong to the item. Never
     guess `done`.
5. Under the items, list the open plan changes in the note's words. Then one closing
   line: `<n> of <m> done`, and where QA stands in the note's words.
6. If the task waits for the user (a question only they can answer, a blocked run),
   say so in one last line. A failed run goes back to its engineer, not to the user. A review that is yours to give
   is listed as yours. Do none of it because of this command.

The report has this form:

```
crew duo20 · building

 1  Lockfile            done
 2  Pin root folder     done
 3  CI uses npm ci      in progress (alex, step 3/8)
 4  Docs                pending
 5  Local check         pending
 6  CI green            pending (QA)

change 1  retry flag    steps approved

2 of 6 done · QA: cases approved
```
