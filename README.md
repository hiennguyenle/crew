# crew: role commands for Claude Code sessions

A Claude Code plugin that runs one task as a small team: a principal engineer who plans
and reviews, an engineer who builds, and a QA who tests. You talk to the principal. The
roles hand work to each other.

Two ways to start a task:

- **One terminal:** `/crew <task>`. The session becomes the principal. Once you
  approve the start, it opens the engineer and QA itself, each in its own pane. Needs
  Claude Code's agent teams, which are experimental: see [Team mode](#team-mode-one-terminal).
- **Three terminals:** one role command in each. Needs nothing extra.

| Command | Role | What it does | Expected model |
|---|---|---|---|
| `/crew <task>` | Main session and team lead | The principal below, in team mode: it spawns the engineer and QA after you approve the start. | any |
| `/crew:principal-engineer <task>` | Main session | Defines the task with you, writes the plan, reviews both checklists, reports at the end. Plans only: writes no code and runs nothing. | any |
| `/crew:engineer <task>` | Engineer | Writes the implementation checklist, implements after approval. | Opus 5.5 |
| `/crew:qa <task>` | QA | Writes the test checklist, adds the tests after approval, runs them and the existing suite. | Opus 5.5 |
| `/crew:standup` | none | In the principal's terminal: every role reports what is done and what is pending, and the principal gives you the summary. | any |
| `/crew:continue [task]` | Main session and team lead | Brings a stored task back in one terminal: lists the repo's unfinished tasks, takes the principal's role on one, and spawns the engineer and QA again. | any |
| `/crew:cleanup <task>` | none | Deletes a task's stored files after you confirm. | any |
| `/crew:doctor` | none | Checks what team mode needs on this machine (settings, environment, terminal) and adds the settings after you confirm. | any |

`<task>` is a short name you choose, for example `battery-fix`. It is the key that ties
the three sessions together. Use letters, digits, dot, dash and underscore.

## Contents

