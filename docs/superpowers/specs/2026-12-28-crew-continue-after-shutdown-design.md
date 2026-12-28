# Crew 2.2.0: the crew comes back after the host went down

Date: 2026-12-28. Status: for the user's approval.

## Why

A host can go down without warning: a power cut, a crash, a forced restart. Every
Claude Code process dies at once, and no hook runs. When the host is back, the user must
be able to bring the task back with `/crew:continue`, and must be told what to type.

The user asked for two things:

1. `/crew:continue` handles the case that the host shut down by accident.
2. The terminal says how to resume: `claude --resume <id>`, then `/crew:continue <task>`.

Nothing went wrong on a real host yet. The user wants Crew safe before it happens.

## What was seen (Crew 2.1.0, Claude Code 2.1.358, macOS)

A scratch team was hard-killed in the middle of its build (`kill -9` on the lead and both
pane teammates, then the tmux server), which stands in for the shutdown.

- **Resume, then continue, works.** After `claude --resume <id>` and `/crew:continue`
  the lead spawned both teammates again. Claude Code resets the team file at a resume.
  The new engineer looked at the disk on its own and kept the two files the killed one
  had finished; no text of Crew tells it to.
- **A new session takes the task and asks first**, as long as the old lead's process
  number is dead (asked of the real hook by hand).
- **The defect.** `runningIds()` in `continue.js` calls a session "running" when the
  process number in `<config>/sessions/<pid>.json` is alive. After a restart that number
  can belong to another program. Then `/crew:continue <task>` and `/crew <task>` refuse:
  "led by another session that is running now ... close that terminal", for a terminal
  that no longer exists. Claude Code sweeps a stale session file at its next start only
  when the number is dead; one whose number is alive stays (checked with a made-up
  record). The same test is behind the pause of a pane teammate, the hand-over checks,
  the note for a session open twice (`twinNote`, which has its own copy of the test) and
  `takeover`, which stops the process it is given. Codex's `store.js` tests its owner
  record and its lock the same way.
- **A hook at exit can print one line**, only through its error stream with exit code 2.
  Claude Code puts `SessionEnd hook [<the command>] failed:` in front of it. Standard
  output, JSON output and the terminal device show nothing. The hook has 1.5 s, shared
  with every other exit hook, and a plugin cannot raise that. It fires for `/exit`, for
  Ctrl+C twice and for Ctrl+D twice (reason `prompt_input_exit`), and also on `/clear`.
- **Claude Code itself prints** `Resume this session with: claude --resume <id>` at a
  normal exit, and nothing about `/crew:continue`.
- **A hook at a session's start can show one line** without a model turn: `systemMessage`
  shows as `SessionStart:startup says: ...`.

## Goals

- After a restart of the host, `/crew:continue <task>` in a new session is never refused
  because of a process number that now belongs to another program.
- A resumed lead is never told that it is open twice because of such a number, and
  `takeover` never stops a process that is not this session's own.
- At a normal exit, a lead with an unfinished task sees how to bring the crew back.
- At the next start of Claude Code in a repo whose task has no lead running, the user
  sees the same.
- A teammate that joins a task with work already on disk looks at it before its first
  open step.

## Not goals

- Repairing files that the power cut damaged. An empty `plan.md` reads as "start not
  approved", an empty checklist as "not reviewed". Crew says where the files stand.
- A git lock file left by a cut-off git command.
- The two lines for Codex leads (Codex has no exit event) and for tasks run in three
  terminals.
- Dropping the question "is that terminal closed?". It stays whenever an old lead's
  record exists.
- Bringing a task back without the user typing a command.

## Must not happen

- A lead that does run is read as gone without the user being asked. The kept question
  is the guard.
- Exit gets slower in a way the user notices, or the exit line shows for anything but a
  lead with an unfinished task.
- The start line costs a model turn, or slows a session's start in a repo with a long
  history.

## Approaches for the defect

- **A. Compare ages (chosen by the user).** A process that started after the session's
  record cannot be that session. No clock zone, no language setting, and it also covers a
  number reused without a restart.
- **B. Restart time only.** A record older than the host's last start is dead. Simpler,
  but it misses a number reused without a restart and leans on the host's clock.
- **C. A, plus `/crew:continue <task> take`** as a way past a refusal. Never a dead end,
  but a wrong "take" while the lead runs puts two crews on one task.

