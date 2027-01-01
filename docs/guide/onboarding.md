# Onboarding

Bringing a task that runs in plain sessions into Crew. Back to the [README](../../README.md).

## Onboarding a task from plain sessions

**The use case.** You have been working on a task in plain Claude Code sessions: one
session that steers, another that writes the code, maybe a third that tests. Now you
want crew's flow for the rest of it (an approved plan, checklists, reviews, a QA verdict)
without starting over. `/crew:onboard` and the role commands bring a running task
under crew. The session that steered becomes the lead, and it keeps its memory.

### Pick a way

| You want | Way | Terminals |
|---|---|---|
| One terminal; the old builder and tester hand over in a file and fresh teammates take over | [A. Fresh teammates](#a-fresh-teammates) | one, with panes (team mode) |
| The old builder and tester keep working, with everything they know | [B. Keep the sessions](#b-keep-the-sessions) | three, as they are |
| As B, and the lead can see and nudge them | [C. Keep them, in tmux](#c-keep-them-in-tmux) | one tmux window |
| The task already runs under crew, as a team, and one more session crew doesn't know worked on it | [D. One more session on a running team](#d-one-more-session-on-a-running-team) | team mode |

Pick A when the old sessions are tired: they've been compacted many times, or they
drifted. Pick B or C when what they remember is worth keeping, such as a tricky build,
a half-finished change, or a test setup only they know.

### A. Fresh teammates

In the session that steered, type:

```
/crew:onboard sdk-release
```

1. The lead names the session that built (it becomes the engineer) and the one that
   tested or used the product (QA), and asks you to confirm.
2. It sends each a request. Each finishes the edit in hand, writes
   `before-crew-<role>.md` in the task folder (what is done, what is open, how it
   builds and releases, what a new session must know) and replies. If a session doesn't
   reply, you paste the same text into it.
3. The lead writes `plan.md` from its memory and those files, with a section
   `## Before crew` for what was already done. You approve the start, as for any task.
4. You close the old terminals and tell the lead. It spawns a fresh engineer and a
   fresh QA, each pointed at its file.

The old sessions' memory survives only in those files: read them before you close a
terminal if the work is delicate. If the lead says it can't make a team, close it,
start Claude Code again, resume the session, and type the command again. It keeps its
memory.

### B. Keep the sessions

Don't use `/crew:onboard`. Type one role command in each existing session:

```
/crew:lead sdk-release        # in the session that steered
/crew:engineer sdk-release    # in the session that built
/crew:qa sdk-release          # in the session that tested or used the product
```

1. Each session joins (its line goes into `sessions.md`) and keeps its memory. Nobody
   writes a handover file, and no terminal is closed.
2. The lead writes `plan.md` with `## Before crew`. It may ask the engineer and QA, by
   notice, what they did.
3. You approve the start. Until then, a session that was building finishes the edit in
   hand and waits.
4. Each first checklist starts with that session's own earlier work, ticked and marked
   `(before crew)`, then the open work.

From then on it's an ordinary three-terminal task.

### C. Keep them, in tmux

The same as B, except that the lead brings the old sessions into panes beside its own.
You work in one window, and the lead can see whether they are working, stuck, or
waiting for you.

1. **Put the lead in tmux.** In the steering session, run `/usage` and copy the session
   id from its Status tab. Quit that session, then run:

   ```
   tmux new -As crew
   claude --resume <lead session id>
   ```

   It comes back with its memory. Type `/crew:lead sdk-release`. Its note now has a
   `PANES:` block.
2. **Collect the others' ids.** In the builder's terminal and the tester's terminal,
   run `/usage` and copy each session id. Tell the lead which is which, for example:
   "engineer is 0f1e2d3c-…, QA is 9a8b7c6d-…".
3. **Close those terminals.** Quit Claude Code in both. A session must never run in two
   places.
4. **The lead reopens them.** It opens each session in a pane to the right of its own,
   with `--resume <id>`, so each keeps its memory. A session that had already joined
   rejoins by itself. For one that hadn't, the lead types its role command into the pane.
5. Plan, approval and checklists then go as in B.

What the lead can do with the panes:

- **Watch:** it reads a pane's last lines to see what the role is doing.
- **Nudge:** it types one short line, such as "read the task folder and carry on", but
  only into an empty input line. Crew notices still go by message, as always.
- **Never answer for you.** A permission prompt, a choice or a yes/no in a pane is
  yours. The lead won't type into it, and tells you which pane is asking what. To
  answer, move to that pane (`Ctrl-b` then an arrow key, or a click if tmux mouse mode
  is on) and answer there. If
  you start typing in a pane yourself, the lead won't type over your draft.

The lead must run inside tmux for this. If its note has no `PANES:` block, it isn't
in tmux.

### D. One more session on a running team

The lead, engineer and QA already run as a team. You opened another terminal to try
something, crew doesn't know that session, and now its work should be part of the task.
An outside session can't join a team (Claude Code lets only the lead spawn teammates),
so its work comes on as one more engineer, starting from a handover file. In the team
lead, type the onboard command again:

```
/crew:onboard sdk-release
```

1. The lead picks the next free extra engineer, `engineer-ben` (then `engineer-cara`
   and so on, up to five engineers), and asks you to confirm which session it is.
2. It sends that session a request. The session finishes the edit in hand, writes
   `before-crew-engineer-ben.md` (what it did, what is open, how it builds, what a new
   session must know) and replies. If it doesn't reply, you paste the same text into it.
3. The lead records a plan change for that work, with `Engineer: engineer-ben` and the
   files it covers. The change shares no file with work another engineer still has open.
   You agree to it as to any plan change.
4. You close that session's terminal and tell the lead. It spawns `engineer-ben`, which
   reads the file first and marks that work `(before crew)` in its checklist. QA tests
   it with the rest.

**Or start it from the outside session.** Type the same command there:

```
/crew:onboard sdk-release      # in the session crew doesn't know yet
```

Crew sees that the task already runs as a team and finds its lead by the name it has now
(`sdk-release-lead`, or whatever you renamed it to). If the session list doesn't show
that name, the outside session asks you for the lead's session id: in the lead's
terminal, run `/usage` and copy it from the Status tab. Crew checks that it is this
task's running lead and the session carries on. The outside session writes its own handover file and sends the
lead an onboard request. In the lead you see it arrive; type `/crew:onboard sdk-release`
there to confirm, and steps 3 and 4 follow. The outside session needs no agent teams
setting of its own.

Why not join directly? A running session can't be added to a team: Claude Code only
puts sessions the lead spawned itself on it. To keep that session itself, with its
memory, it would have to take a seat the team already has: run the task in three
terminals instead (B or C).

### What to know, whichever way

- **Old work is taken as it is.** The base commit is the commit at onboarding. Earlier
  work is listed in the plan and in the first checklists, marked `(before crew)`, and
  is not reviewed again. QA still tests the whole product.
- **More than one repo.** When the tests live in a different repo from the product (an
  application built on an SDK, for example), the plan lists that repo under `## Repos`,
  with how the tests get the product build. If that needs a commit, a tag or a publish,
  the lead asks you who does it.
- **An engineer that depends on another engineer** doesn't exist in crew. A session
  that consumes what another builds becomes QA, or its work goes into a task of its own.
