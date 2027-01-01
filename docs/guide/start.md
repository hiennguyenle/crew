# Start a task

One terminal or three, the flow from plan to close, and bigger teams. Back to the [README](../../README.md).

## Team mode: one terminal

**When not to use Crew.** For one small change (a typo, a rename, a one-line fix) a
plain session is quicker: Crew plans, reviews and tests every task, whatever its size.
A lead that gets such a request says so once, right above its first question to you,
with the way out (`/crew:cleanup <task>`, then `/clear`), and then carries on.

First time on a machine, type `/crew:doctor` in any Claude Code session. It checks
what team mode needs and sets up the settings after you confirm. Then:

```bash
tmux new -As crew                     # a pane per role needs tmux (or iTerm2, or cmux: see below)
claude                                # then type: /crew battery-fix
```

**Seeing the engineer and QA.** Where they appear depends on how the lead's
session was started:

- **Inside tmux** (or in iTerm2 with the `it2` CLI): each opens as a pane of the same
  window.
- **In cmux, not inside tmux, with `teammateMode` `"tmux"`** (in the settings, or
  `claude --teammate-mode tmux`): Claude Code puts them in a tmux session of their
  own, `claude-swarm-<pid>`, which no terminal shows. The plugin opens a split to the
  right of the lead's pane that shows them, right after the spawn, and in cmux 2 it
  names its tab after the task (`<task> team`), so the tab bar does not show the attach
  command. This works in
  a local cmux tab and in a `cmux ssh` terminal. Closing the split does not stop them.
  Closing the lead's pane does: cmux ends the lead after about 30 seconds (its time to
  undo the close), and the engineer, QA and the split end with it. Or type `/exit` in the
  lead and choose "Exit and stop tasks". The task's files stay: `/crew:continue <task>`
  goes on from them.
- **Anywhere else with `teammateMode` `"tmux"`:** same hidden tmux session; the
  lead gives you the command that opens it in another terminal
  (`tmux -L claude-swarm-<pid> attach`).
- **Otherwise:** they run inside the lead's terminal: press Down, then Up and Down to
  select one and Enter to open it.

1. The session becomes the lead. Say what you want built and work out the plan
   with it. Nobody else exists yet.
2. When the plan is ready, the lead suggests a model and effort for the engineer and QA
   (unless your request said it) and asks you to approve the start.
3. After you approve, the lead spawns the engineer and QA. Each opens in its own
   pane of the same tmux window, and the flow runs as in the three-terminal way: same
   files, same gates, same reviews. Only the lead asks you anything.

**The task's name.** `<task>` is a short name you choose, for example `battery-fix`. Use
letters, digits, dot, dash and underscore.

You can type a request instead of a name, such as `/crew fix battery reporting on wake`.
The lead takes it as your first message, under a working name made from it:

- a phrase in quotes or backticks first, else the first words that say something;
- accents are dropped, and the name is `task` when no word is usable;
- `-2` is added if that task exists.

When the requirements are clear and the plan is ready, the lead asks you for the task's
name: two or three suggestions, or type your own. It renames the task and its folder
before it asks for the start, and the session takes its new title, `<name>-lead`, with your
next message. Nobody is spawned under a working name, whichever session leads the task.

**What it needs** (`/crew:doctor` checks all of this)

- Agent teams switched on. They are experimental and off by default. With them off,
  `/crew <task>` stores nothing and points you at the doctor.
- `teammateMode` set for panes. Without it the engineer and QA run inside the
  lead's own terminal (in-process), which works but shows no panes.
- tmux, or iTerm2 with the `it2` CLI, and `claude` started inside it.

The doctor adds the first two to `~/.claude/settings.json` after you confirm, keeps a
copy of the file as it was, and touches nothing else. By hand it is:

```json
{ "env": { "CLAUDE_CODE_EXPERIMENTAL_AGENT_TEAMS": "1" }, "teammateMode": "auto" }
```

Then **start Claude Code again**. A session that was already running sees the new
setting but still cannot make a team. Installing tmux and starting `claude` inside it
stay with you; the doctor tells you when they are missing.

**What the engineer and QA run with**

