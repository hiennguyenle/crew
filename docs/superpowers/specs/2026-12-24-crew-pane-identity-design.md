# Crew 2.1.0: the plugin knows each pane teammate, and holds the checklist rules

Date: 2026-12-24. Status: for the user's approval. Follow-up 4 of the comparison with
native agent teams ("Pane identity, checklist gate"), the last of the four.

## Why

Three rules of the flow say "only after the lead approved":

- no product code before `impl-checklist.md` is approved,
- no step of a plan change before the review of its steps says approved,
- no test code from QA before `test-checklist.md` is approved.

Today only the roles' instructions hold them. The plugin's write guard looks at the lead
alone (`onWrite` returns at once for anyone else), so an engineer that starts building
before its review is stopped by nothing.

For a teammate in its own pane the plugin cannot even say whose call it sees. Such a
session has its own session id and its role (`agent_type: crew:engineer`), and no
record: the plugin knows neither its task nor its name. Two shortcuts in the code say
so: the pause guard guesses "the one paused task of this repo" (wrong with two teams in
one repo), and a brief named in a shell command is rebuilt in every task of the repo.
The idle time of a teammate is found through `team_name`, which Claude Code documents as
deprecated, with no replacement.

## What the user decided (2026-12-24)

- **All three rules** are held, not only the engineer's first approval.
- **A pane teammate that the plugin cannot place yet is refused** until it opens its
  brief. A team in flight at the update can meet that refusal once per teammate.

Everything below that is not in those two lines is my call.

## Goals

1. The plugin can tell, for every call of an engineer or QA, which task and which seat
   it belongs to: in three terminals, inside the lead's terminal, and in its own pane.
2. An engineer's or QA's edit of a file outside the task folder is refused until its
   own checklist carries the lead's approval. An engineer is refused again when a plan
   change of its own waits for its steps or their review and nothing else approved is
   open.
3. Every refusal says what the teammate does next, in one or two lines.
4. The pause holds the right team when two teams work in one repo.
5. The idle times no longer need `team_name`.

## Non-goals

- **The shell stays open.** A file changed by a shell command is not stopped, as for the
  lead. The gate stops drift, not intent, and the README says so.
- **A verdict the teammate writes itself** into its own checklist is not stopped. The
  shell would let it through anyway.
- **Whose part a file belongs to** with several engineers is still held by the
  instructions only.
- **Codex** keeps its own guard, unchanged.
- `layoffs.md` is not touched.

## Anti-goals

- A team that follows the flow must never meet the gate. Every refusal of an edit that
  the rules allow is a defect.
- No refusal without a way on. Where the way on is the lead's review, the refusal says
  to notify the lead and wait.
- No new file under the user's settings folder, and nothing left behind after the
  task's clean-up.

## What was seen (Claude Code 2.1.358, two scratch teams on the real plugin)

| | Own pane | Inside the lead's terminal |
|---|---|---|
| `session_id` | the teammate's own | the lead's |
| `agent_id` | none | set |
| `agent_type` | `crew:engineer`, `crew:qa` | the teammate's name |
| First tool call | `Read` of its brief | the engineer: `Read` of its brief; QA: a shell command that names its brief, then the `Read` |
| `TeammateIdle` | own `session_id`, `teammate_name`, `team_name` | the lead's `session_id`, `agent_id`, `teammate_name`, `team_name` |

The process of a pane teammate also carries its name and the lead's session id as
command-line flags. Those are not documented, so nothing below reads them.

The lead's verdict: all 16 reviews in the scratch tasks of the earlier releases have the
exact form of the rules, `## Review <n> by lead` and `Verdict: approved` on the next
line.

