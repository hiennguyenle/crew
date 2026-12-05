# Crew 0.21.0: see the progress

Date: 2026-12-05. Status: approved by the user on 2026-12-05.

## Intent

The user runs a crew and cannot tell whether the engineer or QA is working or idle, and
the lead shows nothing that lets them follow the task. Today the only ways to find out
are to read each pane, or to hold a `/crew:standup`, which interrupts every teammate.

They want to understand the progress at a glance. They chose two views of it: a live
board in a pane, and one line in the lead's status bar.

## Goals, non-goals, anti-goals

Goals:

- For every teammate: working or idle, since when, what it is on, and how far.
- For the task: which stage it is in, which plan changes are open, and who waits for whom.
- No model turn is spent and no teammate is interrupted to show any of it.
- It is right after a resume and after `/crew:continue`, because it is read from files.

Non-goals:

- A `/crew:status` command, and the lead narrating progress in its replies.
- Changing `/crew:standup`. It stays the way to get each role's own words.
- Progress inside one step ("60% of step 3"). A step is done or not.
- Working or idle in three-terminal mode. There the views show the stage only.
- Setting up the user's status bar from the plugin. The plugin ships the command; the
  user's settings get the one entry by hand (see "Status-bar line").

Anti-goals: a view that is wrong with confidence (shows "working" for a dead pane, or
"idle" with no way to know), and anything that needs the lead or a teammate to remember
to update it.

## What was probed (2026-12-05, Claude Code 2.1.336, teammates in tmux panes)

- Claude Code's team file `~/.claude/teams/session-<first 8 of the lead's session id>/config.json`
  has, per member, `isActive`. Seen live: `true` from the spawn through the first turn,
  `false` while a teammate is idle, `true` from the moment it is woken until its turn
  ends. It is not documented.
- A pane that is killed in the middle of a turn stays in the team file with
  `isActive: true` and its `tmuxPaneId`. So the flag alone would show a dead teammate as
  working for good.
- A teammate that waits for a permission or an answer keeps `isActive: true`. The
  dialog itself appears in the lead's pane.
- The hook event `TeammateIdle` runs in the teammate's own session when its turn ends.
  Its input carries `teammate_name` and `team_name` (`session-<first 8>`). Documented.
- In a teammate's session `SessionStart`, `PreToolUse`, `PostToolUse` and `Stop` run too.
  `UserPromptSubmit` does not run for a message from the lead or another teammate.
- The team's inbox files are emptied once read: they hold no history.
- The status bar (`statusLine`) is the user's own setting; a plugin cannot set it. Its
  command gets the session id and folder on stdin. It runs again when the session prints
  a new message, and on a timer only if the user sets `refreshInterval`.
- The user's status bar is `ccstatusline`, on this Mac and on builder-105. Tried with a
  scratch home: a widget of type `custom-command` runs our command and hands it the same
  JSON on stdin, session id included. On builder-105 the bar already refreshes every 10
  seconds; on this Mac it has no timer.
- Real checklists (the live runs, and a finished task of the user's) write steps as
  `- [ ]` boxes, and engineers tick them. QA's boxes are not ticked reliably.
- Not probed: `isActive` for in-process teammates.

## Approaches

Where the state comes from:

- **A. Read it (picked).** Stage and steps from the task files, which are already the
  record. Working or idle from `isActive`. "Idle since" from a time the plugin writes
  down on `TeammateIdle`. Nothing depends on a model remembering anything.
- B. Every role writes a `status.md` line when it changes step. It costs turns, and it is
  wrong the moment a role forgets, which is exactly when the user needs it.
- C. Stamp activity on every tool call in every session. Exact, but a hook process per
  tool call for all sessions on the machine, to learn what `isActive` already says.

Where it is shown (the user picked both):

- **A live board in a pane**, redrawn every 2 seconds.
- **One line in the lead's status bar.**
- Not picked: a `/crew:status` command only.

## Design

### One reader: `crew/hooks/status.js`

`status(dir, sessionId, env)` returns plain data; two functions render it. It changes
no task file.

For the task:

- Stage, from the same gates `/crew:continue` reads: `planning` (start not approved),
  `steps` (an engineer that owns a part has no approved checklist), `building`,
  `testing` (every part done, no QA verdict yet), then `passed`, `failed` or `blocked`
  from the first line of `qa-report.md`.
- Each open plan change: its number, its engineer and where it stands (the words
  `/crew:continue` uses today).

For each teammate the plan staffs (`staffed(dir)`):

- **State:** `working`, `idle` with the time it went idle, `not spawned` (not in the
  team file), `gone` (the team file lists it, but its pane no longer exists), or `?`
  when the team file has no `isActive` for it. No team file at all (three terminals, or
  after a resume before the first spawn): no state column.
  `gone` comes from one `tmux list-panes` call per redraw against the tmux server the
  teammates live in, compared with each member's `tmuxPaneId`. When that server cannot
  be asked, the flag is shown as it is.
- **Work:** its parts, by number and title.
- **Progress**, from its own checklist:
  - engineer: `no steps yet`, `steps written`, `steps rejected`, `building 3/5`, `done`.
    The fraction is ticked `- [x]` lines out of all box lines in its steps. A checklist
    without boxes shows plain `building`. No rule text changes for this.
  - QA: `no cases yet`, `cases written`, `cases approved`, then the verdict. `qa-tess`
    also shows `tests written`, the one marker only it writes. No fraction for QA.
- **Waits for:** only when the files and the state together say so.
  - `the lead's review`: an engineer that is idle and whose steps have no verdict after
    them. Not for QA: its checklist is a draft until the engineers' steps are approved,
    and no file says when it was sent for review.
  - `an answer`: its questions file has a question without an answer.
  - `engineer-alex`: QA, while that engineer's part is not done.