- They run on the model and effort you choose, by default Opus 5.6 with
  medium effort (see [Settings and limits](limits.md#settings-and-limits)).
- They get the file tools, the shell and the message tool only: no other skills, MCP
  tools, web or subagents. Every other tool would add its listing to each of their
  calls (in a test, a teammate that had read nothing yet carried about 67K tokens
  with all tools and about 16K with these).
  What a teammate cannot do with them, it tells the lead.

**What differs from three terminals**

- No `sessions.md` and no joining. The roles address each other by team name:
  `team-lead` (the lead), `engineer-alex`, `qa-quinn`.
- `/crew:standup`, `/crew:status`, `/crew:doctor` (for the task) and `/crew:cleanup` are typed in the lead's pane.
- `/crew:continue` is typed in a session that holds no role, or in the team lead's own.
- A session keeps the way it started. A role command in a team lead's session is
  refused, and so is `/crew <task>` in a session that took a role command.
- The lead is woken each time a teammate ends a turn, so it takes more turns.

How a team comes back after a closed terminal, a crash or an account switch:
[Coming back in team mode](resume.md#coming-back-in-team-mode).

## Three terminals

One role command in each terminal. It needs no agent teams and nothing extra.

| Command | Role | What it does | Expected model |
|---|---|---|---|
| `/crew:lead <task>` | Main session | Defines the task with you, writes the plan, reviews both checklists, reports at the end. Plans only: writes no code and runs nothing. | any |
| `/crew:engineer <task>` | Engineer | Writes the implementation checklist, implements after approval. | Opus 5.6 |
| `/crew:qa <task>` | QA | Writes the test checklist, adds the tests after approval, runs them and the existing suite. | Opus 5.6 |

Open three terminals in your repo, in this order, all in the same permission mode:

```bash
# 1. the main session
claude                              # then type: /crew:lead battery-fix
# 2. the engineer
claude --model claude-opus-5-6      # then type: /crew:engineer battery-fix
# 3. QA
claude --model claude-opus-5-6      # then type: /crew:qa battery-fix
```

1. In the lead's terminal, say what you want built and work out the plan with it.
2. The engineer and QA tell the lead they are here, then wait. The lead
   tells you who joined.
3. When the plan is ready, the lead asks you to approve the start.
   **Nothing starts until you approve, in the lead's terminal.**
4. After that the sessions notify each other. You watch. Only the lead asks you
   anything: the engineer and QA follow the plan and take their questions to the
   lead.
5. At the end the lead reports what was built, what was tested and what is open.
   Nothing is committed unless you ask.

Each role command names its session `<task>-<role>` (for example
`battery-fix-engineer`), so you do not need `-n`.

## The flow, step by step

| # | Step | Who | File | Your part |
|---|---|---|---|---|
| 1 | Plan | lead, with you | `plan.md`, first line `Start: not approved` | Describe the task, shape the plan |
| 2 | Start | you | the lead asks `Start Crew task <task>?`; when you pick Start, the plugin writes `Start: approved by the user` as the first line | **Pick Start** |
| 3 | Implementation checklist | engineer | `impl-checklist.md` | — |
| 4 | Review | lead | verdict appended to `impl-checklist.md` | Asked only after two rejections in a row |
| 5 | Test checklist | QA, with gaps from the engineer | `test-checklist.md` | — |
| 6 | Review | lead | verdict appended to `test-checklist.md` | Asked only after two rejections in a row |
| 7 | Build | engineer | product code; `## Implementation done` in `impl-checklist.md` | — |
| 8 | Tests | QA | test code, in the repo's own test framework | — |
| 9 | Verify | QA | `qa-report.md`, first line `Verdict: pass`, `fail` or `blocked` | The lead asks you on `blocked`, or after two failed runs in a row on the same piece of work |
| 10 | Close | lead | reads the report and the diff | Read the final report |

The gates that are never skipped:

- No checklist, code or test before you approve the start.
- No product code before the implementation checklist is approved.
- No test code from QA before the test checklist is approved.
- QA runs nothing before the engineer marks the implementation done.

The plugin holds the start in code, and the close with its clean-up. The checklist
approvals between them, and who may touch what, are held by the roles' instructions:
see [What is enforced, and how](limits.md#what-is-enforced-and-how).

Who may touch what:

- The lead writes neither product code nor tests, and does not fix what it rejects.
- The engineer owns the product code. It may write unit tests for its own code, but
  not the tests in QA's checklist, and it never edits a QA test to make it pass.
- QA owns the tests in its checklist and never changes product code.
- A reviewer judges from the files and the diff, never from the author's summary.

Special cases:

- **QA cannot run the tests at all** (no documented command, or it is broken): QA
  writes `Verdict: blocked`, says what it tried and tells the lead, who asks you.
  It never reports "no
  regressions" for tests it did not run.
- **The engineer thinks a QA test is wrong:** it writes its reason under
  `## Disputed tests` in `test-checklist.md`. QA decides against the plan. If the
  engineer still disagrees, the lead rules, and that ruling is final.

QA learns how to run and where to add tests from the repo itself: `CLAUDE.md`, the
README, CI configuration and the existing tests. The better those are, the better QA is.

## More than one engineer and QA

In team mode a task can have up to 5 engineers and 2 QA. You do not set the number:
the lead works it out while it plans.

- **Sizing.** The lead splits the work into parts along file boundaries and counts
  how many can go at the same time: no shared file, neither needs the other's result,
  and nothing shared that only one can use (a device, a port, a build folder). That is
  the number of engineers. One engineer and one QA stays the default; a second QA comes
  only with three or more engineers.
- **In the plan.** Each part is a section of `plan.md`:

  ```
  ## Part 2: the export command
  Engineer: engineer-ben
  QA: qa-quinn
  Files: src/export/, docs/export.md
  ```

  The lead tells you the split when it asks for the start. Approving the start
  approves the team.
- **Names and files.** Every teammate has a fixed name. Engineers: `engineer-alex`,
  `engineer-ben`, `engineer-cara`, `engineer-dan`, `engineer-emma`. QA: `qa-quinn`,
  `qa-tess`. The first of each is on every team. Each engineer has its own checklist
  with the same gates as before: `impl-checklist.md` for `engineer-alex`,
  `impl-checklist-engineer-ben.md` for `engineer-ben`, and so on. (A colon, as in
  `engineer:alex`, is not possible: Claude Code allows only letters, digits, `_` and
  `-` in a teammate's name.)
- **One checkout.** All of them work in the same folder and nobody commits. QA's run
  waits until every engineer is done, because a run in between would see unfinished
  edits. `qa-tess` writes tests; only `qa-quinn` runs them and writes the one `qa-report.md`.
- **Something new while an engineer is busy.** The plan change names its engineer. It
  waits for a busy engineer when it touches that engineer's open files or needs its
  result. Otherwise a free engineer takes it, or the lead spawns a new one when
  the change is worth a session of its own. The lead tells you who takes it and
  why; it does not ask first, and you can overrule it in your next message.
- **Coming back.** `/crew:continue` reads the team from `plan.md` and brings back only
  the engineers that still have open work.

Each teammate is a session of its own, so a team of seven costs seven sessions. The
three-terminal way stays one engineer and one QA.