The plugin already reads these files, in `crew/hooks/continue.js`: `verdict(text)` (the
last `Verdict: approved|rejected` line of a checklist counts) and `stage(dir)` (per
engineer its checklist's verdict and `## Implementation done`; per open plan change its
engineer and its state: `no steps yet`, `steps not reviewed`, `steps rejected`,
`steps approved`, `done, QA not passed`). The board, `/crew:continue` and the Codex
guard all rest on them, and they also accept the reviews of tasks from before 0.20.0
(`by principal-engineer`). The gate uses the same two functions, so it never reads a
checklist differently from the board.

## Approaches to placing a pane teammate

- **A. The read of its brief (taken).** The path of `idle/brief-<seat>.md` names the
  task folder and the seat, and the spawn request tells every teammate to read it
  first. Only documented hook input. Weak spot: a teammate that opens the wrong brief,
  or opens its brief through the shell only. `TeammateIdle` carries the exact name with
  the teammate's own session id, so the first turn end corrects a wrong seat.
- **B. The process flags.** Exact from the first call and independent of the model, but
  they rest on what Claude Code happens to pass today, and they cannot be tested on the
  Linux builders from here. The comparison graded such reliance as fragile.
- **C. `TeammateIdle` alone.** Documented and exact, but it arrives at the first turn
  end: a teammate that is spawned again in the middle of the build would edit for a
  whole turn before the plugin knows it.

## Design

### 1. The record

A pane teammate's record is one file in its task folder:
`<task>/idle/mate-<session id>`, holding the teammate's name. It goes with the task
folder at the clean-up. (`idle/seat-<role>.json` is taken: the lead's tmux seats in
three terminals.)

It is written when a session with `agent_type` `crew:<role>` and no `agent_id` reads,
with the Read tool, `<task>/idle/brief-<seat>.md`, where the seat's role is the
session's role. The plain files (`brief-engineer.md`, `brief-qa.md`) mean the first
engineer and QA. A record of the same session in another task folder is removed: a
session sits in one task.

It is looked up without trusting the call's folder, because a teammate may work in
another repo of the task (`## Repos`): first in the task folders of the call's repo,
then in every task folder that a role record on the machine names (the lead's record
names the task of its team). Not placed means that neither has it.

One limit comes from the hook's registration: a read reaches the plugin only below a
`.crew` folder. A task in a `CREW_HOME` whose path has no `.crew` in it is never placed
by the read. On a machine with such a `CREW_HOME`, a pane teammate that is not placed
passes as today, so no refusal there is without a way on.

At `TeammateIdle` in a pane, the name in the record is set to `teammate_name` if they
differ and the role is the same. A pane teammate that has no record by then gets one
through `team_name`, as long as Claude Code still sends it.

### 2. One question, three answers

A new module, `crew/hooks/mates.js`, answers "whose call is this":

| Call | Role | Name | Task folder |
|---|---|---|---|
| `agent_id`, the session is a team lead's, `agent_type` is a teammate's name | of the name | `agent_type` | the lead's |
| no `agent_id`, `agent_type` `crew:engineer` or `crew:qa` | of the type | from the record | where the record lies; none: **not placed** |
| the session's own record is an engineer's or QA's (three terminals), its subagents included | of the record | the first engineer or QA | the record's |

