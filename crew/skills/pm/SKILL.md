---
name: pm
description: In the PM's own terminal (started with claude --agent crew:pm) - the plan of a crew task as a table, with what is done, working, pending and blocking. Reads only.
disable-model-invocation: true
---

Report where the crew task stands. $ARGUMENTS

A note above this text, starting `CREW PM`, names the task, its folder, its stage, where
each engineer and QA stands, the open plan changes and the files to read. Work only
from that note. If the note is missing, the plugin's hook did not run: tell the user
and stop.

1. If the note says to report nothing (this session is not the PM, no task was named,
   the task is not there): tell the user what it says and stop. If it says there is
   no `plan.md` yet: say that in one line and stop.
2. Read every file the note lists, as they are now, and once the file with the marking
   rules the note names. Those rules decide the state of each item; take a step count
   from the note, never from your own counting.
3. Give the report in the form below: the goal in one line, in the plan's words; the
   plan's items in the plan's order with the plan's numbers, grouped under each part
   when the plan has parts; then the four lines.
   - `Done`: how many items of how many, and which reviews and approvals the files carry.
   - `Working`: who the note calls working or building, on which item and step.
   - `Pending`: the items and runs still to come, and the open plan changes in the
     note's words.
   - `Blocking`: only what the files and the note show. A review that is owed, a
     question without an answer (its file, and what it says it blocks), a failed or
     blocked run, a seat that waits for another, a seat that is laid off, gone or not
     spawned. Write `none` when nothing holds the task up.
4. Stop there. Write no file, send no message, start no step and approve nothing.

The report has this form:

```
crew <task> · <stage>
Goal: <one line>

 #  Item                 Owner          State
 1  <item>               engineer-alex  done
 2  <item>               engineer-alex  in progress (step 5/7)
 3  <item>               qa-quinn       pending (QA)

Done      1 of 3 items · steps approved · cases approved
Working   engineer-alex on item 2, step 5
Pending   item 3 · the QA run
Blocking  qa-quinn waits for engineer-alex
```