`procStart` in the session file was not used: Claude Code writes it in UTC, `ps lstart`
prints local time, and it was seen on macOS only.

## The design

### 1. Who is running

A session record counts as running when its process is alive **and** that process is not
younger than the record.

- The process's age comes from `ps -o etime= -p <pids>`, one call for all live
  candidates. `etime` is `[[dd-]hh:]mm:ss` on macOS and Linux. The process's start is
  "now minus etime".
- The record's time is `startedAt` in the session file. Claude Code sets it anew at a
  resume, so the real process is always older than its record.
- The rule: running when `start of the process <= startedAt + 5 s`. The 5 s cover the
  one-second step of `etime`.
- When `ps` gives nothing that can be read for a number, or the record has no
  `startedAt`, the answer is as today: alive means running. The change can only turn a
  "running" into "not running", and only on evidence.
- One function holds the rule. `runningIds`, `running`, `twinNote` and `takeover` use it.
  `twinNote` loses its own copy of the alive test.
- Codex, `store.js`: `live(pid)` gets the record's time as a second argument. For the
  owner record and for the lock that time is the file's last write. Without it, as today.

### 2. The line at exit

A new small script, `crew/hooks/exit.js`, on the `SessionEnd` event.

It prints one line to its error stream and exits with code 2 when all of this holds;
otherwise it prints nothing and exits with 0:

- the reason is not `clear` and not `resume`;
- the call is not a teammate's (`agent_id`, or an agent type of a Crew teammate);
- this session's record says lead of a team;
- the task folder exists, and the task is neither closed (`done.md`) nor teleported;
- no restart of this lead is under way.

A lead that let its task go (migrate, hand-over, restart, a copy that took the task) no
longer has a lead record, so it prints nothing.

The line:

```
Crew task <task> is not finished. To bring the crew back: claude --resume <session id>, then type /crew:continue
```

The session id is used, not the session's name: two sessions can carry the same name.

### 3. The line at the next start

`SessionStart` also runs for `startup`. For that source the hook returns only a
`systemMessage`, so the model is told nothing.

For the repo of the session's folder, it names each task that is not closed and not
teleported and whose newest team lead on record is not running:

```
Crew task <task> has no lead running. To bring the crew back: claude --resume <lead's session id>, then type /crew:continue. Or type /crew:continue <task> in this session.
```