Everything else (the lead, a lead's subagent, a session without a role) is nobody's
teammate and goes on as today.

### 3. The gate

It applies once `plan.md` carries `Start: approved by the user`. Before that another
rule holds (no work before the start), which this release leaves to the instructions:
the kept sessions of an onboarded task in three terminals finish the edit in hand
there.

For a placed teammate, an `Edit`, `MultiEdit`, `Write` or `NotebookEdit` passes when the
file lies in its task folder (its `tmp/<role>/` included), or in the plans and project
folders of the settings folder: the lead's exceptions. Any other file waits for the
teammate's own checklist: `impl-checklist.md` or `test-checklist.md`, with the name in
it for a teammate beyond the first of its role.

| Who | Checklist, as `verdict()` and `stage()` read it | Result |
|---|---|---|
| engineer, QA | no file | refused: write it, notify the lead, wait for the review |
| engineer, QA | `not reviewed` | refused: the lead has not reviewed it; notify the lead if you have not |
| engineer, QA | `rejected` | refused: fix what the review names, notify the lead |
| QA | `approved` | passes |
| engineer | `approved`, no plan change waits | passes, also after `## Implementation done` (a fix after a failed run) |
| engineer | `approved`, a plan change of its own waits (`no steps yet`, `steps not reviewed`, `steps rejected`), and approved work is still open | passes |
| engineer | the same, and no approved work is open | refused: write the steps of change <n>, or wait for their review |

Approved work is open for an engineer while its checklist has no
`## Implementation done`, while the latest QA run says fail, or while a plan change of
its own stands at `steps approved`. The plugin cannot tell which step an edit belongs
to, so it holds a plan change only when the engineer has nothing else it may build.

QA is held by its first approval. The cases of a plan change are reviewed as before,
by the instructions; a rejected review of them closes QA's gate too, because the last
verdict of the file counts.

Each refusal ends with the same line: until then only the task's own files are yours to
write, and the change is not made through the shell either.

**Not placed** (a pane teammate without a record): a file in a task folder passes, so a
checklist written before the brief is not lost. Any other file is refused with: open
your brief with the Read tool, `<task folder>/idle/brief-<role>.md` (with your own name
in it when you are not the first of your role), then make the edit again.

A paused task is still judged first, by the pause guard.

### 4. What else uses the record

- **Pause.** A placed pane teammate is held by the pause of its own task and by no
  other. Not placed: today's guess stays.
- **A brief named in a shell command** is rebuilt in the teammate's own task only.
- **Notices.** A placed pane teammate's notice is checked against its own task, as an
  in-process teammate's is today (the task in the header, the file it points at).
- **Idle times.** Inside the lead's terminal the event carries the lead's session id:
  the task is the lead's. In a pane it is the record's. `team_name` is read only when a
  pane has no record.

### 5. Texts

- `RULES.md`, under the two rules ("No product code before…", "No test code from
  QA…"): one sentence that the plugin refuses such an edit, and that in Claude Code a
  plan change is held the same way once nothing else is open. Codex reads this file
  too, and its guard holds the first approval only, so the sentence says "in Claude
  Code" for the second half.
- `README.md`: in "What is enforced, and how" the gate moves to the plugin's list with
  its limits (the shell, before the start, a `CREW_HOME` without `.crew`); the limit
  under the pause ("with two teams at work in one repo…") goes for placed teammates;
  "For a teammate in its own pane the plugin checks a notice's form and address, not its
  task folder" becomes true only for one that is not placed.
- `crew/rules/more-roles.md`, "What the plugin cannot hold": the plugin now knows which
  teammate a pane is; what it still cannot hold is whose part a file belongs to and
  that `qa-quinn` waits for the tree to be at rest.
- Version 2.1.0 in both manifests.

## The states, as the first failing tests

No stop before the build: the table is the first test, written before the code, one row
per state, through the real hook. Mode (three terminals, inside the lead's terminal,
own pane placed, own pane not placed) × role (engineer, QA, a second engineer) ×
checklist (the rows of the table above) × file (task folder, product file, settings
folder). Every refused row is checked for its way on. The rows that matter most:

- a team in flight at the update, checklists approved long ago: passes;
- a pane teammate in flight that has not read its brief under 2.1.0: refused once, then
  placed by the read;
- a teammate spawned again mid-build: reads its brief first (the spawn request says
  so), then passes;
- a pane teammate whose call comes from another repo of the task: found through the
  lead's record;
- an onboarded task: before the start nothing is held, after it the first checklists
  are reviewed like any other;
- a task from before 0.20.0 with `## Review 1 by principal-engineer`: passes.

## Checks after the build

- Unit tests for every row of the two tables, for the record (written, moved, corrected
  at the turn end, not written for the wrong role, found from another repo), for pause
  with two teams, for a notice of a placed pane teammate, and for the idle time without
  `team_name`.
- Live, in scratch: a pane team and a team inside the lead's terminal run a tiny task
  to its end without meeting the gate. In the pane run, the real hook is called by hand
  with the engineer's session id and a product file before and after the lead's verdict.
- Live: two teams in one scratch repo, one paused: the other's teammate runs on.

## Left to the builder

The names inside `mates.js`, the wording of the refusals within the lines above, and
where the README sentences go.

## Calls I made (not the user's words)

- The record is bound by the read of the brief, not by process flags.
- The record lives in the task folder, in a file of its own that only the new code
  reads. The session records under the settings folder stay as they are.
- A brief opened through the shell alone does not place a teammate. Its first held edit
  tells it to use the Read tool. Cost if wrong: one refused edit per such teammate.
- **A plan change is held only when the engineer has nothing else approved to build.**
  The user chose "the engineer again before the steps of each plan change are
  approved"; this is the narrowest reading that never stops an engineer who follows the
  flow. Cost: an engineer with open approved work can start a change early, unseen.
- The last verdict of a checklist counts, as everywhere else in the plugin. A rejected
  review of a plan change therefore holds the engineer's other work too, until the
  steps are fixed and reviewed again.
- QA is held by its first approval only.
- Before the start is approved the gate is silent.
- No exception for the session's scratchpad folder: before the approval a teammate
  writes its checklist and nothing else, and `tmp/<role>/` in the task folder is free.
- On a machine whose `CREW_HOME` has no `.crew` in its path, a pane teammate that is
  not placed passes.
- A teammate's own forged verdict is not stopped.
- `team_name` stays as a fallback for a pane without a record.
- Codex's guard is not changed: it holds the first approval, as it does today.
- The release is 2.1.0.

## As built and as seen (2026-12-24)

Built as designed, with these differences:

- **A record is never read or removed through a link.** An `idle` folder or a record
  that is a link came with the repo: it places nobody, and nothing is removed through it.
- **A turn end that contradicts the session's own type changes nothing.** A
  `teammate_name` of another role than the session's `agent_type` writes no idle time
  and corrects no record.
- **A pane teammate that is not placed keeps the old rule of the pause.** It is held by
  the one paused task of its repo whose lead runs. Otherwise a team in flight at the
  update would not be held by its own pause. The cost is the old limit, now only until
  the teammate's first read of its brief.
- **The not-placed refusal names the brief by its place**, `idle/brief-<role>.md` in
  the task folder of the spawn prompt. The plugin does not know the task of a session it
  cannot place, so it cannot give the full path.
- **The read guard uses the placed name too.** A pane teammate beyond the first is
  pointed at the brief of its own name when it opens a file that is too large.
- **A dangling link in the task folder** is judged as a file of the task folder, as in
  the lead's guard. A link to an existing product file is refused.

What the runs showed (Claude Code 2.1.358, Sonnet at low effort, the scratch repo, the
plugin from the branch with a log of every hook answer):

1. **A pane team, one file, to the end** in 65 s. 48 hook calls of the two teammates,
   none refused. `idle/mate-<session id>` held `engineer-alex` and `qa-quinn`. The real
   hook was called by hand every 0.4 s as each teammate, for a product file: the
   engineer was refused with no checklist, refused with the checklist not reviewed, and
   passed 5 s later, at the lead's approval. QA the same. The engineer's own write of
   the product file came 3 s after the approval.
2. **A team inside the lead's terminal, to the end** in 70 s. 40 calls, none refused,
   both idle files written, no record needed.
3. **Two pane teams in one repo, the first paused** while its engineer ran a slow step.
   Its teammates were refused three times (a shell command of QA, the engineer's write
   of the product file, its next shell command), wrote their standups and answered the
   lead; the product file was not written. The second team, started after the pause,
   made 26 tool calls, 5 of them shell commands, with no refusal, and finished. Before
   2.1.0 it would have been held too.

In all three runs the first tool call of every pane teammate was the Read of its brief
(6 of 6), so none met the not-placed refusal.

One thing the gate did not see, as designed: in run 3 the second team's engineer wrote
its product file with a shell command (`printf … > spices.txt`), six seconds after the
lead's approval. The flow was followed. An early write through the shell would not have
been stopped.

Each run was cleaned up by exact paths, and the listing of the settings folder equals
the one from before.

### After the review of the whole branch

One fresh reviewer read the branch, ran the suite, probed the hook in a temp world and
ran 35 mutants. No critical finding. What changed:

- **The first brief is the seat.** Section 1 said a read of a brief in another task
  moves the record ("a session sits in one task"). A plain read of a sibling task's
  brief, or of another engineer's, then re-seated a teammate, and its notices and edits
  were judged by the wrong task with no refusal that named the way back. Now a session
  that has a record keeps it. A seat taken from the wrong brief is put right at the
  turn end: the name as before, and the task too when `team_name` names a lead of
  another task (eight characters can name two leads: while one of them leads the
  record's task, it stays).
- **Nobody is refused for not being placed when it can never be placed.** The rule for
  a `CREW_HOME` without `.crew` looked at the hook's own environment, and a teammate's
  hook can have another one than its lead's. A lead's stored task folder without
  `.crew` in its path now counts the same, and so does a session id that cannot name a
  file. A last check of this fix found one more such place: a team's task folder in a
  home that the teammate's hook does not have. Its path has `.crew` in it, so the read
  wrote a record, but the hook does not believe a stored folder outside its own home
  and never looked there again. Such a folder now counts the same too. The price of
  all three: on a machine with one such team, no pane teammate is refused for not
  being placed; a placed one is checked as everywhere.
- **The stored folders are read as written.** The lookup went through `readState`,
  which works a folder out with git for every record that stores none. Against 300
  such records a not-placed teammate's call took 3.3 s; now it reads the records only.
- **The gate table, row by row.** The row "approved, a plan change waits, approved work
  is still open: passes" holds while the file's last verdict is an approval. A rejected
  review of a change's steps is the last verdict and is the third row: refused, also
  with approved work open. That was the call in "Calls I made"; the README and the rule
  sentence did not say it, and now do. They also say that an engineer without a part of
  the first build is held for its first change only: it never writes
  `## Implementation done`, so its approved work always counts as open.
- **One test of "the build is done".** The gate had its own copy of the board's test;
  it now uses the board's (`built` in `continue.js`).
- **Four assertions could not fail** (a relative path, a turn end of another role, the
  refusal for rejected steps, two paused tasks). Each now fails under its mutant.

The three runs above were made before these changes. Because the placing changed, the
pane run was made once more on the fixed code: done in 60 s, 48 hook calls of the two
teammates, none refused, both records right, and by hand the same answers (refused with
no checklist, refused with it not reviewed, passes at the approval). The engineer wrote
the product file with the Write tool, 4 s after the approval. With this run the first
tool call of every pane teammate was the Read of its brief in 8 of 8 cases. The run
with the team inside the lead's terminal and the run with two teams were not repeated.

A turn end can also move a teammate that outlived its task: when its lead has opened
the next task in the same session, the team's name means that task, and the record
goes there. The plugin opens no next task while anyone is still on the team, so this
needs a teammate the team file no longer lists. Probed by hand, not pinned by a test.

Left for later (the reviewer's minors): a nested folder below `.crew` that holds a
`plan.md` can take a record; QA's refusals say "notify the lead" where the flow has the
engineer's gaps round first; the README's line on the `idle` folder does not name the
record; a throw inside the gate would skip the lead's own guard for that call (no such
input was found); two stale comments; and four weak assertions in the tests.