"Waits for the lead's review" and "waits for an answer" are the two cases where the user
or the lead is the one holding the team up. The board marks those rows.

### Idle since

`hooks.json` registers `TeammateIdle`. The hook finds the lead's role record from
`team_name` (a team lead's record whose session id starts with those 8 characters), and
writes the time into `<task folder>/idle/<teammate_name>`: one file per teammate, so no
two sessions write one file. A name that `nameRole` does not know, or a team that
belongs to no crew task, writes nothing. The hook prints nothing and exits 0 in every
case: for this event a refusal would keep the teammate working. `/crew:cleanup` removes the folder with the
task, as it removes everything else.

The time is shown only while `isActive` is false.

### The board

`node <plugin>/hooks/status.js --watch <task folder>` redraws every 2 seconds until it
is closed or the task folder is gone. It reads only; closing it stops nothing.

Which team it reads: the newest team-lead record that points at the task folder. After
`/crew:continue` that is the new lead; an older record's team file is not read.

```
crew duo20 · building                                   14:02:31

engineer-alex   ● working        part 1 slugify    building 3/5
engineer-ben    ○ idle 4m        part 2 clamp      done
qa-quinn        ○ idle 1m        parts 1, 2        cases approved · waits for engineer-alex

change 1        engineer-alex    steps approved, not done
```

Opening it: after the first spawn the plugin adds the board as one more pane in the tmux
window where the teammates' panes are. That is the lead's own window when the lead runs
inside tmux, and the teammates' own tmux session otherwise, which is the session the
cmux split already shows. So wherever the user watches the teammates, the board is
there. It is opened once per team, and the lead is told in one line (as `PANES:` does
today) so it can tell the user how to open it again.

With in-process teammates there is no pane: the lead is given the command for the user.

### The status-bar line

`node <plugin>/hooks/status.js --line` reads the status-bar JSON on stdin, finds the
role record of that session, and prints one line, or nothing when the session is not a
crew lead:

```
duo20 building · alex ● 3/5 · ben ○ done 13:58 · quinn ○ waits alex
```

- Names are shortened to the human name. An idle teammate shows the clock time it went
  idle, not a duration: without a timer the bar is redrawn only when the lead prints
  something, so a duration would go stale. That is still when most changes happen: the
  lead is woken each time a teammate stops.
- It is a complete status-bar command, and it also works as a custom command inside
  `ccstatusline`. The README says how to add it either way.
- The command the user configures must keep working after a plugin update. On a machine
  where the plugin is installed from a marketplace its folder carries the version, so
  the README gives a form that finds the newest one.

The plugin does not edit the user's status-bar settings. After the release I add the
entry on this Mac and on builder-105, if the user says so.

## Constraints

- No dependency. Node only, as the rest of the plugin.
- `status.js` never throws to the terminal: a missing or half-written file reads as "not
  there yet". The status-bar command prints nothing on any error.
- The `TeammateIdle` hook must stay silent and fast, like every hook of the plugin: it
  runs at the end of every turn of every teammate on the machine.
- The words for a checklist's state are the ones `/crew:continue` already prints, from
  one shared piece of code, so the two never disagree.
- The injected-note size limits are untouched: the one new line for the lead is short.

## Left to the builder

- Whether the board pane is a split in the teammates' window or a window of its own,
  decided by how Claude Code's layout treats an extra pane in a live run.
- The exact form of the README's status-bar command.
- Colours and symbols, within what a plain terminal shows.

## Checks before it ships

- `node --test crew/hooks/role-hook.test.js` passes, with tests for the reader on fixture
  folders: each stage, each progress word, each "waits for", the states from a team file,
  and a team file without `isActive`.
- One live team run: the board appears next to the teammates, a teammate flips between
  working and idle within a few seconds of doing so, the idle time is right, and the
  status-bar line shows in the lead's pane.

## Not covered

- A teammate that waits for a permission shows as `working`. The dialog is in the lead's
  pane, which is where the user answers it; the board does not repeat it.
- In-process teammates: `isActive` was not probed there. If it is absent the state shows `?`.
- `isActive` is not documented. If a later Claude Code drops it, the state column shows
  `?` and everything read from the task files still holds.

## Added on 2026-12-05: the lead closes the team when the task has passed

Asked by the user while this was being built: a teammate whose work is confirmed done
should be closed, to free memory on the host. Today nobody is ever closed: each engineer
and QA stays open as a Claude Code process of its own until the user closes its pane.

The user picked **when QA passes** over "each one when its part is done": nobody is
closed while a failed run could still send work back to it.

- **The rule.** Once the task has passed (`qa-report.md` says `Verdict: pass` and no
  plan change is open), the lead stops every engineer and QA, then gives the closing
  report. One `TaskStop` per teammate, with its name as `task_id`.
  Probed on 2.1.336: the teammate's session ends, its pane closes and it leaves the team
  file, within about 2 seconds.
- **Afterwards.** What the user asks for after the pass is a plan change, as today. The
  lead spawns only who the change names.
- **Coming back.** `/crew:continue` on a passed task tells the new lead to spawn nobody.
  Today it says to spawn every role that is not on the team.
- **The views.** A teammate that is off the team on a passed task reads `closed`, not
  `not spawned`.
- **The board ends by itself** once it has seen a teammate open and none is open any
  more. Otherwise its pane would keep the teammates' tmux server, and a process, alive
  after the team is closed. A later spawn opens a board again: the plugin opens one
  whenever the teammates' server shows no board pane for the task.
- **It is a rule, not a check.** No hook forces the close. A check at the end of the
  lead's turn could fire while QA is still finishing its own turn, and it would run at
  the end of every turn of every session on the machine. If a live run shows leads
  forgetting the rule, that check is the next step.

## As built (0.21.0), where it differs

- **Where the teammates' panes are asked.** Not through the lead's process: after a spawn the plugin writes the tmux server into `<task folder>/idle/.tmux-<lead session id>`, and the board and the line read it. So `gone` also works from another terminal and inside a status bar.
- **An engineer with an open plan change** shows the change, not `done`. An idle engineer whose change steps have no verdict waits for the lead's review. While a change is open after a verdict the stage is `change open`.
- **The line** shows the clock time for every idle teammate, also one that waits. A closed teammate reads `alex closed`.
- **No "waits for" on a working teammate.**
- **`--watch` takes the task folder**, not the task name, and ends by itself (see the section above).
- **Two spawns at the same moment** open one board: a half-minute mark file in `idle/` lets one hook through.
- **No bullet in `RULES.md` about the board.** It is for the user; the lead's skill texts carry the `BOARD:` line.
- **Seen live:** the board pane is a full-width split under the lead's window, and Claude Code's layout of the teammates' panes left it alone. So it stayed a split, not a window of its own.