- At most three tasks are named; more are counted ("and 2 more: /crew:continue lists
  them").
- Silent for a teammate, for a session that is not a terminal session (`claude -p`, the
  SDK), and where the repo has no task folder.
- It shows at each start in that repo until the task has a running lead, is closed, is
  removed or is teleported. The user chose this.

### 4. A teammate that joins work in hand

The brief of an engineer or QA whose checklist already exists gets one more line: the
last session may have been cut off, so look at what is on disk for the first open step
(`git status`) before doing it, and keep what is there and right.

### 5. Texts and version

- `README.md`: what to do after the host went down, the two lines, and the limits above.
- `crew/RULES.md`, "After the lead's terminal was closed": one clause on a host that went
  down. The file stays under its limit of 50,000 characters (47,811 now).
- Version 2.2.0 in both `plugin.json` files and in the tests that pin it.

## Left to the builder

- The exact wording of the three lines and where the line of part 4 sits in the brief.
- Whether the exit text starts on a new line after Claude Code's label. Look at one real
  exit first.
- How the start hook finds the lead of each task. It must read the role records once, not
  once per task, and must not call git for old records.

## How it is checked

By tests, written first:

- a record whose number is alive but belongs to a younger process is not running; an
  older process is; no answer from `ps` reads as today;
- `/crew:continue <task>` takes the task with such a record on file, and asks first;
- `twinNote` says nothing for such a record, and `takeover` refuses it;
- the Codex owner test and lock, the same three cases;
- `exit.js`: each condition above, one by one;
- the start line: one task, four tasks, a running lead, a teammate, a scripted session.

By hand, in a scratch team on this Mac:

- the killed team with a planted record whose number is alive: a new session takes the
  task; the resumed lead gets no note about two processes;
- a normal exit of a lead with its team running: the line shows, Claude Code's exit
  status is unchanged, and no teammate's pane prints it;
- the next start in that repo shows the start line; with the lead running it shows
  nothing;
- both new hooks timed against 1,000 role records and 300 session files: the exit script
  well under 1.5 s, the start hook under 0.3 s.

Not checkable from here: a real restart, and Linux. The user gets the commands for a
builder.

## As built and as seen (2026-12-28)

Built as designed, with these differences:

- **A start time is evidence only when it is a date in milliseconds** (above 1e12). A
  record with any other value reads as before: alive means running.
- **The exit line starts with a line break.** Claude Code prints its own label first
  (`SessionEnd hook [...] failed:`) and keeps the break, so the Crew line stands on a row
  of its own below it.
- **The start line comes after the copy handling.** A copied lead session also starts
  with `startup` and must take its role first, so the start line is decided behind that
  step. A new session pays that step's lookups at its start.
- **A role record counts for the start line only when its file name is a session id.**
- **One `ps` call remains at a tool call:** the pause guard asks who is running for a
  pane teammate, and only while its task is paused. Those calls are refused anyway.
- **A defect older than this design, found by the live run and fixed here.** A session
  that answered "No" to the old-session question gives its role back and keeps the name
  `<task>-lead`. At its next event it was taken for a copy of the old lead by that name
  and got the role again, so both new lines named the wrong session. The name now
  counts only while the session's transcript does not exist yet, which is the one moment
  it was made for.

Seen with Claude Code 2.1.358 on macOS, in scratch teams with tmux panes:

- **The start line.** Four tasks without a lead: three lines and `and 1 more:
  /crew:continue lists them`, under `SessionStart:startup says:`, with no model turn. With
  the lead running: no line for its task, and `/crew:continue <task>` is refused there as
  before. In a teammate's pane: nothing. In `claude -p`: nothing.
- **The planted record.** A lead and its two pane teammates were killed (`kill -9`), and
  a session record of the lead was put on a live process with a start time two days
  back. Crew 2.1.0 answers "led by another session that is running now". This build
  takes the task and asks first whether the old terminal and its panes are closed. After
  "No" the session holds no role, the old lead keeps the task, and the exit is silent.
- **The resumed lead.** `claude --resume <id>`, then `/crew:continue`, with the planted
  record still on file: both teammates came back, and the transcript holds no note about
  two processes. `ps` put the process start 1 s after the record's start time (it counts
  whole seconds), well inside the 5 s allowance.
- **The exit line.** `/exit` with the team running, "Exit and stop tasks": Claude Code's
  resume line, its label, then the Crew line. The exit status stays 0. The teammates'
  panes close with the lead, so nothing could be read in them: that a teammate's exit is
  silent rests on the test. A session with no role, and one that gave its role back,
  exit in silence.
- **Work in hand.** A team that joined files already on disk checked them and did not
  write them again.
- **Time.** With 1,000 role records, 300 session files and 30 tasks: the exit script
  41 to 43 ms, the start hook 116 to 130 ms, and 57 to 65 ms in a folder with no tasks.
- **Claude Code's own sweep.** At its next start it removed the session file of the dead
  lead and left the planted one, whose number was alive. That is the case the age rule is
  for.

Not checked: a real restart of the host, a real copy or fork of a lead after the fix
(tests only), and Linux (the form of `ps -o etime=` there, and a resumed session's start
time).

A limit on Linux, read from how `ps` works there and not measured: it counts a process's
age from the boot clock, and a record's start time is the wall clock. If the host's clock
is set forward by more than 5 s while a lead runs (a paused virtual machine, a large time
correction), that lead reads as not running. Another session's `/crew:continue <task>` or
`/crew <task>` is then not refused, but asks first whether the old terminal is closed,
and the start line shows for that task. Also then: a second process of that lead's
session gets no note about two processes, and a pane teammate that has not read its
brief yet is not held by that lead's pause. A clock set back errs the other way: a stale
record reads as running, as before 2.2.0. On macOS both times are wall clock, so a change
of the clock does not matter.

Found by the review of the whole branch and fixed:

- **`/crew <task>` asks too.** It took a task whose lead did not read as running without
  the question that `/crew:continue` asks. Before 2.2.0 an alive process number always
  meant a refusal, so the question was the only guard left. Both commands now give the
  same line.
- **The start line names a copied lead.** The mark a copy leaves on the old session is
  written a moment after the copy's own record, and a let-go mark is written again when
  its session is told once more. Neither is a change of who leads, so neither counts as
  the newest record now.
- **A test for the Codex lead that resumes its own session** with an old owner record on
  a number that went to another program. The code was right; nothing guarded it.
