---
name: brief
description: The lead sums up this session's crew task - its goal, what is expected when it is completed, and where it stands. Reads only; asks no teammate.
disable-model-invocation: true
---

Brief the user on this session's crew task. $ARGUMENTS

The user wants to know what the task is for, what is expected when it is completed,
and in short where it stands. It is given in the lead's terminal. It only reads: you
write no file, send no notice, start no step and approve nothing. No teammate is asked.

A note above this text, starting `CREW BRIEF`, names the task, its folder, its stage,
where each engineer and QA stands, the open plan changes and the files to read. Work
only from that note. If the note is missing, the plugin's hook did not run: tell the
user and stop.

1. If the note says to report nothing (this session is not the lead, holds no role, or
   another task was named): tell the user what it says and stop. If it says there is no
   `plan.md` yet: say that in one line and stop.
2. Read `plan.md` and every other file the note lists, as they are now. If `plan.md`
   names a file next to it as holding the plan, read that too. What you remember does
   not count.
3. **Goal:** two or three sentences from `plan.md`: what the task is for.
4. **Done when:** what the plan says is expected at the end, in a few lines: its
   acceptance or "done" section, and its scope limits when they matter. If the plan
   does not say, say that it does not. Do not invent one.
5. **Where it stands:** the stage from the note; how many of the plan's work items are
   done, counted as `/crew:status` counts them (an item is done only when a file shows
   it: ticked steps, `## Implementation done`, `Verdict: pass` in `qa-report.md`; a
   failed or blocked run is not done); what comes next; and
   what is needed from the user, or that nothing is.

Keep it short: the item-by-item list is `/crew:status`. The brief has this form:

```
crew duo20 · building

Goal: close the roadmap item "run npm install, commit the lockfile, CI green".
Done when: package-lock.json is committed, CI uses npm ci, and the run on the new
commit is green.
Where it stands: 2 of 6 plan items done. Next: alex finishes the CI change, then QA
runs its cases. Nothing is needed from you.
```