- [Requirements](#requirements)
- [Install](#install)
- [Quick start](#quick-start)
- [Team mode: one terminal](#team-mode-one-terminal)
- [The flow, step by step](#the-flow-step-by-step)
- [Where the task files are](#where-the-task-files-are)
- [Coming back to a task](#coming-back-to-a-task)
- [Cleaning up a task](#cleaning-up-a-task)
- [Several tasks at once](#several-tasks-at-once)
- [When something stalls](#when-something-stalls)
- [Only the principal asks you](#only-the-principal-asks-you)
- [Standup: where the task stands](#standup-where-the-task-stands)
- [Asking for more after the start](#asking-for-more-after-the-start)
- [More than one engineer and QA](#more-than-one-engineer-and-qa)
- [What is enforced, and how](#what-is-enforced-and-how)
- [Settings and limits](#settings-and-limits)
- [Developing the plugin](#developing-the-plugin)

## Requirements

- Claude Code 2.1.224 or later (sessions message each other with its built-in
  cross-session messaging).
- `node` and `git` on your PATH. The plugin's hook is one node script with no
  dependencies.
- All three sessions on the same machine, opened in the same repo.

## Install

Inside Claude Code:

```
/plugin marketplace add hiennguyenle/workflow
/plugin install crew@hien-tools
```

Or from a shell:

```bash
claude plugin marketplace add hiennguyenle/workflow
claude plugin install crew@hien-tools
```

Then restart open sessions. The repository is private, so the machine needs git access
to it (for example `gh auth login`, or an SSH key and
`git@github.com:hiennguyenle/workflow.git` as the marketplace source).

To update later:

```bash
claude plugin marketplace update hien-tools
claude plugin update crew@hien-tools
```

### Coming from `workflow` (0.13.0 or earlier)

Until 0.13.0 the plugin was named `workflow` and its commands started with `/workflow`,
right next to Claude Code's built-in `/workflows`. From 0.14.0 it is `crew`. To switch:

1. Finish or stop the tasks that are running. A session started under the old name keeps
   sending `[workflow]` notices, which the new plugin does not check, and a running team
   cannot be carried over.
2. Replace the plugin:

   ```bash
   claude plugin marketplace update hien-tools
   claude plugin uninstall workflow@hien-tools
   claude plugin install crew@hien-tools
   ```

3. Move the stored tasks and role records. Each line does nothing if the new folder
   already exists:

   ```bash
   [ -e ~/.crew ] || mv ~/.workflow ~/.crew
   [ -e ~/.claude/crew-roles ] || mv ~/.claude/workflow-roles ~/.claude/crew-roles
   ```

4. Restart open sessions.

`WORKFLOW_HOME` and `WORKFLOW_DOCTOR_SETTINGS` are now `CREW_HOME` and
`CREW_DOCTOR_SETTINGS`.

## Quick start

Open three terminals in your repo, in this order, all in the same permission mode:

```bash
# 1. the main session
claude                              # then type: /crew:principal-engineer battery-fix
# 2. the engineer
claude --model claude-opus-5-5      # then type: /crew:engineer battery-fix
# 3. QA
claude --model claude-opus-5-5      # then type: /crew:qa battery-fix
```

1. In the principal's terminal, say what you want built and work out the plan with it.
2. The engineer and QA tell the principal they are here, then wait. The principal
   tells you who joined.
3. When the plan is ready, the principal asks you to approve the start.
   **Nothing starts until you approve, in the principal's terminal.**
4. After that the sessions notify each other. You watch. Only the principal asks you
   anything: the engineer and QA follow the plan and take their questions to the
   principal.
5. At the end the principal reports what was built, what was tested and what is open.
   Nothing is committed unless you ask.

Each role command names its session `<task>-<role>` (for example
`battery-fix-engineer`), so you do not need `-n`.

## Team mode: one terminal

First time on a machine, type `/crew:doctor` in any Claude Code session. It checks
what team mode needs and sets up the settings after you confirm. Then:

```bash
tmux new -As crew                     # a pane per role needs tmux (or iTerm2, or cmux: see below)
claude                                # then type: /crew battery-fix
```

**Seeing the engineer and QA.** Where they appear depends on how the principal's
session was started:

- **Inside tmux** (or in iTerm2 with the `it2` CLI): each opens as a pane of the same
  window.
- **In cmux, not inside tmux, with `teammateMode` `"tmux"`** (in the settings, or
  `claude --teammate-mode tmux`): Claude Code puts them in a tmux session of their
  own, `claude-swarm-<pid>`, which no terminal shows. The plugin opens a split to the
  right of the principal's pane that shows them, right after the spawn. This works in
  a local cmux tab and in a `cmux ssh` terminal. Closing the split does not stop them.
- **Anywhere else with `teammateMode` `"tmux"`:** same hidden tmux session; the
  principal gives you the command that opens it in another terminal
  (`tmux -L claude-swarm-<pid> attach`).
- **Otherwise:** they run inside the principal's terminal, and Shift+Down shows them.

1. The session becomes the principal. Say what you want built and work out the plan
   with it. Nobody else exists yet.
2. When the plan is ready, the principal asks you to approve the start.
3. After you approve, the principal spawns the engineer and QA. Each opens in its own
   pane of the same tmux window, and the flow runs as in the three-terminal way: same
   files, same gates, same reviews. Only the principal asks you anything.

**What it needs** (`/crew:doctor` checks all of this)

- Agent teams switched on. They are experimental and off by default. With them off,
  `/crew <task>` stores nothing and points you at the doctor.
- `teammateMode` set for panes. Without it the engineer and QA run inside the
  principal's own terminal (in-process), which works but shows no panes.
- tmux, or iTerm2 with the `it2` CLI, and `claude` started inside it.

The doctor adds the first two to `~/.claude/settings.json` after you confirm, keeps a
copy of the file as it was, and touches nothing else. By hand it is:

```json
{ "env": { "CLAUDE_CODE_EXPERIMENTAL_AGENT_TEAMS": "1" }, "teammateMode": "auto" }
```

Then **start Claude Code again**. A session that was already running sees the new
setting but still cannot make a team. Installing tmux and starting `claude` inside it
stay with you; the doctor tells you when they are missing.
- The engineer and QA run on Opus, from the plugin's agent definitions.

**What differs from three terminals**

- No `sessions.md` and no joining. The roles address each other by team name:
  `team-lead` (the principal), `engineer`, `qa`.
- `/crew:standup` and `/crew:cleanup` are typed in the principal's pane.
- `/crew:continue` is typed in a session that holds no role, or in the team principal's own.
- A session keeps the way it started. A role command in a team principal's session is
  refused, and so is `/crew <task>` in a session that took a role command.
- The principal is woken each time a teammate ends a turn, so it takes more turns.

**Coming back**

- **After `/compact`:** the role and the team come back by themselves.
- **After the principal's terminal was closed:** open a terminal in the repo, start
  `claude` and type `/crew:continue`. It lists the repo's tasks that QA has not passed
  and where each stands (start, checklists, implementation, QA verdict). With one
  such task, or with a name (`/crew:continue battery-fix`), the session becomes the
  principal, reads the task files, and spawns the engineer and QA again. With several
  it shows the list and you choose; each further task needs its own terminal.
  - Nobody's conversation comes back this way: all three carry on from the task
    files, and a role has lost what it had in mind in the middle of a step. To keep
    the principal's conversation, run `claude --resume battery-fix-principal-engineer`
    instead and type `/crew:continue` there: it then only brings back the engineer and
    QA.
  - Before it spawns, the principal asks you once if another session still holds the
    task or the task was run in three terminals. Close those first: two crews on one
    task write over each other.
  - If an old engineer or QA pane is still open, close it first.
- **A pane was closed by hand, or a role is stuck:** tell the principal. It stops that
  teammate and spawns it once more.
- **The team cannot be brought back** (agent teams changed, or are off): the task is
  not lost. Open three terminals and type the three role commands for the same task.
  Each role reads the task folder and carries on. Use one way at a time.

## The flow, step by step

| # | Step | Who | File | Your part |
|---|---|---|---|---|
| 1 | Plan | principal, with you | `plan.md`, first line `Start: not approved` | Describe the task, shape the plan |
| 2 | Start | you | first line becomes `Start: approved by the user` | **Approve the start** |
| 3 | Implementation checklist | engineer | `impl-checklist.md` | — |
| 4 | Review | principal | verdict appended to `impl-checklist.md` | Asked only after two rejections |
| 5 | Test checklist | QA, with gaps from the engineer | `test-checklist.md` | — |
| 6 | Review | principal | verdict appended to `test-checklist.md` | Asked only after two rejections |
| 7 | Build | engineer | product code; `## Implementation done` in `impl-checklist.md` | — |
| 8 | Tests | QA | test code, in the repo's own test framework | — |
| 9 | Verify | QA | `qa-report.md`, first line `Verdict: pass`, `fail` or `blocked` | The principal asks you on `blocked`, or after two failed runs |
| 10 | Close | principal | reads the report and the diff | Read the final report |

The gates that are never skipped:

- No checklist, code or test before you approve the start.
- No product code before the implementation checklist is approved.
- No test code from QA before the test checklist is approved.
- QA runs nothing before the engineer marks the implementation done.

Who may touch what:

- The principal writes neither product code nor tests, and does not fix what it rejects.
- The engineer owns the product code. It may write unit tests for its own code, but
  not the tests in QA's checklist, and it never edits a QA test to make it pass.
- QA owns the tests in its checklist and never changes product code.
- A reviewer judges from the files and the diff, never from the author's summary.

Special cases:

- **QA cannot run the tests at all** (no documented command, or it is broken): QA
  writes `Verdict: blocked`, says what it tried and tells the principal, who asks you.
  It never reports "no
  regressions" for tests it did not run.
- **The engineer thinks a QA test is wrong:** it writes its reason under
  `## Disputed tests` in `test-checklist.md`. QA decides against the plan. If the
  engineer still disagrees, the principal rules, and that ruling is final.

QA learns how to run and where to add tests from the repo itself: `CLAUDE.md`, the
README, CI configuration and the existing tests. The better those are, the better QA is.

## Where the task files are

Outside the repo, in your home folder:

```
~/.crew/<repo>/<task>/
  sessions.md         which session holds which role, with its Claude session id
  plan.md             the task, its scope and the plan
  impl-checklist.md   the engineer's steps and the principal's verdicts
  test-checklist.md   QA's cases, the engineer's gaps, the principal's verdicts
  qa-report.md        what QA ran and the result
  questions-<role>.md the engineer's and QA's questions, with the principal's answers
  standup-<role>.md   each role's report from the latest standup
  standup.md          the principal's summary of the latest standup
~/.crew/<repo>/repo.txt   the path of the repo this folder belongs to
```

`<repo>` is the repo's folder name plus six characters that keep two repos with the
same name apart, for example `~/.crew/my-app-3fa9c1/battery-fix/`. Each session is
told the exact path when it takes its role, so you can also just ask it.

Each line of `sessions.md` names one session:

```
engineer: battery-fix-engineer [c7a48d] session abbe8156-65c9-4d92-a0d8-1de38e9e1c72
```

- `battery-fix-engineer [c7a48d]` is the address the roles use to message each other.
  The short id in brackets comes from Claude Code's session list and changes each time
  the session is reopened.
- The id after `session` is Claude Code's own Session ID, the one `/usage` shows on its
  Status tab in that terminal. The plugin does not make ids up. This one never changes,
  so it tells you which terminal a line belongs to.

What this gives you:

- Nothing from a task shows up in `git status` or gets committed by accident.
- Sessions in different git worktrees of one repo share the same task folder.
- The files stay after the sessions are closed, until you run
  [`/crew:cleanup <task>`](#cleaning-up-a-task).

What to know:

- The files do not travel with the repo. To keep a plan or report with the code, copy
  it in yourself or ask the engineer: the principal cannot write into the repo.
- **Permission modes:** in auto mode nothing is asked. In manual or accept-edits mode a
  session asks once for access to the folder; allow it for the session, or start the
  session with `claude --add-dir ~/.crew`.
- Tasks started with plugin 0.5.0 or earlier kept their files in `docs/workflow/<task>/`
  inside the repo. They are not moved.

Useful commands:

```bash
ls ~/.crew/*/                      # every task, per repo
cat ~/.crew/*/repo.txt             # which folder belongs to which repo
cat ~/.crew/my-app-3fa9c1/battery-fix/qa-report.md
```

## Coming back to a task

- **Reopen a closed session:** `claude --resume battery-fix-engineer`, or
  `claude --resume <session id>` with the id from `sessions.md`. The role comes back by
  itself, and the session updates its line in `sessions.md`.
- **Or start fresh in that role:** open a new terminal and type the role command again.
  The session reads the task folder, tells the others it joined, and the task carries
  on from where the files say it stands.
- **After `/compact`:** the role comes back by itself.
- **After `/clear`:** the role is gone. Type the role command again.

## Cleaning up a task

When a task is finished and you no longer need its plan, checklists and report:

```
/crew:cleanup battery-fix
```

Type it in the principal's terminal, or in any session in the same repo that holds no
role. The engineer's and QA's terminals cannot ask you to confirm, so there the command
deletes nothing.

1. It shows what is stored for the task: the folder, each file with its size, and the
   task's status.
2. It asks you once to confirm. Deletion cannot be undone. It tells you if the task
   does not look finished, or if one of its sessions is still open.
3. After you confirm it deletes the task's folder under `~/.crew/` and the plugin's
   role records for that task. When it was the repo's last task, the repo's folder
   under `~/.crew/` goes too.

`/crew:cleanup` with no task name lists the tasks stored for the repo and deletes
nothing.

What it does not delete: anything in your repo, and the sessions' own conversation
history, which Claude Code keeps and cleans up by itself. Close the task's sessions
before or after; a session whose task was cleaned up has nothing left to work from.

## Several tasks at once

The task name is the key. Each task has its own three sessions and its own folder, and
tasks never talk to each other:

- A session holds one role on one task. For another task, open new terminals, or run
  `/clear` in a session and then the role command for the new task. A second role
  command in a session that still holds a role is refused.
- A role session cannot message a session that belongs to another task, in any form.
  The plugin blocks the send. Crew notices are held tighter still: they go only to
  the session listed for the role in the sender's own `sessions.md`, by short id.
- If a notice for another task does arrive (for example from a stale `sessions.md`
  line), the receiving role does not act on it and tells you.

## When something stalls

After every handoff a role tells you what it sent, to whom, and what should appear
next. If that does not appear, look at the terminal it named.

| What you see | Why | What to do |
|---|---|---|
| A role says another role cannot be reached | That terminal is closed | Reopen it (`claude --resume <task>-<role>`) or type its role command in a new terminal |
| Nothing happens after a notice was sent | The receiving session is waiting in a dialog or a permission prompt | Answer the dialog in that terminal |
| Same, and no dialog | The receiving session is in plan mode | Switch it out of plan mode; role sessions must never be in plan mode |
| Engineer or QA says "start the principal first" | It was opened before the principal | Open the principal; it finds them in `sessions.md` |
| Everyone has joined and nobody moves | You have not approved the start | Approve it in the principal's terminal |
| You cannot tell where the task stands | A handoff may have gone nowhere | Type [`/crew:standup`](#standup-where-the-task-stands) in the principal's terminal |
| A role says the plugin blocked a message | It addressed a session outside its task, or by a stale name | Let it re-read `sessions.md`; a reopened role has a new short id there (its session id stays the same) |
| A role asks for permission to read `~/.crew/...` | The session is in manual or accept-edits mode | Allow the folder for the session |
| "This session already holds the … role" | A session works one role on one task | Open a new terminal, or `/clear` and retype |
| The engineer or QA warns about its model | The session runs a different model from the one the role expects | `/model`, or carry on |
| QA reports `Verdict: blocked` | It could not run the repo's tests | Tell QA how to run them, or document it in the repo's `CLAUDE.md` |

## Only the principal asks you

The plan comes from the principal, so the engineer and QA follow it and do not come to
you with questions. Every question to you appears in the principal's terminal.

- **The plan or the repo decides it:** the engineer or QA decides, carries on and notes
  the choice in its checklist.
- **It does not:** the role writes the question in `questions-<role>.md` in the task
  folder, tells the principal, and carries on with everything that does not depend on
  the answer.
- **The principal answers** from the plan without asking anyone when the plan decides
  it. Only when it does not does the principal ask you, in its own terminal, and it
  records your decision in the plan.
- **QA's dead ends** (tests that cannot be run, two failed runs) also go to the
  principal, who brings them to you.

The plugin blocks the question dialog in the engineer's and QA's sessions, so this
holds even when another skill or your own Claude settings tell every session to ask.

What it does not cover: **permission prompts**. Those belong to Claude Code, each
session shows its own, and the principal cannot approve one for another session. To
keep the engineer and QA from stopping on them, start those sessions in auto mode.

An answer from the principal approves nothing: the start, the checklist verdicts and
the QA verdict stay where the flow puts them.

## Standup: where the task stands

Type this in the principal's terminal at any time:

```
/crew:standup
```

It works like a daily standup. Every role reports its own work, and the principal
gives you one summary. It takes no task name: the principal holds the standup for its
own task and no other.

1. The principal writes its own report and asks the engineer and QA for theirs. It
   tells you at once who was asked, who has not joined and whose terminal is closed.
2. Each role writes its report: what is **done**, what is **in progress**, what is
   **pending**, and who it is **waiting on**.
3. When all reports are in, the principal checks them against the task files, writes
   the summary and gives it to you: where the task is in the flow, each role's
   progress, and what is needed from you.
4. The engineer and QA get the summary too, so everyone has the same picture.

What to know:

- **It is read-only.** A standup starts no step and approves nothing. A role whose turn
  it is lists that step as pending and does not do it because of the standup.
- **A role that does not answer** is waiting in a dialog, a permission prompt or plan
  mode. Look at that terminal, or tell the principal "report now": it then marks that
  role `no report` and fills it in from the task files.
- **Where the reports are:** `standup-<role>.md` per role and `standup.md` for the
  summary, in the task folder. Each standup replaces the previous one.
- Typed in the engineer's or QA's terminal, the command only tells you to use the
  principal's terminal.
- Roles opened with plugin 0.9.0 or earlier do not take part until you reopen them
  (`claude --resume <task>-<role>`).

## Asking for more after the start

The principal plans and never does the work, also when you ask it directly. Whatever
you ask it for after the start ("build the profiler image and flash it", "also handle
the empty list") becomes a plan change:

1. The principal clears it with you by reading and asking. It does not build, run or
   edit anything to find out: if a fact needs a run, that run is the change.
2. Once you agree it appends `## Change <n>` to `plan.md` and notifies the engineer,
   and QA unless the change only runs things (a build, a flash, a capture).
3. The engineer writes its steps, the principal reviews them, the engineer does the
   change and writes the results under `## Change <n> done` in `impl-checklist.md`.
4. QA tests it when files changed, and the principal reports back to you.

`/crew:continue` lists a task as unfinished while a change is open.

A session stays the principal after the closing report: the block on its edits and the
reminder last until you run `/clear` in it or delete the task with `/crew:cleanup`.
For work outside the crew, use another terminal.

## More than one engineer and QA

In team mode a task can have up to 5 engineers and 2 QA. You do not set the number:
the principal works it out while it plans.

- **Sizing.** The principal splits the work into parts along file boundaries and counts
  how many can go at the same time: no shared file, neither needs the other's result,
  and nothing shared that only one can use (a device, a port, a build folder). That is
  the number of engineers. One engineer and one QA stays the default; a second QA comes
  only with three or more engineers.
- **In the plan.** Each part is a section of `plan.md`:

  ```
  ## Part 2: the export command
  Engineer: engineer-2
  QA: qa
  Files: src/export/, docs/export.md
  ```

  The principal tells you the split when it asks for the start. Approving the start
  approves the team.
- **Names and files.** `engineer`, `engineer-2` … `engineer-5`, `qa`, `qa-2`. Each
  engineer has its own checklist (`impl-checklist-engineer-2.md`) with the same gates
  as before.
- **One checkout.** All of them work in the same folder and nobody commits. QA's run
  waits until every engineer is done, because a run in between would see unfinished
  edits. `qa-2` writes tests; only `qa` runs them and writes the one `qa-report.md`.
- **Something new while an engineer is busy.** The plan change names its engineer. It
  waits for a busy engineer when it touches that engineer's open files or needs its
  result. Otherwise a free engineer takes it, or the principal spawns a new one when
  the change is worth a session of its own. The principal tells you who takes it and
  why; it does not ask first, and you can overrule it in your next message.
- **Coming back.** `/crew:continue` reads the team from `plan.md` and brings back only
  the engineers that still have open work.

Each teammate is an Opus session, so a team of seven costs seven sessions. The
three-terminal way stays one engineer and one QA.

## What is enforced, and how

Checked by the plugin's hook, in code:

- A role command without exactly one valid task name is refused.
- A session keeps one role on one task, and the way it started (three terminals or a team).
- `/crew:doctor` changes only two keys of your settings file, only after you
  confirm, and never from an engineer's or QA's session.
- Team mode: `/crew <task>` stores nothing while agent teams are off. The engineer
  and QA cannot be spawned before `plan.md` carries `Start: approved by the user`,
  while the principal is in plan mode, or a second time under a name that is on the team.
- Team mode: a team has at most 5 engineers and 2 QA, and a numbered teammate
  (`engineer-2`, `qa-2`) is spawned only when a part or a plan change in `plan.md`
  names it.
- Team mode: a notice goes to the team name of the role it names, under the sender's
  own role. A teammate cannot open a question dialog to you.
- A crew notice can only be sent by a session that holds a role, for its own task,
  under its own role, to the session its task lists for the target role, pointing at a
  file in its task folder.
- A role session cannot send any message to a session listed for another task.
- The principal, and any subagent of its own, cannot edit or create a file outside the
  task folder (its plan-mode plan and its memory excepted). Every message you type to
  the principal carries a one-line reminder that it plans and hands the work on.
- The engineer's and QA's sessions cannot open a question dialog to you. Only the
  principal's can.
- The role and the task folder are given back to the session after resume and compaction.

Followed by the roles from their instructions:

- The gates and the ownership rules in [the flow](#the-flow-step-by-step).
- Acting only on notices for their own task from a session listed for it.
- Never approving anything from a message. Only you approve the start.
- With several engineers: each staying inside the files of its own parts, and QA
  running only when every engineer is done. In its own pane a teammate looks the same
  to the plugin as every other teammate of its role, so the plugin cannot hold this.
- The principal's estimate of the team size. The plugin holds who may be spawned,
  never whether the split was wise.
- The principal running nothing itself. Shell commands are not blocked, because the
  principal needs the shell to read the diff: a build, a flash or a file changed
  through the shell is held by its instructions and the reminder only.

The full rules the roles read are in `crew/RULES.md`.

## Settings and limits

- **Models:** a role does not switch the model. The principal runs on whatever model
  the session has. The engineer and QA warn once when their session runs a different
  model from the one they expect.
- **Permission mode:** use the same mode for all three sessions, never plan mode.
- **`CREW_DOCTOR_SETTINGS`:** points `/crew:doctor` at another settings file
  than `~/.claude/settings.json`. Meant for testing.
- **`CREW_HOME`:** set this environment variable to keep task files somewhere
  other than `~/.crew`. It must be the same for all three sessions.
- **Session names:** the role command replaces any name you gave with `-n` or `/rename`.
- **One machine:** the roles reach each other only on the same machine.
- **Other skills:** a role may use other installed skills as its method. The role's
  files, gates and limits win over them.
- **No commits:** no role commits or pushes unless you ask it to.
- **Team mode is built on an experimental feature.** Agent teams may change. Teammates
  are not restored when the principal's session ends. In a pane, the engineer and QA
  run on the plugin's agent definition instead of Claude Code's default system prompt.
  For a teammate in its own pane the plugin checks a notice's form and address, not
  its task folder.

## Developing the plugin

```
crew/
  .claude-plugin/plugin.json
  RULES.md                          the shared rules, read by every role
  skills/<role>/SKILL.md            the three role texts
  hooks/hooks.json                  wires the hook to three events
  hooks/role-hook.js                records the role, names the session, creates the
                                    task folder, restores the role, guards messages
  hooks/cleanup.js                  lists and deletes a task's stored files
  hooks/continue.js                 finds the task to continue and says where it stands
  skills/continue/SKILL.md          the continue command
  skills/cleanup/SKILL.md           the cleanup command
  skills/standup/SKILL.md           the standup command
  hooks/role-hook.test.js
```

Run the tests:

```bash
node --test crew/hooks/role-hook.test.js
```

Try a change without installing anything:

```bash
claude --plugin-dir /path/to/this/repo/crew
```

You can also add your clone as the marketplace
(`claude plugin marketplace add /path/to/this/repo`). Claude Code then runs the plugin
live from that folder, so whatever is checked out there is what every session runs:
keep `main` checked out with a clean working tree, and edit on a branch only while no
role session is running. A marketplace name can be added once, so use either the
clone or the GitHub source for `hien-tools`, not both.

To release a change: bump `version` in `crew/.claude-plugin/plugin.json`, commit,
push, and run the two update commands from [Install](#install) on each machine.

How the design was reached and what was tested live is in `docs/`.
