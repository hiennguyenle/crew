---
name: status
description: Where this session's crew task stands - the report page (a live link to open in the browser, or report.html) and a three-line summary from the lead - goal, done, blocking. Reads only; asks no teammate.
disable-model-invocation: true
---

Say where this session's crew task stands. $ARGUMENTS

The plugin's hook has already done the reading the page needs. A note above this text,
starting `CREW STATUS`, names the task, its folder and its stage, where each engineer and
QA stands, the open plan changes and the files to read. Under `Report page:` it gives
either a link to the live report (`report http://localhost:<port>/?k=<key>`; an older
board gives `localhost` with an `ssh -L` line), or the `report.html` it just wrote with
its `scp` line. The link opens in the browser as it is: give it whole, key included. Work only from that note. If the note is missing, the
plugin's hook did not run: tell the user and stop.

You write no file, send no notice, start no step and approve nothing. No teammate is
asked; `/crew:standup` is the command for that.

1. If the note says to report nothing (this session is not the lead, holds no role, or
   another task was named), tell the user what it says and stop. If it says there is no
   `plan.md` yet, say that in one line and stop.
2. Give the lines under `Report page:` first, unchanged. The page holds the whole plan,
   change by change, so do not list the items here.
3. Read `plan.md` up to its first `## Change` heading, as it is now. What you remember
   does not count.
4. Then three lines:
   - **Goal**: one or two sentences from the plan: what the task is for.
   - **Done**: the stage, and from the note's `Changes:` line how many plan changes are
     done out of how many (the total less the open ones). QA's part is done only when
     `qa-report.md` starts with `Verdict: pass`. Never guess done.
   - **Blocking**: whoever the note says waits for whom, with the open change if there
     is one. Put anything only the user can answer first. If nothing waits, say so.

The answer has this form:

```
report http://localhost:8765/?k=3f9c1a0b7d2e4f6a8b9c0d1e2f3a4b5c
Open the link in the browser; the page reloads by itself when a task file changes. From another machine, forward the port first (ssh -L 8765:127.0.0.1:8765 builder-105; an editor's port forwarding, like VS Code Remote's, does it by itself).

Goal: Slate as a supported device in cardinal and west device.
Done: building · 14 of 29 changes done · QA: cases approved
Blocking: engineer-alex waits for your answer on change 26; QA waits for engineer-alex.
```
