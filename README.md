# Crew for Claude Code and Codex

Crew gives a planning lead, engineers and QA a shared plan, checklists and evidence.
Each host uses its own team, commands and task storage. Never run two teams against
the same product files at once.

## Codex CLI

Tested with Codex CLI 0.179.0 and Node 26 on macOS. From a local checkout of this repository run

```sh
codex plugin marketplace add "$PWD"
codex plugin add crew@hien-tools
```

Open Codex in the project, review the six Crew hooks in `/hooks`, trust them and restart.
Use a persistent session with native subagents enabled. Run `$crew doctor` to check
prompt hook delivery, Node, Crew version and availability of brainstorming. This command
does not test every hook or change settings. Allow enough native threads for the whole
team. The full five-engineer, two-QA roster was probed with `-c agents.max_threads=8`.

**If every command answers "Crew is busy".** Codex stops a hook that runs longer than its
time limit, and it can stop it while the hook holds Crew's lock or clears a dead holder's.
Up to 2.2.0 the limit was 10 seconds, which a heavily loaded machine reaches, and what a
stopped hook left stayed until, with no Codex command running, you removed
`~/.codex/crew/.lock` and every folder `~/.codex/crew/.lock.<number>` by hand. Since 2.2.1
the limit is 30 seconds, and the next hook clears what a stopped one left, at the latest
35 seconds later. If Codex asks you to review the hooks again after the update, the time
limit is what changed.

You choose the model and effort of the engineer and QA: say it in the request, or pick
it when the lead suggests one before the start. The default is `gpt-6.2-sol` with low
reasoning effort. The lead keeps its selected model and effort. If upgrading with workers
from before 1.2.0, stop their work and use `$crew restart` to rebuild the team.

Crew asks for decisions through Codex's native picker. Plan mode uses
`request_user_input` and Default mode uses `request_user_input_async`.
Choose **Hold** to stop or **Confirm** to authorize the displayed action.
Typing `approve start` or appending `confirm` to an older command only requests the picker.

1. Type `$crew battery-fix` or `$crew fix battery reporting on wake`.
   Confirm a generated name in the picker. The hook checks that the lead
   read the complete brainstorming skill when found. Review the design and plan.
2. Approve the design, then choose **Confirm** in the separate start question.
   Leave Plan mode before worker dispatch. The lead assigns native engineers
   and QA. Review, repair, rerun and cleanup follow [Crew rules](crew/RULES.md).
3. Use `$crew status` for the dashboard, `$crew visualize` for [the office](#the-office), `$crew standup` for blockers and
   `$crew estimation` then `$crew estimation report` for estimates. Use `$crew tasks` for
   [every task on this machine](#every-task-on-this-machine), of Codex and of Claude Code; it needs no task in the session.
4. Use `$crew pause` and `$crew continue`. Running commands can finish. To restart,
   use `$crew restart`, exit the old CLI, reopen in the same checkout and use
   `$crew continue battery-fix`. In a fresh session `$crew continue` lists tasks.
   If a launch was cancelled or replies are missing, Crew lists the affected workers.
   Check that their commands have stopped. Only then use
   the `$crew restart` picker to abandon those replies and revoke the old
   lead and workers. Continue in a fresh session. Running shell commands may outlive
   their workers.
5. After passing QA, cleanup and closure, use `$crew new-task next-name`.
   Codex preserves closed plans. Use a new task for later changes.
   `$crew cleanup` opens the current task's confirmation picker. A fresh session
   can also clean up a closed, settled task by name.
   Review the folder before confirming `$crew cleanup battery-fix`. This deletes
   the closed task's evidence permanently and leaves product files alone.

Codex uses `.crew-codex/<task>` and session records under `$CODEX_HOME/crew`
(default `~/.codex/crew`), including a repository-specific fallback for read-only
roots. Claude keeps its own `.crew` records. A task changes tool only with `migrate`:
see [Moving a task between Claude Code and Codex](#moving-a-task-between-claude-code-and-codex).
There is no other cross-platform discovery or onboarding. Independent Codex terminals and separate worker panes are
unsupported. Workers report to the lead through native replies.

**Experimental Codex transfer.** Use two clean checkouts at the same commit and
the same enabled plugin version. Run `$crew teleport host /absolute/checkout`,
review the task Markdown and evidence files and destination, then confirm in the picker.
Only task Markdown and evidence travel over SSH. No Git commit, push, checkout or automatic
remote launch occurs. Review the plan on the destination, open Codex there, type
`$crew import battery-fix`, confirm import, then separately approve start. If SSH drops,
Crew tries to withdraw the incomplete copy. A “Not moved” result leaves the source
paused and safe to retry. If the result is uncertain, inspect the destination from a
separate terminal. If the task arrived, continue there and leave the source held.
If you have verified the receiver stopped and no destination task exists, run
`$crew teleport cancel` in the original lead and confirm in the picker. Then continue locally or retry.
Never confirm cancellation while the remote state is unknown.

**Guard limits.** Hooks check native worker assignments, tool targets, start
approval, pause, patch paths, checklist verdicts, cleanup and handoff receipts.
Shell behavior, test ownership, review quality and the sequence of QA runs also
depend on following the skill. Hooks are workflow checks, not a sandbox.
Use trusted checkouts. Keep the plugin enabled throughout the task.

Run both test suites from the repository root with
`node --test crew/hooks/*.test.js crew/codex/*.test.js`.
See the [verification record](docs/crew-codex-proof.md).

## Claude Code

A Claude Code plugin that runs one task as a small team: a lead who plans
and reviews, an engineer who builds, and a QA who tests. You talk to the lead. The
roles hand work to each other.

Two ways to start a task:

- **One terminal:** `/crew <task>`. The session becomes the lead. Once you
  approve the start, it opens the engineer and QA itself, each in its own pane. Needs
  Claude Code's agent teams, which are experimental: see [Team mode](#team-mode-one-terminal).
- **Three terminals:** one role command in each. Needs nothing extra.

| Command | Role | What it does | Expected model |
|---|---|---|---|
| `/crew <task>` | Main session and team lead | The lead below, in team mode: it spawns the engineer and QA after you approve the start. Type a request instead of a name (`/crew review the watchface \`Goldfish Bowl\` ...`) and the lead takes it as your first message, under a working name made from it (a phrase in quotes or backticks first, else its first words that say something; accents dropped; `task` when no word is usable; `-2` if that task exists). When the requirements are clear and the plan is ready, the lead asks you for the task's name (two or three suggestions, or type your own: one word of letters, digits, dot, dash and underscore) and renames the task and its folder before it asks for the start; the session takes its new title, `<name>-lead`, with your next message. Nobody is spawned under a working name, whichever session leads the task. | any |
| `/crew:lead <task>` | Main session | Defines the task with you, writes the plan, reviews both checklists, reports at the end. Plans only: writes no code and runs nothing. | any |
| `/crew:engineer <task>` | Engineer | Writes the implementation checklist, implements after approval. | Opus 5.6 |
| `/crew:qa <task>` | QA | Writes the test checklist, adds the tests after approval, runs them and the existing suite. | Opus 5.6 |
| `/crew:standup` | none | In the lead's terminal: every role reports what is done and what is pending, and the lead gives you the summary. | any |
| `/crew:status` | none | In the lead's terminal: a link to the live dashboard (a kanban of the task), to open in your browser, then the progress block (goal, done, left, now, next, later) and who waits. The plugin answers it itself, without a model call. Reads the task files only. | any |
| `/crew:tasks` | none | In any session, with or without a role: lists every Crew task stored on this machine, of Claude Code and of Codex, grouped by repo, each with one status (planning, in progress, paused, passed, handed over, done, moved). It only reads, and the plugin answers it itself, so it costs no model turn. See [Every task on this machine](#every-task-on-this-machine). | any |
| `/crew:visualize` | none | In the lead's terminal: a link to the office, a page that shows the team as a small pixel-art office and follows the task live. For fun: the page only reads, and watching it costs no model turn. See [The office](#the-office). | any |
| `/crew:pause` | none | In the lead's terminal: every engineer and QA stops where it is and waits, and the plugin holds everyone, until `/crew:continue` there. See [Pausing a task](#pausing-a-task). | any |
| `/crew:estimation` | none | In the lead's terminal: when the whole task will be done. Every engineer and QA estimates its open cards, the plugin checks the guesses against their measured pace, and the lead gives you the total and each card's hours. See [Estimation](#estimation-when-will-it-be-done). | any |
| `/crew:teleport [host] [path]` | none | In the lead's terminal: moves the task to another machine over ssh and starts its lead there. See [Teleporting a task to another host](#teleporting-a-task-to-another-host). | any |
| `/crew:migrate [task]` | none | In the lead's terminal: hands the task over to Codex. In a new session, with the task's name: takes one over from Codex and leads it. See [Moving a task between Claude Code and Codex](#moving-a-task-between-claude-code-and-codex). | any |
| `/crew:handoff [task]` | none | Writes everything a new team needs into the task's files, then lets go, so that a crew team can join later in either tool. In a plain session: all of it from the conversation. In the lead's terminal: every teammate writes its part, then the team stops. See [Handing work over to a team that comes later](#handing-work-over-to-a-team-that-comes-later). | any |
| `/crew:restart` | none | In the lead's terminal: relaunches the team so a Claude Code update ("Restart to update") takes effect. See [Restarting for an update](#restarting-for-an-update). | any |
| `/crew:new-task [task, or your request]` | none | In the lead's terminal, once its task is closed: opens the next task in the same session, so the conversation is kept. See [The next task in the same session](#the-next-task-in-the-same-session). | any |
| `/crew:continue [task]` | Main session and team lead | In the terminal of a lead whose task is paused: ends the pause. Otherwise brings a stored task back in one terminal: lists the repo's unfinished tasks, takes the lead's role on one, and spawns the engineer and QA again. | any |
| `/crew:onboard <task>` | lead | In a plain session that already leads a task: it becomes the lead of a team, the other sessions each leave a file, and fresh teammates start from it. To keep the old sessions instead, see [Onboarding](#onboarding-a-task-from-plain-sessions). | any |
| `/crew:cleanup <task>` | none | Deletes a task's stored files after you confirm. | any |
| `/crew:doctor` | none | Checks that everything is current: this machine for team mode (settings, environment, terminal) and, in the lead's terminal, the task's layout. Converts an old task and adds the settings after you confirm; run it until it says `PASSED`. | any |

`<task>` is a short name you choose, for example `battery-fix`. It is the key that ties
the three sessions together. Use letters, digits, dot, dash and underscore.

## Contents

- [Requirements](#requirements)
- [Install](#install)
- [Quick start](#quick-start)
- [Team mode: one terminal](#team-mode-one-terminal)
- [The flow, step by step](#the-flow-step-by-step)
- [Where the task files are](#where-the-task-files-are)
- [The brief: a long task stays small](#the-brief-a-long-task-stays-small)
- [Coming back to a task](#coming-back-to-a-task)
- [Bringing an old task up to date](#bringing-an-old-task-up-to-date)
- [Onboarding a task from plain sessions](#onboarding-a-task-from-plain-sessions)
- [Requirements through the brainstorming skill](#requirements-through-the-brainstorming-skill)
- [No junk left on the drive](#no-junk-left-on-the-drive)
- [Cleaning up a task](#cleaning-up-a-task)
- [Several tasks at once](#several-tasks-at-once)
- [Every task on this machine](#every-task-on-this-machine)
- [When something stalls](#when-something-stalls)
- [Only the lead asks you](#only-the-lead-asks-you)
- [Standup: where the task stands](#standup-where-the-task-stands)
- [Status: ask the lead](#status-ask-the-lead)
- [See the progress](#see-the-progress)
- [The dashboard](#the-dashboard)
- [The office](#the-office)
- [Pausing a task](#pausing-a-task)
- [Estimation: when will it be done?](#estimation-when-will-it-be-done)
- [Teleporting a task to another host](#teleporting-a-task-to-another-host)
- [Restarting for an update](#restarting-for-an-update)
- [The next task in the same session](#the-next-task-in-the-same-session)
- [Handing work over to a team that comes later](#handing-work-over-to-a-team-that-comes-later)
- [Moving a task between Claude Code and Codex](#moving-a-task-between-claude-code-and-codex)
- [The goal and the Later list](#the-goal-and-the-later-list)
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
- The superpowers plugin (`superpowers@claude-plugins-official`). Claude Code installs it
  with Crew: see "Superpowers comes with Crew" below.

## Install

Inside Claude Code:

```
/plugin marketplace add hiennguyenle/crew
/plugin install crew@hien-tools
```

Or from a shell:

```bash
claude plugin marketplace add hiennguyenle/crew
claude plugin install crew@hien-tools
```

Then restart open sessions. The repository is private, so the machine needs git access
to it (for example `gh auth login`, or an SSH key and
`git@github.com:hiennguyenle/crew.git` as the marketplace source).

To update later:

```bash
claude plugin marketplace update hien-tools
claude plugin update crew@hien-tools
```

The update from 1.x to 2.0.0 needs one more line first: see
[Superpowers comes with Crew](#superpowers-comes-with-crew).

### Superpowers comes with Crew

From 2.0.0 Crew needs the superpowers plugin. The lead works a new task out with you
through its brainstorming skill and shows you its pages (see
[Requirements through the brainstorming skill](#requirements-through-the-brainstorming-skill)).
Crew names superpowers as a dependency, so installing Crew installs superpowers too.
What follows was checked on Claude Code 2.1.358.

- **The machine must know the marketplace that lists superpowers**,
  `claude-plugins-official`. Where it does not, the install of Crew ends with
  `dependency "superpowers@claude-plugins-official" was not installed (no marketplace you
  have added lists it)`, and `claude plugin list` shows Crew as `failed to load`. Add the
  marketplace, and Claude Code installs superpowers at once:

  ```bash
  claude plugin marketplace add anthropics/claude-plugins-official
  ```

- **An update from 1.x does not install superpowers.** `claude plugin update` ends
  with `1 dependency still unresolved: superpowers@claude-plugins-official`, and
  `claude plugin list` shows Crew as `failed to load` until superpowers is there. On a
  machine with Crew 1.x, install superpowers first (and add its marketplace before
  that, with the line above, where the machine does not know it):

  ```bash
  claude plugin install superpowers@claude-plugins-official
  claude plugin marketplace update hien-tools
  claude plugin update crew@hien-tools
  ```

  Then restart open sessions. If you updated Crew first, the first of the three lines
  is the one that is missing.
- **Superpowers cannot be disabled while Crew is enabled.** Claude Code refuses with
  `superpowers is still required by crew`. To switch both off, disable Crew first.
- **After you uninstall Crew**, `claude plugin prune` removes a superpowers that was
  installed only for Crew.
- Every session then carries superpowers' own start text as well as Crew's.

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
- The engineer and QA run on the model and effort you choose, by default Opus 5.6 with
  medium effort (see [Settings and limits](#settings-and-limits)).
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

**Coming back**

- **After `/compact`:** the role and the team come back by themselves.
- **After switching accounts, or with a forked session:** in a fresh terminal run
  `claude --resume <task>-lead`. If the session belongs to the other account, Claude Code
  asks; choose "Copy to <account> and continue". The copy is a new session, and with its
  first prompt it takes the lead role and the name `<task>-lead`, also while the old lead
  still runs. The engineer and QA cannot follow: they take orders only from the session
  that spawned them. So the copy spawns its own, from the task files, and the cmux split
  opens with that spawn. If it has not, type `/crew:continue` in the copy: in a session
  that already leads the task it spawns every engineer and QA its team lacks. The old lead is told to stop its teammates: its spawns, its
  notices to them and its writes in the task folder are refused from then on. Close its
  terminal and its engineer and QA panes; until then two crews work on the task.
  A `claude -p` or SDK fork takes nothing.
- **The lead's session is open twice** (`claude --resume <task>-lead` while the old
  terminal still runs it, on the same account): the old process holds the team, and its
  engineer and QA take orders only from it. The new one is told so with its next prompt,
  and the lead asks you once whether to bring the team here. On yes it runs one plugin
  command: it stops the old process and its teammates (an edit in hand there is cut off),
  sets the old team file aside, and gives the spawn requests; the lead spawns the engineer
  and QA in this process, and they carry on from the task files.
- **After the lead's terminal was closed:** open a terminal in the repo, start
  `claude` and type `/crew:continue`. It lists the repo's tasks that QA has not passed
  and where each stands (start, checklists, implementation, QA verdict). With one
  such task, or with a name (`/crew:continue battery-fix`), the session becomes the
  lead, reads the task files, and spawns the engineer and QA again. With several
  it shows the list and you choose; each further task needs its own terminal.
  On a task that has passed it spawns nobody: the lead gives you the closing report,
  and spawns again only when you ask for more.
  - Nobody's conversation comes back this way: all three carry on from the task
    files, and a role has lost what it had in mind in the middle of a step. To keep
    the lead's conversation, run `claude --resume battery-fix-lead`
    instead and type `/crew:continue` there: it then only brings back the engineer and
    QA.
  - A task whose lead is running in another terminal is not taken: the command
    stores nothing and names the session that leads it. Close that terminal first.
    `/crew <task>` and `/crew:onboard <task>` refuse such a task the same way.
    Typed without a name, the command does not take a task either whose lead's
    team still lists a teammate.
  - Before it spawns, the lead asks you once if another session still holds the
    task or the task was run in three terminals. Close those first: two crews on one
    task write over each other. If you say that another session still holds the
    task, this one gives it back and holds none.
  - A task from before crew is not in the list: take it over with
    `/crew:onboard <task>` in the session that led it.
  - If an old engineer or QA pane is still open, close it first.
- **After the host went down** (a power cut, a crash, a restart nobody planned): no hook
  runs at that moment, so nothing can be told then. The task files stay as they were
  written. There are two ways back, in a terminal in the repo:
  - `claude --resume <the lead's session id>`, then `/crew:continue`: the old lead comes
    back with its conversation and spawns its engineer and QA again.
  - `claude`, then `/crew:continue <task>`: the new session becomes the lead from the
    task files. It asks you first whether the old lead's terminal is closed.

  Crew shows what to type, in two places:
  - **At a normal exit** of a lead whose task is not finished, below Claude Code's own
    lines:
    `Crew task <task> is not finished. To bring the crew back: claude --resume <session id>, then type /crew:continue`.
    Claude Code puts a line `SessionEnd hook [...] failed:` above it. That is how it
    shows a hook's line at exit: nothing failed.
  - **At the next start** of `claude` in that repo, for each unfinished task whose lead
    is not running:
    `Crew task <task> has no lead running. To bring the crew back: claude --resume <lead's session id>, then type /crew:continue. Or type /crew:continue <task> in this session.`
    It names three tasks at most, costs no model turn, and shows at each start until
    the task has a lead again, is closed or is removed.

  After a restart the old lead's process number can belong to another program. A process
  that started after the session's record is not read as that session, so a number
  alone holds no task, and `/crew:continue <task>` is not refused because of it.
  An engineer or QA that joins a task with its checklist on file is told to look at what
  is on disk for its first open step (`git status`) and to keep what is there and right.

  Limits: Codex leads and tasks run in three terminals get neither line. Crew does not
  repair files that a power cut damaged: an empty `plan.md` reads as "start not
  approved", an empty checklist as "not reviewed". A lock file that a cut-off git command
  left behind (`.git/index.lock`) is yours to remove.

  On Linux the rule leans on the host's clock. If the clock is set forward by more than
  5 seconds while a lead runs (a paused virtual machine, a large time correction), that
  lead reads as not running. `/crew:continue <task>` and `/crew <task>` in another
  session are then not refused: they ask first whether the old terminal and its panes
  are closed. Answer no while that lead is at work.
- **A pane was closed by hand, or a role is stuck:** tell the lead. It stops that
  teammate and spawns it once more.
- **The team cannot be brought back** (agent teams changed, or are off): the task is
  not lost. Open three terminals and type the three role commands for the same task.
  Each role reads the task folder and carries on. Use one way at a time.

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
see [What is enforced, and how](#what-is-enforced-and-how).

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

## Where the task files are

In the repo's top folder, in a folder git ignores:

```
<repo>/.crew/<task>/
  sessions.md         which session holds which role, with its Claude session id
  plan.md             the task, its scope and the plan
  impl-checklist.md   the engineer's steps and the lead's verdicts
  test-checklist.md   QA's cases, the engineer's gaps, the lead's verdicts
  qa-report.md        what QA ran and the result
  later.md            wishes the goal does not need, kept for a later task
  questions-<role>.md the engineer's and QA's questions, with the lead's answers
  standup-<role>.md   each role's report from the latest standup
  standup.md          the lead's summary of the latest standup
  layoffs.md          from before 0.33.0: seats closed on purpose; "<name>: back" reopens one
  before-crew-<role>.md  what a session from before crew did and knows (/crew:onboard)
  report.html         written by /crew:status: the task as one page to read in a browser
  idle/               written by the plugin: each role's brief, when each teammate
                      last stopped, and which tmux server they run in
<repo>/.crew/.gitignore   written by the plugin: it ignores everything in .crew
```

`<repo>` is the repo's top folder: the main checkout, also for a session in a subfolder
or in a linked worktree. Outside a git repo it is the folder the session started in.
Each session is told the exact path when it takes its role, so you can also just ask it.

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

- The files are next to the code, and nothing from a task shows up in `git status` or
  gets committed by accident: `.crew/.gitignore` ignores the whole folder, and no
  tracked file of your repo is changed for it.
- Sessions in different git worktrees of one repo share the same task folder.
- The files stay after the sessions are closed, until you run
  [`/crew:cleanup <task>`](#cleaning-up-a-task).

What to know:

- The files do not travel with the repo: git ignores them, so a push or a clone carries
  none. To keep a plan or report with the code, copy it out of `.crew` yourself or ask
  the engineer: the lead writes only in the task folder.
- **Git commands that take ignored files** would remove the task files: `git clean -x`
  (or `-X`) and `git stash -a`. The roles are told never to run them. `git clean -fd`
  and `git stash -u` leave `.crew` alone.
- **Older tasks:** a task started before 0.22.0 stays in `~/.crew/<repo>/<task>/`, where
  `<repo>` is the folder name plus six characters (for example
  `~/.crew/my-app-3fa9c1/battery-fix/`). It is continued and cleaned up there; nothing
  is moved unless you run [`/crew:doctor`](#bringing-an-old-task-up-to-date) in its lead. A new task
  also goes there when the repo cannot hold a `.crew` (a read-only
  checkout, a `.crew` that is a link, a repo that is your home folder); the session
  says so.
- **Updating to 0.22.0:** restart every open session after the update. A session that
  still runs the older version would put a new task in `~/.crew` while the others use
  the repo.
- **A task folder that came with the repo** (a copy or a clone that carries
  `.crew/<task>/`): the lead asks you first whether the plan and its approvals are
  yours. The question comes back each time a new session takes such a task up: nothing
  on this machine records your answer; after a compaction or a resume the lead is
  reminded of it. A folder with task files but no `plan.md` is asked about too. If git
  tracks files under `.crew`, the lead
  tells you: the ignore file does not keep tracked files out of commits, and switching
  to a branch that tracks them lets git overwrite your task files of the same name.
- **Permission modes:** in auto mode nothing is asked. In manual or accept-edits mode a
  role may first ask to read the plugin's rules file, which is not in your repo: allow the
  plugin's folder for the session. A session started in the repo's top folder has the
  task folder under its own: accept-edits mode writes the task files without a question,
  manual mode asks for each file, as for any edit. One started in a subfolder or a linked
  worktree, or on an older task in `~/.crew`, asks once for the folder in manual or
  accept-edits mode; allow it for the session.
- **Searching:** Claude Code's `grep -r` from the repo's top folder skips `.crew`,
  because git ignores it, and the `@` file list does not offer its files. The roles read
  their task files by path. To search them yourself, name the task folder:
  `grep -r <word> .crew/<task>`.
- **The same task name in both places** (a session that was not restarted after the
  update can make `~/.crew/<repo>/<task>/` for a task that lives in the repo): the older
  place wins. The session that takes the task up says so and names both folders, and
  `/crew:cleanup <task>` shows both and removes the older one first.
- Tasks started with plugin 0.5.0 or earlier kept their files in `docs/workflow/<task>/`
  inside the repo. They are not moved.

Useful commands:

```bash
ls .crew/                          # this repo's tasks
cat .crew/battery-fix/qa-report.md
ls ~/.crew/*/                      # tasks from before 0.22.0, per repo
```

## The brief: a long task stays small

A task that runs for weeks collects megabytes of reports and logs, far more than a session
can hold. Since 1.6.0 no session reads the task folder through. Each role opens one page
instead, its brief: `idle/brief-lead.md`, `idle/brief-engineer.md`, `idle/brief-qa.md`, or
`idle/brief-engineer-ben.md` for another teammate.

- **What is in it:** where the task stands, the role's open work with its reviews, questions
  without an answer, QA's last report and the plan. Each finished change is one line that
  names its files and lines. Pasted output shows its first and last lines.
- **Its size:** at most 30,000 characters, about 8,000 to 15,000 tokens, whatever the folder
  holds. A young task fits in it whole.
- **After a notice** a session reads only the first part again, where everything that moves
  is: a few thousand characters.
- **It is never out of date.** The plugin builds it from the task files each time it is
  opened. Nothing is deleted or rewritten: finished changes stay in the files, and a session
  reads the lines it needs when its step touches the same code.
- **The limit is held.** A lead, engineer or QA that opens a task file of more than 50 KB
  whole is refused and pointed at its brief; it can read up to 500 lines of it at a time.
- **What this does not cover:** product code, build output and what a session prints with a
  shell command (Claude Code cuts that at about 30,000 characters a command). The rules tell each role to keep long output in `evidence/` and to write
  the path and the result in its report.

A task from before 1.6.0 gets its briefs from its files as they are: at the next
`/crew:continue` or restart of its lead, or with `/crew:doctor` in the lead's terminal, which
also stops a team that still runs on the old rules and brings it back on the new ones. The
lead's own session keeps what it had read before: `/compact` there clears it. On Codex the sessions print the same page with a command from
their note; there the size is held, and the refusal of large files is not.

## Coming back to a task

- **Reopen a closed session:** `claude --resume battery-fix-engineer`, or
  `claude --resume <session id>` with the id from `sessions.md`. The role comes back by
  itself, and the session updates its line in `sessions.md`.
- **Or start fresh in that role:** open a new terminal and type the role command again.
  The session reads the task folder, tells the others it joined, and the task carries
  on from where the files say it stands.
- **After `/compact`:** the role comes back by itself.
- **After `/clear`:** the role is gone. Type the role command again.

## Bringing an old task up to date

A task that was started on an older crew version keeps working where it is. To bring it
to the current layout, type this in the lead's terminal of the task:

```
/crew:doctor
```

The doctor checks the machine as always and, in a lead's terminal, the task too. When
everything is current its last line says `PASSED`; otherwise convert or set up what it
lists and run it again. What it converts in the task:

- **The folder.** A task from before 0.22.0 moves from `~/.crew/<repo>/<task>/` into
  `<repo>/.crew/<task>/`.
- **Old names.** The name older versions used for the lead's role, and the names 0.19.0
  gave the extra engineers and the second QA, become today's (`lead`, `engineer-ben`,
  `engineer-cara`, `engineer-dan`, `engineer-emma`, `qa-tess`): in the task's files, in
  the names of its files and in the plugin's role records.
- **Notes that are read whole.** A team from before 1.6.0 still reads the whole task folder.
  It gets [briefs](#the-brief-a-long-task-stays-small) instead: a `Notes:` line says how
  large the folder is and how little each role reads of it from now on. The notes themselves
  are not changed.
- **Links.** A link inside the task folder is copied as the same link: its target is
  never read or copied, and a relative link keeps its exact text. A task folder that is
  itself a link is not the plugin's to move.
- **Sessions on old rules.** Every engineer and QA is closed and opened again, so it
  reads the current rules and works in the new folder.

How it goes:

1. The lead shows you what will change and asks once. On a no, nothing happens.
2. The lead asks each engineer and QA to pause. Each one finishes the edit in hand,
   ticks what is done in its checklist, writes down exactly where it stopped, and
   replies.
3. The lead stops them, and runs the plugin's script, which converts the task.
4. The lead spawns again who has work open, with the new folder. They carry on from
   their checklists.

What to know:

- **No backup is kept.** The script builds the converted folder next to the task,
  compares every file with the original, sets the original aside and puts the converted
  folder in its place. The original is removed last, once the sessions' records point at
  the new folder. If the script is interrupted or cannot finish, it says so and the lead
  spawns nobody; running `/crew:doctor` again finishes the run or puts the task back as
  it was. `/crew:cleanup <task>` also removes what an unfinished run left next to the
  task, except a task the run had set aside and not yet replaced: that one it names and
  leaves alone.
- **A teammate that does not reply** is waiting in a dialog or a permission prompt. Look
  at its pane, or tell the lead to go on without it: it is then stopped where it is, and
  its checklist says only what it had ticked.
- **In three terminals** the lead cannot close or open the other roles. It asks you to
  close the engineer's and QA's terminals before the conversion, and gives you the
  commands that open them again afterwards (a resumed session needs its role command
  typed again: that ends its pause). A terminal you leave open keeps the folder
  it remembers and can make the old folder again; `/crew:cleanup <task>` then shows both.
- **A folder that cannot move** (the repo cannot hold a `.crew`, or a folder of that
  name is already there) stays where it is; the names are converted in place.
- **Nothing is overwritten.** Where a file with the new name already exists, the old
  file keeps its name, and the lead tells you. A file that is not plain text is moved as
  it is, with no name replaced inside it.
- **Session names do not change.** A lead opened before 0.20.0 is still resumed under
  the name it was given then.
- **A task that has passed** is converted and nobody is spawned.
- The lead of a task in the old place is told about this command when it takes the
  task up, and passes that on once.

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
## Requirements through the brainstorming skill

With `/crew` and `/crew:new-task` the lead works a new task out with you through the
brainstorming skill of the superpowers plugin (`superpowers:brainstorming`) before it
writes the plan: it looks at the code first, asks about what your request leaves open,
plays back what it understood, lays out the ways to build it, and gets the design
approved by you.

- The plugin's note tells the lead to invoke the skill before anything else, and
  repeats it on each of your messages until it has. The plugin refuses the lead's first
  `plan.md` until then.
- The approved design is `plan.md` in the task folder. Nothing is written under `docs/`
  and nothing is committed.
- The lead builds and runs nothing of the product while planning: what must be tried
  first becomes a step for the engineer. The one program it starts is the page server of
  the brainstorming skill (see [The alignment page](#the-alignment-page)).
- Your approval of the design is not the start. The lead then asks for the task's name
  (when it has a working name) and for the start.
- The skill's own next step, a detailed implementation plan, is not taken: the engineer
  writes the steps and the lead reviews them.

Crew does not load without the superpowers plugin (see
[Superpowers comes with Crew](#superpowers-comes-with-crew)). A
task that already has its plan (continued, or taken over with `/crew:onboard`) is left
alone. Three terminals (`/crew:lead`) are not forced: there the skill stays the lead's choice.

### The alignment page

From 2.0.0 the lead shows you a page in your browser at each point where it needs your
agreement. You see the problem, the choices and the lead's suggestion side by side
before you decide.

- **When.** Up to three times: what the lead understood, the ways to do it, and the
  design. The lead may put what it understood on the page of the ways, and when nothing
  is open and there is one sensible way, it is one page. A plain
  clarifying question comes in the terminal, with no page. The first page opens without
  a question: typing `/crew` asks for it.
- **What is on it.** The same three parts every time: the problem, the options and what
  differs, and the lead's suggestion. A part with nothing to say is left out. A page
  explains. It is no prototype of the product.
- **Where you answer.** The page has nothing to click: you answer in the terminal, in
  the question dialog that the lead opens in the same turn. The dialog is complete
  without the page and its question gives the page's address, so you can also decide
  without the browser.
- **No page.** Say "no page" (or "just start") and the lead works in text, as before
  2.0.0. It notes the reason in one line in the task folder (`idle/no-page`).
- **Plan mode.** A lead in plan mode can run nothing, so it shows no page: pages need a
  lead started outside plan mode.
- **On a builder.** A browser does not open over ssh. The page server stays on the
  local address, and the lead gives you the address together with the line that brings
  the port to your machine, `ssh -L <port>:localhost:<port> <host>`.
- **What is held.** The plugin refuses the lead's first `plan.md`, and holds the start,
  until a page was shown or `idle/no-page` says why there is none.
- **Where the pages are, and when they go.** In the task folder, under
  `.superpowers/brainstorm/`, which git ignores with the rest of the task folder. The
  plugin stops the page server when the task gets its name, when you approve the start,
  when the task is closed, when it is cleaned up and when it is migrated.
  `/crew:cleanup` removes the pages with the folder. A task that is migrated to Codex
  leaves its pages behind: they are removed, and Codex shows none.
- **What leaves the machine.** The page server listens on the local address only. The
  lead is told to start it with the skill's logo request switched off
  (`SUPERPOWERS_DISABLE_TELEMETRY=1`) and to load nothing from the web into a page. The
  plugin does not check what a page loads.
- **What it rests on.** The plugin finds the pages and the page server by the file
  layout of superpowers 7.0.2. If a later superpowers moves its files, the plugin's
  refusal says where it looks, and one line in `idle/no-page` lets the plan through.
- **Codex.** On Codex the lead works the requirements out in text. Pages come with
  Claude Code only.

## No junk left on the drive

A task must not fill the drive with what it needed only while it ran, and its builds
must not pile up day by day while it runs.
Since 2.3.0 the plugin holds a task to that at every change, not only at the close.

**One work area per task.** Everything a task makes that is not its work lies in one
place: `tmp/` inside the task folder, or a folder you name when the lead asks where the
builds should go (another drive, for example). For that the lead writes
`Work area: <full path>` into `plan.md`; the path ends in the task's name, and the
folder carries a mark file, `.crew-task`, with the task folder's path, so two tasks
never share one and a clean-up never takes another task's builds. Each role has its
own part there (`<work area>/engineer/`, `<work area>/qa/`, ...), and all roles build
at the same time, each in its part.

**Reuse.** Each role has one workspace for the whole task (a git worktree or a clone
that shares the objects, moved to the next change with git) and one build folder for
each configuration, named for the configuration and built again in place. What a
report cites (a screenshot, the part of a log, the numbers) is copied to `evidence/`,
so the tree it came from can go. Before its first build the first engineer looks
whether the project's compiler or build cache is on, has room and is shared between
folders, and the lead tells you if it is not. Changing the cache is yours.

**A clean-up at every change.** Before an engineer reports a change done, and before
QA passes one, it removes from its part what no open or planned work needs and writes
`cleanup-<role>.md` anew. Every entry that is left is named there with its measured
size, the reason and until when it stays. The plugin refuses the "done" line or the
pass while the part holds an entry that is not named. `/crew:status` shows how many
entries each role's part holds.

The lead records in `plan.md` which ignored files and folders were already there at
the start. The engineer and QA keep a `## Leftovers` list in their checklists: what
their commands leave behind outside their part that is not the task's work (build
output in the checkout, caches, containers, emulators, processes left running), each
marked `new` or `was there`.

When QA passes, and before the task is closed:

1. The lead sends the engineer and QA a `clean up` notice. After a pass they keep what
   the next change uses again: the workspace and the build folders.
2. To close, the lead measures the work area once (`du`) and asks you about anything
   that is to stay. Each such thing gets a line `Keep: <full path>; <size>; <why>` in
   `plan.md`. Everything else in the work area is removed: each role its own part, with
   each `new` leftover that git ignores, and the lead the rest.
3. The lead checks that no file of the diff is gone, writes `done.md` with the clean-up
   in it and the line `On the drive: <size> in <work area>` for what stays, and gives
   you the closing report.

The plugin refuses the lead's `done.md` while an engineer or QA that worked on the task
has not written its clean-up file, or has built again since; while the work area holds
an entry that no `Keep:` line covers; and while it holds anything and `done.md` does
not say how much. After a resume the lead spawns a teammate that still owes its
clean-up, for the clean-up only. A role removes its own workspace only when nothing is
only there: nothing uncommitted, and its commits on a branch outside the workspace or
saved as a patch in `evidence/`.

**What the plugin does not see.** It lists one level deep, at most 500 entries, and
measures nothing: twenty build folders inside one workspace, a wrong size in a record,
and anything a role makes outside its part are held by the rules, not by the plugin. A
"done" line written through the shell passes the check; the task's pass and the close
read the drive again. Since 2.3.1 a file of a git checkout in the task folder or the
work area waits for the approved checklist, as the checkout's own code does; logs, build
folders and scratch outside a checkout stay free. In a tree of several repos with no git
at its top, a file inside one of its repos is held and a file at the tree's top is free.
Sources unpacked without git are not seen as a workspace, and a write through the shell
is not seen at all. A folder that carries
another task's mark is never taken over by a lead: you remove that mark yourself when the
folder is to change hands. A folder that holds something already is never marked by a
lead, since the close and `/crew:cleanup` remove what a marked folder holds: you write
the mark yourself (one line, the task folder's full path) when its content is the task's
to remove. That is the case for a task that was running before 2.3.0 with its builds in
a folder of its own. The plugin checks the write tools only: a mark written through the
shell into such a folder is not told apart from yours, and the rules forbid it. A work
area is never a repo, a checkout, the home folder or a folder that holds one: the
plugin reads such a line as no work area, and removes nothing there.
A task closed before 1 January 2027 stays closed, whatever its work area holds; one
closed after that day on a machine that still ran an older Crew is listed as not closed
after the update while its work area holds something. After a teleport, or a move
between Claude Code and Codex, the work area did not come along: builds do not move
between hosts, and `/crew:cleanup <task>` on the old host removes what stayed. Only if
both hosts share that drive under the same path, wait with it until the task is closed:
it would remove the folder the new host builds in. `/crew:cleanup` removes the work
area first and the task folder last, so a part it cannot remove (a read-only module
cache) leaves the task in place for a second run.

**What is kept:** whatever the plan asks the task to produce (a package, a report, an
export), and anything you name while planning: the lead writes a
`Keep: <full path>; <size>; <why>` line into `plan.md` for it.

**What is never deleted:** the task's own work (new source files, tests, snapshots,
migrations, lock files: they are untracked until you commit, and they are the point of
the task); a file git tracks, or an untracked file git does not ignore; anything that
was there before the task, even a build folder the task built into (it is listed with
its size, and you decide); config and secrets files; volumes and databases the task
did not create; shared caches; another task's files. When a role is not sure a thing
is the task's, it keeps it and says so. Nobody runs `git clean`, or a tool's own clean
or prune command.

The task folder itself, with its plan, checklists and reports, stays until you remove
it with `/crew:cleanup <task>` (below). That also removes `tmp/` in it, and a work area
outside the task folder when it carries the task's mark; the command names it first.

## Cleaning up a task

When a task is finished and you no longer need its plan, checklists and report:

```
/crew:cleanup battery-fix
```

Type it in the lead's terminal, or in any session in the same repo that holds no
role. The engineer's and QA's terminals cannot ask you to confirm, so there the command
deletes nothing.

1. It shows what is stored for the task: the folder, each file with its size, and the
   task's status.
2. It asks you once to confirm. Deletion cannot be undone. It tells you if the task
   does not look finished, or if one of its sessions is still open.
3. After you confirm it deletes the task's folder and the plugin's role records for
   that task. When it was the last task in `.crew`, `.crew` goes too, unless you keep
   something else in it.

`/crew:cleanup` with no task name lists the tasks stored for the repo and deletes
nothing.

What it does not delete: anything else in your repo, and the sessions' own conversation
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

## Every task on this machine

`/crew:tasks` (`$crew tasks` in Codex) lists every Crew task stored on this machine, of
both tools, grouped by repo. Type it in any session, with or without a role: it takes no
role, starts nothing and writes nothing. In Claude Code the plugin answers it itself, so
it costs no model turn.

```text
Crew tasks on this machine: 5 in 2 repos

shop  /home/me/shop  (this repo)
  checkout-flow  in progress  Claude Code  lead running  3 min ago
  tax-rules      planning     Codex                      2 h ago
  search-speed   paused       Claude Code                yesterday
  old-banner     done         Claude Code                2026-11-02

site  /home/me/site
  dark-mode  passed  Claude Code  5 days ago

Go on with one in its repo: /crew:continue <task> in Claude Code, $crew continue <task> in Codex.
```

Each task has one status, the first of these that applies:

| Status | Meaning |
| --- | --- |
| moved | teleported to another host, where it goes on |
| handed over | let go by its lead for a team that comes later, in either tool |
| done | closed by the lead |
| paused | held by `/crew:pause` |
| passed | passed by QA and not closed by the lead; when a `done.md` is there and what is left in the work area keeps the task open, the line says so |
| in progress | the start is approved |
| planning | no approved plan yet |

Beside it stand the tool whose store holds the task, `lead running` when a lead session
of the task runs on this machine now, and when the task folder, or a file directly in
it, last changed.

- **Order.** The repo of the session first, then the others by their newest change. In a
  repo: the tasks whose lead runs, then the other unfinished ones, then the finished ones.
- **What is left out.** Every unfinished task is listed; of a repo's finished tasks the 3
  newest, with a count of the others. The list is held to 9,000 characters (a hook's
  answer is cut at 10,000) and ends with a count of what did not fit.
- **Which repos are found.** The repo of the session, every repo with tasks in the old
  shared home (`~/.crew`), and every repo that a Crew session record of either tool on
  this machine names. A repo that none of these names is listed only from inside it.
- **Time.** It reads for at most 1.5 seconds, then shows what it has and counts the
  rest, so it answers within the prompt hook's time limit on a machine with thousands of
  session records too. One read that hangs (a dead network drive) is not interrupted.
- **Two sessions get another answer.** The old session of a task that moved to a copy
  gets its "task moved" note instead of the list, and a Codex session whose own task is
  stopped (moved to another host, or led by another session) gets that stop. In Codex
  the command takes the session's lock like every `$crew` command, so its first use in a
  new Codex profile makes Crew's own folder in the Codex settings folder; that is all it
  writes.
- The same task name in Claude Code and in Codex is two tasks. The status is read at the
  moment of the call; nothing is cached, and no other machine is asked.

## When something stalls

After every handoff a role tells you what it sent, to whom, and what should appear
next. If that does not appear, look at the terminal it named.

| What you see | Why | What to do |
|---|---|---|
| A role says another role cannot be reached | That terminal is closed | Reopen it (`claude --resume <task>-<role>`) or type its role command in a new terminal |
| Nothing happens after a notice was sent | The receiving session is waiting in a dialog or a permission prompt | Answer the dialog in that terminal |
| Same, and no dialog | The receiving session is in plan mode | Switch it out of plan mode; role sessions must never be in plan mode |
| Engineer or QA says "start the lead first" | It was opened before the lead | Open the lead; it finds them in `sessions.md` |
| Everyone has joined and nobody moves | You have not approved the start | Approve it in the lead's terminal |
| You cannot tell where the task stands | A handoff may have gone nowhere | Type [`/crew:status`](#status-ask-the-lead) in the lead's terminal for what the files show, or [`/crew:standup`](#standup-where-the-task-stands) to ask every role |
| A role says the plugin blocked a message | It addressed a session outside its task, or by a stale name | Let it re-read `sessions.md`; a reopened role has a new short id there (its session id stays the same) |
| A role asks for permission to read the task folder | The session is in manual or accept-edits mode, and the folder is not under its own (a subfolder, a linked worktree, or an older task in `~/.crew`) | Allow the folder for the session |
| A role asks for permission to read `RULES.md` or a file in `rules/` beside it | The session is in manual or accept-edits mode, and the plugin's folder is not in your repo. A part of the rules is read when its moment comes (a pause, a standup), so the question can come in the middle of a task | Allow the plugin's folder for the session, not the one file |
| "This session already holds the … role" | A session works one role on one task | Open a new terminal, or `/clear` and retype |
| The engineer or QA warns about its model | The session runs a different model from the one the role expects | `/model`, or carry on |
| QA reports `Verdict: blocked` | It could not run the repo's tests | Tell QA how to run them, or document it in the repo's `CLAUDE.md` |

## Only the lead asks you

The plan comes from the lead, so the engineer and QA follow it and do not come to
you with questions. Every question to you appears in the lead's terminal.

- **The plan or the repo decides it:** the engineer or QA decides, carries on and notes
  the choice in its checklist.
- **It does not:** the role writes the question in `questions-<role>.md` in the task
  folder, tells the lead, and carries on with everything that does not depend on
  the answer.
- **The lead answers** from the plan without asking anyone when the plan decides
  it. Only when it does not does the lead ask you, in its own terminal, and it
  records your decision in the plan.
- **QA's dead ends** (tests that cannot be run, two failed runs in a row on the same piece of work) also go to the
  lead, who brings them to you.

The plugin blocks the question dialog in the engineer's and QA's sessions, so this
holds even when another skill or your own Claude settings tell every session to ask.

**When you type to a teammate.** You can type to the engineer or QA directly: in its
pane, or after opening it below the lead's input (Down, pick it, Enter). Ask anything
about its work, and "stop" or "wait" holds it until you say go on, there or through
the lead. A wish that changes what is built is not built from there, however small,
and neither is a run the plan does not have: the teammate passes your words to the
lead, and the lead asks you to confirm before it becomes a plan change. The roles'
instructions hold this, not code.

What it does not cover: **permission prompts**. Those belong to Claude Code, each
session shows its own, and the lead cannot approve one for another session. To
keep the engineer and QA from stopping on them, start those sessions in auto mode.

An answer from the lead approves nothing: the start, the checklist verdicts and
the QA verdict stay where the flow puts them.

## Standup: where the task stands

Type this in the lead's terminal at any time:

```
/crew:standup
```

It works like a daily standup. Every role reports its own work, and the lead
gives you one summary. It takes no task name: the lead holds the standup for its
own task and no other.

1. The lead writes its own report and asks the engineer and QA for theirs. It
   tells you at once who was asked, who has not joined and whose terminal is closed.
2. Each role writes its report: what is **done**, what is **in progress**, what is
   **pending**, and who it is **waiting on**.
3. When all reports are in, the lead checks them against the task files, writes
   the summary and gives it to you: where the task is in the flow, each role's
   progress, and what is needed from you.
4. With three terminals the engineer and QA get the summary too, so everyone has the
   same picture. On a team only you get it: waking each teammate for it costs tokens
   and changes nothing.

What to know:

- **It is read-only.** A standup starts no step and approves nothing. A role whose turn
  it is lists that step as pending and does not do it because of the standup.
- **A role that does not answer** is waiting in a dialog, a permission prompt or plan
  mode. Look at that terminal, or tell the lead "report now": it then marks that
  role `no report` and fills it in from the task files.
- **Where the reports are:** `standup-<role>.md` per role and `standup.md` for the
  summary, in the task folder. Each standup replaces the previous one.
- Typed in the engineer's or QA's terminal, the command only tells you to use the
  lead's terminal.
- Roles opened with plugin 0.9.0 or earlier do not take part until you reopen them
  (`claude --resume <task>-<role>`).

## Status: ask the lead

Type this in the lead's terminal at any time:

```
/crew:status
```

The plugin answers by itself. Above its answer Claude Code prints
`Operation stopped by hook: Answered by the Crew plugin, no model call.` That line is not
an error: it is how a plugin answers without the model (checked on Claude Code 2.1.358).
You get the task and its stage, the dashboard's link, the progress block, a line for each
teammate and each open plan change, and who waits:

```
Crew status: task weather-face · change open

Report page:
report http://localhost:8765/?k=3f9c1a…

Progress:
Goal   The watch face shows the phone's weather, also offline.
Done   2 of 4 · ✓ It builds · ✓ It shows the weather the phone sends
Left   ☐ It shows the last weather without the phone · ☐ Battery under 1% an hour
Work   1 of 3 done
Now    change 1 offline cache: building 1/3 (engineer-alex)
Next   change 2 battery measurement
Later  2 ideas, not in this task

engineer-alex: working · changes 1, 2
qa-quinn: idle since 14:05 · ran: pass · waits for engineer-alex
change 1 (engineer-alex): steps approved
change 2 (engineer-alex): no steps yet
Changes: 2 in the plan, 2 open
Waiting: qa-quinn waits for engineer-alex
```

- **The page.** A link to the [dashboard](#the-dashboard): click it and it opens in
  your browser. If no board serves it, `/crew:status` starts the server in the
  background. It costs no model turn. The page holds the plan change by change.
  `/crew:status` costs no turn of the lead: the plugin answers it, and the model is not
  called.
- **The block.** The plugin builds it from the task files. `Done` and `Left` are the
  "Done when" items of [the goal](#the-goal-and-the-later-list), `Work` counts the parts
  and plan changes, `Now` is what is being worked on, `Next` what waits its turn.
- **You see it without asking.** In Claude Code the same block appears under the lead's
  turn whenever it changed: something was finished, new work started, or something waits
  for you. It costs no model turn. In Codex, type `$crew status`.
- **Waiting** is who waits for whom: a teammate with an unanswered question first, then
  one that waits for the lead's review. Each teammate's own line stands above it.
- **It interrupts nobody.** No engineer or QA is asked, and the lead writes no file and
  approves nothing. For each role's own words, hold a standup.
- **No task name.** The lead reports on its own task. Typed in the engineer's or QA's
  terminal, it only tells you to use the lead's terminal.

## See the progress

Three views show where a task stands. None asks a teammate anything, and none costs a
model turn: all are read from the task files and from Claude Code's own record of the
team.

- **The dashboard** in your browser: a kanban of the task's parts and changes, and the
  team at work. `/crew:status` gives its link. See [The dashboard](#the-dashboard).
- **The board** in a terminal, by hand (below).
- **The line in the status bar** (below).

**The board.** Since 0.39.0 the plugin no longer opens it in a pane: the dashboard took
its place. Run it by hand in any terminal on the machine, and it redraws every 2 seconds:

```bash
node <plugin folder>/hooks/status.js --watch <task folder>
```

It looks like this:

```
crew battery-fix · building  14:02:31

engineer-alex   ● working          part 1 slugify   building 3/5 · Bash: npm test
engineer-ben    ⏳ running 12m     part 2 clamp     change 3: steps approved · emulator test run
qa-quinn        ○ idle 1m          parts 1, 2       cases approved · Ready once alex is done. · waits for engineer-alex
```

- The first line is the task and its stage: `planning`, `steps` (the engineers write
  their steps and the lead reviews them), `building`, `testing`, then `failed` or
  `blocked`, `change open` while a plan change is not finished, `passed, not closed`
  once QA passed it, and `done` only when the lead has checked the diff and
  written `done.md` (its closing report). A task that stays at `passed, not closed` is not done
  yet: the plugin reminds the lead on every turn until it closes it.
- `● working` and `○ idle` come from Claude Code's team record. The idle time is how
  long ago the teammate stopped. `gone` means its pane no longer exists, `not spawned`
  that the plan names it and it is not on the team now, `stopped` that the task has
  passed and the lead stopped it.
- `building 3/5` counts the ticked steps in the engineer's checklist. An engineer with
  several open changes shows their numbers (`changes 4, 8, 13`); each one's state is on
  its row below.
- What the teammate does now comes from its own transcript: `⏳ running 12m` and the job
  while a background job it started still runs (it is idle while it waits for it), its
  last command while it works, else the last sentence it said. No model turn is spent.
- `waits for` says who a teammate is waiting on: the teammates, `lead` or `user` that its
  last sentence names, else what the task files say. A row that waits for the lead's review
  or for an answer is shown in yellow: there the lead, or you, hold the team up.
- Open plan changes are listed under the teammates.

When the task has passed, the lead closes every engineer and QA before its closing
report, so a finished task holds no memory on the machine. The board then shows them as
`stopped` and ends by itself. Closing the board stops nothing.

**The line in the status bar.** The same, in one line, for the lead's own session:

```
battery-fix building · alex ● 3/5 · ben ○ done 13:58 · quinn ○ waits alex 14:01
```

The time after an idle teammate is when it stopped. A plugin cannot set your status bar,
so this takes one entry in your own settings. The command prints nothing in a session
that is not a crew lead, so it is safe to leave on:

```bash
node "$(ls -d ~/.claude/plugins/cache/*/crew/*/hooks/status.js | sort -V | tail -1)" --line
```

- With no status bar of your own, put it in `~/.claude/settings.json`:
  `"statusLine": { "type": "command", "command": "<the command above>", "refreshInterval": 10 }`
- With `ccstatusline`, add a widget of type `custom-command` whose `commandPath` is the
  command above.

Without `refreshInterval` the bar is redrawn when the lead prints something, which is
also when most things change: the lead is woken each time a teammate stops.

What the views do not show: a teammate that waits for a permission reads as `working`
(the dialog is in the lead's pane). With three terminals, and with teammates that run
inside the lead's terminal, there is no working or idle. With three terminals the
status-bar line shows the stage only; `/crew:status` shows the steps.


## The dashboard

The dashboard shows the whole task at a glance, live: type `/crew:status` in the lead's
terminal for its link.

```
 support-slate-device · CHANGE OPEN   ▓▓▓░░░░░ 9 of 32 done        ⚠ 1 needs you  Plan  ◐
 engineer-alex ○ idle 4m     engineer-ben ● working   qa-quinn ⏳ running 3m
 ┌ Backlog ───────┐ ┌ In progress ───┐ ┌ Blocked ──────────────┐ ┌ In review ─────┐ ┌ Done ──────────┐
 │ Change 32      │ │ Change 30      │ │ Change 29             │ │ Change 27      │ │ Change 28    ✓ │
 │ Soak report    │ │ Overlay        │ │ Flash proto1  2/4     │ │ Logs           │ │ Part 1       ✓ │
 │ TO PLAN        │ │ BUILDING 3/5   │ │ ⛔ engineer-alex waits │ │ QA TESTING     │ │ + 25 more done │
 │                │ │                │ │    for your answer    │ │                │ │                │
 └────────────────┘ └────────────────┘ └───────────────────────┘ └────────────────┘ └────────────────┘
```

- **The goal** stands under the header: its sentence, each "Done when" item with a tick
  once it is proven, and how many ideas wait in the Later list.
- **Cards.** Every `## Part N` and `## Change N` of the plan is a card (a plan with no
  parts has one card, "The plan", for its first build). The column comes from the task
  files:

  | Column | Pill | When |
  |---|---|---|
  | Backlog | to plan | no steps yet |
  | In progress | steps review / steps rejected | steps written, not approved |
  | In progress | building | steps approved, not done; the ticked steps show |
  | In progress | QA failed / QA blocked | a part whose QA run failed or was blocked |
  | In review | QA testing | the engineer marked it done; QA has not passed it |
  | Blocked | its own | it waits: see below |
  | Done | done | done and passed by QA, or `QA: not needed` |

- **Blocked.** A card goes to Blocked while it waits, and says what for:
  - ⛔ red: its engineer (or, for a card in review, its QA) waits for your answer.
    Open the card to read the question, its options and what it blocks. The lead asks
    you about it in its terminal: answer there, and the lead writes the answer down and
    tells the teammate.
  - ⏸ amber: its engineer waits for the lead's review of its steps.
  - ⏳ grey: a change not started while its engineer still builds an earlier card ("waits
    for Part 1"). An engineer builds its parts first, then its changes in number order;
    a card with QA leaves it free. Engineers never wait on each other, so this is the only
    card that waits on another card.

  Once the wait ends, the card goes back to its column. "⚠ needs you" in the header
  opens the first card that waits for you.
- **Team.** One tile per teammate: a green pulsing dot while it works, violet while a job
  it started runs, grey while idle, with what it does now. A tile that waits for you is
  red.
- **A card, opened.** A click opens it over the board: its details (engineer, QA, files,
  steps ticked), its text from the plan, and every section of the task files about it,
  folded (the steps, the reviews, QA's cases and results, questions and answers). Esc
  or a click outside closes it. A link ending in `#change-33` opens that card.
- **Plan** opens the plan's text before its first part or change, and **Notes** the
  sections that belong to no card. ◐ switches light and dark; it starts from your
  system's setting.
- **Live.** Every 4 seconds the page asks the server for the board and redraws only what
  changed: a card that moves slides to its new column, the progress bar grows. An open
  card stays open, where you scrolled it.

A section of a task file belongs to the change its heading names (`Change 20`), or
whose id it carries (`C22-0`, `F-C22-1`); a section with neither goes with the section
before it in its file and says "placed by position". An engineer's own sections tied
to no change go to its first part. Every section of every file is on the page once.

**A snapshot.** With `CREW_REPORT=file`, or from any shell:

```
node <plugin folder>/hooks/report.js <task folder>
```

It writes `report.html` in the task folder and prints how to copy it to your machine
(`scp <host>:<task folder>/report.html .`). It is the same dashboard, frozen: it needs
nothing but a browser, and asks no server. Run the command again for newer state.

**Live, a link to click.** `/crew:status` gives a link to the live page, like this:

```
report http://localhost:8765/?k=3f9c1a…
```

Open it in the browser. When the task runs on another machine, forward the port first:
`ssh -L 8765:127.0.0.1:8765 builder-105` on your Mac (`/crew:status` prints that line
with the right port), or let your editor's port forwarding do it, like VS Code Remote's.
`/crew:status` starts the server in the background
(`node <plugin folder>/hooks/status.js --serve <task folder>`), on port 8765 or the next
free one up to 8784, and it stops after 30 minutes with no page open. Type
`/crew:status` again for a new link. A board you run by hand serves the page too.

The server listens only on `127.0.0.1`, and it is also guarded by the key in the link
(`?k=…`, 32 random hex characters), because anyone logged in on that machine can reach
its ports. A request without the key gets nothing, and the page's reloads keep the key
from the link. The key is new each time a server starts, and it is kept in
`idle/report.json`, which only you can read. To have `/crew:status` start no server, set
`CREW_REPORT=file`: `/crew:status` then writes `report.html` and gives the `scp` line.

## The office

The same task as a small pixel-art office, to keep open in a tab and glance at. Type
`/crew:visualize` in the lead's terminal (`$crew visualize` in Codex):

```
office http://localhost:8765/office?k=3f9c1a…
```

It is served by the dashboard's own server, with the same key and the same `ssh -L` line
for a task on another machine, and each of the two pages has a button to the other. The
page asks for the task's state every 4 seconds. It costs no model turn, writes nothing and
sends nothing to the team.

Nobody in the room acts at random. Every place and pose comes from the task files and from
what the sessions last did:

| You see | It means |
|---|---|
| Somebody bobs at the desk, the screen flickers | It works right now. The label under the name is its real progress. |
| Somebody sits still at the desk | It is idle, or done with its part. |
| Somebody stands at the coffee corner | It waits for somebody else. The label at its desk says for whom. |
| A `?` beside a head | It asked a question that only you can answer. |
| The lead stands next to YOU with a `!` | An answer is needed from you. The tab's title counts who waits for your answer, like `(1) battery-fix: crew office`, so you notice it from another tab. |
| A sheet lies in front of the lead | A checklist waits for the lead's review. |
| Somebody walks over to a colleague and a bubble shows | A notice was just sent. The bubble holds its real one-line text. |
| An empty desk with a dark screen | That teammate is laid off, gone, or not started yet. |
| A card flies | A part or a change of the plan moved: from the NEXT stack by the lead to an engineer's desk, on to QA's desk, and into the DONE box when it passed. |
| A tick blinks on the wall | An item of the goal's "Done when" list was just reached. |
| The lights dim, everybody sleeps | The task is paused. |
| Confetti, everybody jumps | The lead closed the task. |

Under the room, one line says in words the last thing that happened.

**The whip.** You are in the room too, at the front, with a leather whip. Click anybody (or
move to it with Tab and press Enter): you walk over and crack the whip, and the one you hit
jumps and hurries for a few seconds. It is a joke of the page alone. Nothing is sent to the
team, and the labels keep saying what the task files say.

What to know:

- **Three terminals show less.** Without a team there are no session records to read: nobody
  types or walks over to a colleague. The cards, the goal, the questions, the pause and the
  close still show. **Codex** shows who works and who waits, but no notices.
- **`CREW_REPORT=file`** keeps pages off the network, so there is no office with it.
- **Right after an update of the plugin**, the first `/crew:visualize` of a task replaces a
  page server that an older version started. A dashboard that was open on that one needs its
  new link from `/crew:status`.
- With "reduce motion" set in the system, nobody walks or jumps: places switch at once, and
  the bubbles and the line of text still show.


## Pausing a task

Type `/crew:pause` in the lead's terminal when everything should stop for a while: you
step away, you want to rethink the plan, or the machine is needed for something else.

1. The plugin writes `paused.md` in the task folder, and the lead sends every engineer
   and QA a pause notice.
2. Each one finishes the edit in hand, ticks only what is done, writes its standup file
   saying exactly where it stopped, and replies `paused`. A job it already started (a
   build, a flash, a soak) runs to its end; its result waits in the session.
3. The lead tells you who is paused and where each one stopped.

While the task is paused the plugin holds everyone, whatever they are asked: the lead
spawns nobody and sends no notice but pause and carry on; an engineer or QA runs no
shell command and edits neither a file outside the task folder nor a workspace's code
inside it. The lead still answers you and reads files. The sessions stay open and keep their memory; idle, they cost nothing. The
dashboard, the board and the status-bar line show `paused`.

With two teams at work in one repo, a pause holds its own team only: the plugin knows
the task of a teammate in its own pane from the brief that teammate opened. One limit:
a pane teammate that has not opened its brief yet is held by the one paused task of
its repo, whichever team it is on, and by none while two tasks are paused.

Type `/crew:continue` in the same lead's terminal to go on: the plugin removes
`paused.md`, the lead sends everyone `carry on`, and each picks up from its standup file
and checklist. If the lead's session is gone, `/crew:continue` in a new session takes the
task over as usual and ends the pause; the teammates it spawns start from their standup
files.

## Estimation: when will it be done?

Type `/crew:estimation` in the lead's terminal.

1. The lead reads the plan and the checklists, and asks every engineer and QA for its
   own estimate: one line per open card (part or change) it has, in hours of its working
   time, with a low and a high. Each writes `estimate-<role>.md` and replies.
2. The plugin measures how fast each teammate really ticked its checklist steps so far
   (from its transcript, in team mode). A guess far from that pace is scaled to it, and
   the estimate says so.
3. It lays the cards out in order: an engineer builds its cards one after another, and QA
   tests a card after its build. It writes `estimate.md` in the task folder.
4. The lead gives you the total first, with a range and the expected finish time, then
   every open card: who builds and tests it, the hours of each, and when it is ready.

```
Total: 6.5h (4h-11h), done around 2026-12-10 18:40

| Card    | Title        | Engineer      | Build | QA       | Test | Ready at         |
| Part 2  | Parser       | engineer-alex | 2h    | qa-quinn | 1h   | 2026-12-10 15:10 |
| Part 3  | Export       | engineer-ben  | 3.5h  | qa-quinn | 1.5h | 2026-12-10 17:40 |
```

The dashboard shows the total above the board and each card's ready time on the card
(its hours in the card's details). The time counts the team's work only: the lead's
reviews and your answers come on top. Type it again for a fresh estimate; the old one is
replaced.

## The next task in the same session

A lead's session holds one task. When that task is closed (QA passed, and the lead wrote
`done.md` and gave you the closing report), `/crew:new-task` opens the next one in the
same terminal. The lead keeps the conversation: what it learned about the code, and what
you decided and prefer.

```
/crew:new-task                      # the lead asks what the task is; working name "task" (task-2 if taken)
/crew:new-task battery-icons        # a name
/crew:new-task now make the frog blink when the battery is low
```

The new task is named as with `/crew`: a name is taken as it is; a request, or nothing,
gives a working name, and the lead asks you for the real one when the plan is ready.

- The closed task stays as it is, in its folder. The lead reads it and never writes to it.
- The new task has its own folder, requirements, `plan.md` and start approval. Nothing
  of the old plan or its approvals counts for it.
- Nobody of the old team comes along: while an engineer or QA of the closed task is
  still on the team, the command is refused, the lead stops them, and you type it
  again. The new ones are spawned after you approve the new start.
- The session takes the new task's title, `<task>-lead`.

It is refused, with the reason, when the task is not closed yet (the lead closes a task
QA passed, then you type it again), when the task is paused or its folder is gone, in an
engineer's or QA's session, for a task run in three terminals, and for a name that a
task or a crew command already has. A
task that has nothing to do with this one is better started in a new terminal with
`/crew`: it does not carry this conversation along.

## Restarting for an update

When Claude Code says "✔ Update installed · Restart to update", type `/crew:restart` in
the lead's terminal of a team:

1. The task is paused, as with `/crew:pause`: each engineer and QA writes where it
   stopped in its standup file and replies "paused".
2. The lead stops each teammate.
3. A few seconds later the lead's own terminal starts a fresh
   `claude '/crew:continue <task>'`, which runs the new version. You type nothing. In tmux
   the pane is replaced; in cmux 2 (a tab on this machine or a `cmux ssh` terminal) the old
   `claude` is ended and the new one is started at the same shell prompt. That lead takes the
   task over, ends the pause and spawns the engineer and QA again; they carry on from the
   task files. The new sessions start without the old conversations: what matters is in the
   task files.
4. The new lead gets the options you started the old one with, `--model`,
   `--permission-mode` and `--dangerously-skip-permissions` among them. The lead names
   the ones it kept and the ones it could not. In tmux on a Mac, options that come after the
   prompt or hold more than one word are not kept.
5. In any other terminal nothing can type for you. The lead gives you two steps: type
   `/exit`, then run the line it prints.

A task in three terminals is not restarted this way: in each terminal type `/exit`, then
`claude --resume <that session's id>` (the id is in `/status`); each one rejoins by itself.

## Teleporting a task to another host

Type `/crew:teleport <host>` in the lead's terminal to move a running task to another
machine, for example `/crew:teleport builder-105`. `<host>` is what you give `ssh`: a
name from `~/.ssh/config`, or `user@host`. Without it, the lead asks you.

1. The task is paused first, as with `/crew:pause`: each engineer and QA writes down
   where it stopped.
2. The lead runs the plugin's teleport script. In this order, it:
   - checks the host: `ssh` logs in without a password, and `git`, `node`, `tmux`, `tar`,
     `claude` and crew at the same version are there. It installs nothing; on a miss it
     stops and says what to set up (`ssh-copy-id <host>` for the login).
   - commits everything in the lead's checkout on a new branch `wip/<task>`, listing the
     files, and pushes it to `origin`. It never commits on your own branch. Untracked
     files go to the remote only after you say yes: the lead shows you the list first.
     Your checkout stays on `wip/<task>` afterwards.
   - on the host: uses the repo at the same path if it is a checkout of the same remote,
     else clones it to `~/<repo name>` (or the path you give: `/crew:teleport <host>
     /path/to/repo`), and checks out `wip/<task>`. A checkout there with uncommitted
     changes is refused.
   - copies the task folder `.crew/<task>` there, with its file times, without this
     machine's session names.
   - starts `claude "/crew:continue <task>"` in a tmux session `crew-<task>` there.
3. When it worked, the lead here stops its teammates and gives its role up. The task
   folder stays here with a `teleported.md`, so `/crew:continue` here says where the task
   went.

Then attach on the other host: `ssh -t <host> tmux attach -t crew-<task>`. Answer there
the folder-trust prompt (on a fresh clone) and the lead's one question whether the plan
is yours. The lead takes the task up, the pause ends, and fresh teammates start from
their standup files: the sessions' conversation memory does not move.

If a step fails, nothing after it runs, the task stays paused here, and the output says
how to fix it. Fix it and type `/crew:teleport <host>` again: it goes on where it stopped.
Up to the copy you can also type `/crew:continue` to go on here instead. Once the folder is
copied, this machine lets the task go (`teleported.md`): no role command takes it up here
again until you remove that file. On the other host the lead keeps the task paused until
you have answered its question there. What does not travel: files git ignores (`.env`, build output) and jobs still
running here.

## Handing work over to a team that comes later

`/crew:handoff` (Claude Code) and `$crew handoff` (Codex) write down everything a new crew
team needs and let the work go. The next team can start in the same tool or in the other
one, today or next week. Both tools need crew 1.4.0 or later.

| | You type | What happens |
|---|---|---|
| A plain session, no crew | `/crew:handoff <task>` or `$crew handoff <task>` | It writes the files below from its conversation, then stops. Without a name it suggests some. |
| The lead of a crew task | `/crew:handoff` or `$crew handoff` | The team is paused, every engineer and QA says what only it knows, the lead writes `handover.md`, and all of them stop. |

A plain session leaves four files in the task folder:

| File | For | Holds |
|---|---|---|
| `plan.md` | everyone | a draft: the goal, the requirements, your decisions, what is done and what is left |
| `handover.md` | the lead | what is open with you, the next step, what was learned the hard way |
| `before-crew-engineer.md` | the engineer | what was built and where, how to build and run it, unfinished edits, what failed |
| `before-crew-qa.md` | QA | what was tested and how, and what was not |

**To go on**, close the old session, open the tool you want in the same checkout and type
the line the command printed:

| Handed over in | Go on in Claude Code | Go on in Codex |
|---|---|---|
| Claude Code | `/crew:continue <task>` | `$crew migrate <task>` |
| Codex | `/crew:migrate <task>` | `$crew continue <task>` |

The new lead goes through the draft with you, asks what is open and which model and effort
the teammates use, and starts the engineer and QA only after you approve. A start you had
approved in a crew task stays approved.

Your code stays as it is: nothing is committed, and what is uncommitted is listed in
`plan.md`. The session is told to write no passwords or keys, only where they are kept;
nothing checks that, so look before you pass the files on.

**Interrupted?** If the session closed before it printed `HANDED OVER`, resume it and type
the same command again. If it is gone, type the command with the same name in a new session
of the same tool: it finishes from the files that are there.

**Which command?** `handoff`: the next team comes later, or you do not know yet in which
tool. `migrate`: you go on now, in the other tool. `/crew:restart`: the same team again
after an update. `/crew:onboard`: this plain session itself becomes the lead.

**No crew in that session?** The command needs the plugin in the tool that hands over. If
Codex was open before you installed crew there, close it and reopen it with `codex resume`;
if `$crew handoff` still does nothing, type this instead:

```
Stop working on the code. Write a handover to /tmp/handover.md for another agent that has not seen this chat: the goal, my requirements and decisions, what is done, what is left, the files changed, how to run and test it, known problems, and what you tried that failed. Do not commit anything.
```

Then, in the new session: `/crew Continue the work described in /tmp/handover.md`.

## Moving a task between Claude Code and Codex

A task belongs to one tool at a time. `migrate` moves it to the other one, on the same
machine and in the same checkout, in either direction and as often as you like. Both
tools need crew 1.3.0 or later.

| | From Claude Code to Codex | From Codex to Claude Code |
|---|---|---|
| 1. In the lead's session | `/crew:migrate` | `$crew migrate` |
| 2. In the other tool, opened in the same checkout | `$crew migrate <task>` | `/crew:migrate <task>` |

**Step 1** pauses the team. The lead writes `handover.md` (what you decided that the plan
does not say, what is open, the next step), stops its engineers and QA, and lets the task
go. Codex asks you to confirm in its picker. The lead then prints the folder and the line
for step 2. Until you do step 2 the task waits where it was: `/crew:continue <task>` or
`$crew continue <task>` there takes it back.

**Step 2** moves the task folder (`.crew/<task>` to `.crew-codex/<task>`, or back), makes
that session the lead, and starts a new team from the files. Without a name, the command
lists the tasks that can come over. A start you approved stays approved.

**What stays as it is:** your code. Nothing is committed, pushed or stashed, so work that
is half done is there for the new team. The plan, the checklists, the verdicts and the
evidence move with the folder. The teammates' model and effort were chosen for the other
tool's models, so the new lead asks you once which to use.

**What does not come along:** the conversation and what the teammates remember.
`handover.md` is there for that.

**When the old lead cannot answer** (out of usage, crashed, closed): do step 2 only. The
new session asks you once whether the old terminals are closed, and works from the files
without a new `handover.md`. It does not take a task while a Claude Code session of it is
still running: type `/crew:migrate` in the lead's terminal, or close the task's terminals
first. (If Claude Code runs with `CLAUDE_CONFIG_DIR`, set it for Codex too, or Codex cannot
see that and only asks.) Codex keeps running in the background after its terminal closes,
so for a Codex lead only you can say.

**The old session** has no role on the task any more. It is told so, and the plugin stops
it from spawning a team for the task or writing into its folder.

**What cannot move**, with the reason given and nothing changed: a task with no plan, with
an unconfirmed name, closed, or moved to another machine; one whose name the other tool
uses already; one still in crew's old place or with names from an older crew version
(`/crew:doctor` converts both); and one whose work is in another worktree (open the other
tool there). A task in three terminals is not handed over by its lead: close the three
terminals, then do step 2.

## The goal and the Later list

A task has one goal and an end. Without them a task that takes in every new wish runs for
days, and nobody can say how far it is.

- **The goal.** `plan.md` carries `Goal:`, one sentence, and `## Done when`, 3 to 7 results
  that can be checked. You approve both with the start. The plugin refuses a start without
  them.
- **Progress** is how many of those items are proven. The lead ticks one only when QA's
  report or a checklist shows it.
- **A new wish** is sorted by the goal. The goal needs it, or it corrects what this task
  built: it joins the task as a plan change, with a line `For: <item>` or `For: fix of
  change 2`. The plugin refuses a change without that line. Anything else goes to
  `later.md`, and the lead tells you so in one line. If you want it in this task all the
  same, say so: the lead adds it to "Done when", and you see the finish line move.
- **The end.** When every item is ticked, QA has passed and no change is open, the lead
  closes the task. It shows you the Later list and asks which idea, if any, is the next
  task (`/crew:new-task` takes the list along). `done.md` is refused while an item is open.
- **The lead stays on it.** When the lead ends a turn while a step of its own is open, the
  plugin sends it back and names the step: a question of the engineer or QA without an
  answer, a checklist that waits for its review, a run QA could not make, or the close
  after the pass. It happens once for each step, so a lead that has to wait for you says
  so and stops. A lead that waits for the engineer or QA is left alone, and so is a paused
  task. A review is held only on a team: in three terminals the plugin cannot tell a
  finished checklist from one that is still being written. This is Crew's own check, read
  from the task files. Claude Code's `/goal` is not used for it: it judges from the
  conversation and not from the files, you would have to type it in each lead session, and
  every turn costs one more model call. Claude Code only.
- **A task that already runs without a goal** (started before 1.5.0) is not stopped. At
  your next message, or at `/crew:continue`, the lead proposes a goal from the plan, ticks
  what is already proven, and sorts the changes nobody has started into this task and
  Later. You confirm once. If you want no goal there, say so (`Goal: none`).

## Asking for more after the start

The lead plans and never does the work, also when you ask it directly. What you ask it
for after the start ("build the profiler image and flash it", "also handle the empty
list") becomes a plan change when it serves [the goal](#the-goal-and-the-later-list), and
an entry in the Later list when it does not:

1. The lead clears it with you by reading and asking. It does not build, run or
   edit anything to find out: if a fact needs a run, that run is the change.
2. Once you agree it appends `## Change <n>` to `plan.md` and notifies the engineer,
   and QA unless the change only runs things (a build, a flash, a capture).
3. The engineer writes its steps, the lead reviews them, the engineer does the
   change and writes the results under `## Change <n> done` in `impl-checklist.md`.
4. QA tests it when files changed, and the lead reports back to you.

`/crew:continue` lists a task as unfinished while a change is open.

A session stays the lead after the closing report: the block on its edits and the
reminder last until you run `/clear` in it or delete the task with `/crew:cleanup`.
For work outside the crew, use another terminal.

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

## What is enforced, and how

Checked by the plugin's hook, in code:

- A role command without exactly one valid task name is refused.
- A session keeps one role on one task, and the way it started (three terminals or a team).
- A task file of more than 50 KB is not read whole by a lead, engineer or QA: [the brief](#the-brief-a-long-task-stays-small).
- `/crew:doctor` changes only two keys of your settings file, only after you
  confirm, and never from an engineer's or QA's session.
- Team mode: `/crew <task>` stores nothing while agent teams are off. The engineer
  and QA cannot be spawned before `plan.md` carries `Start: approved by the user`,
  while the lead is in plan mode, or a second time under a name that is on the team.
- The start approval is written by the plugin, not by the lead. The lead asks
  `Start Crew task <task>?` in a question dialog; when you pick Start, the plugin writes
  `Start: approved by the user`. The question is refused while the plan has no goal and
  "Done when" items, and so is the lead's own edit that would write the approval. One
  limit: the lead has a shell, and a line written through the shell is not stopped.
- The lead cannot write a new plan change without its `For:` line, or `done.md` while
  an item is open or a clean-up file is owed. Written through the shell instead, such a
  `done.md` does not close the task while an item is open or a clean-up file is owed,
  and the lead is told about such a change.
- Team mode: a team has at most 5 engineers and 2 QA, under fixed names, and a
  teammate beyond the first pair (`engineer-ben`, `qa-tess`) is spawned only when a
  part or a plan change in `plan.md` names it.
- Team mode: a notice goes to the team name of the role it names, under the sender's
  own role. A teammate cannot open a question dialog to you.
- A crew notice can only be sent by a session that holds a role, for its own task,
  under its own role, to the session its task lists for the target role, pointing at a
  file in its task folder.
- A role session cannot send any message to a session listed for another task.
- The lead, and any subagent of its own, cannot edit or create a file outside the
  task folder (its plan-mode plan and its memory excepted). Every message you type to
  the lead carries a one-line reminder that it plans and hands the work on.
- The engineer's and QA's sessions cannot open a question dialog to you. Only the
  lead's can.
- While a task is paused (`/crew:pause`): the lead cannot spawn an engineer or QA or
  send any notice but pause and carry on, and an engineer or QA cannot run a shell
  command or edit a file outside the task folder or a workspace's code inside it.
- An engineer or QA cannot edit or create a file outside the task folder and its work
  area, or a file of a git checkout inside them (a workspace), until the lead
  approved its checklist: its own one, `impl-checklist.md` or `test-checklist.md`, or
  the one that carries its name. The last verdict in that file counts, so a rejected
  review of a plan change holds the teammate's other work too, until the steps are
  fixed and approved. In Claude Code an engineer is refused again while the steps of a
  plan change of its own wait for the lead's approval and it has nothing else approved
  to build. An engineer that has no part of the first build is held for its first
  change only. Each refusal names what to do next. The limits: a file changed through a
  shell command is not stopped; nothing is held before the start is approved; and the
  plugin knows a teammate in its own pane only from the first brief of its role that
  teammate opened with the Read tool, so an edit before that is refused with one line
  that asks for the read. Where `CREW_HOME` is set to a path without `.crew` in it, or
  a team's task folder lies in such a place, a read there does not reach the plugin,
  and a pane teammate it has not placed is not held. The same where a teammate's
  terminal has another `CREW_HOME` than its lead and the task lies in the lead's: the
  plugin cannot place that teammate, so it holds none that it has not placed.
- The role and the task folder are given back to the session after resume and compaction.

Followed by the roles from their instructions:

- The other gates and the ownership rules in [the flow](#the-flow-step-by-step).
- Acting only on notices for their own task from a session listed for it.
- Never approving a checklist or a report from a message.
- Not building a wish that you type to a teammate.
- With several engineers: each staying inside the files of its own parts, and QA
  running only when every engineer is done. The plugin knows which teammate a session
  is, but not whose part a file belongs to, so it cannot hold this.
- The lead's estimate of the team size. The plugin holds who may be spawned,
  never whether the split was wise.
- The lead running nothing itself. Shell commands are not blocked, because the
  lead needs the shell to read the diff: a build, a flash or a file changed
  through the shell is held by its instructions and the reminder only.

The full rules the roles read are in `crew/RULES.md`; five parts of them, read only when their moment comes (three terminals, standup and estimation, pause, onboard, more than one engineer or QA), are in `crew/rules/`.

## Settings and limits

- **Models and effort:** the lead runs on whatever model and effort its session has.
  On a team (`/crew`) you choose for the engineers and QA. Say it in the request
  (`/crew fix the login bug, engineer on sonnet with high effort`), or wait: when the
  requirements are clear the lead suggests a model and effort for this task, and you pick.
  The models are `opus` (the newest one), `sonnet`, `haiku` and `fable`; the effort is
  `low`, `medium`, `high`, `xhigh` or `max`. The choice is a line of `plan.md`,
  `Teammates: sonnet high` or `Teammates: engineer opus high, qa sonnet medium`, so it
  holds after a restart, a teleport and a new lead. The default is Opus 5.6 with medium
  effort, and it fills in what you leave open: `Teammates: high` is Opus 5.6 with high effort. The plugin refuses a spawn with anything else than the line says.
  You can change it at any time: tell the lead. A teammate that is running keeps its model
  until the lead stops it and spawns it again. Only the environment variable
  `CLAUDE_CODE_EFFORT_LEVEL` still wins: Claude Code puts it above everything.
  In three terminals a role does not switch the model: the engineer and QA warn once
  when their session runs a different model from the one they expect.
- **Permission mode:** use the same mode for all three sessions, never plan mode.
- **`CREW_DOCTOR_SETTINGS`:** points `/crew:doctor` at another settings file
  than `~/.claude/settings.json`. Meant for testing.
- **`CREW_HOME`:** names another folder than `~/.crew` for the tasks from before 0.22.0,
  and for a task whose repo cannot hold a `.crew`. It no longer moves new tasks out of
  the repo. It must be the same for every session.
- **Session names:** the role command replaces any name you gave with `-n` or `/rename`.
- **One machine:** the roles reach each other only on the same machine.
- **Other skills:** a role may use other installed skills as its method. The role's
  files, gates and limits win over them.
- **No commits:** no role commits or pushes unless you ask it to.
- **Team mode is built on an experimental feature.** Agent teams may change. Teammates
  are not restored when the lead's session ends. In a pane, the engineer and QA
  run on the plugin's agent definition instead of Claude Code's default system prompt.
  For a teammate in its own pane the plugin checks a notice against its task folder
  once that teammate opened its brief; before that, only the notice's form and address.

## Developing the plugin

```
crew/
  .claude-plugin/plugin.json
  RULES.md                          the shared rules, read by every role
  rules/                            five parts of the rules, read when their moment comes
  skills/<role>/SKILL.md            the three role texts
  hooks/hooks.json                  wires the hook to Claude Code's events
  hooks/role-hook.js                records the role, names the session, creates the
                                    task folder, restores the role, guards messages
  hooks/cleanup.js                  lists and deletes a task's stored files
  hooks/handover.js                 hands a task over (/crew:handoff) and moves it between Claude Code and Codex (/crew:migrate)
  hooks/migrate.js                  converts a task from an older version to the current layout
  hooks/continue.js                 finds the task to continue and says where it stands
  hooks/exit.js                     the line at exit: how to bring the crew back
  hooks/status.js                   the progress board, the status-bar line, and the note for status
  hooks/brief.js                    the brief: one page per role in place of the task folder
  hooks/goal.js                     the goal, the finish line, the Later list and the progress block
  hooks/activity.js                 what a teammate does now, read from its transcript, for the board
  hooks/pause.js                    /crew:pause: paused.md, the notices, what the hook holds
  hooks/teleport.js                 /crew:teleport: the move to another host over ssh
  hooks/restart.js                  /crew:restart: the lead relaunched for an update
  hooks/name.js                     the task's name, confirmed by the user before the start
  hooks/estimate.js                 /crew:estimation: the measured pace, the schedule, estimate.md
  hooks/report.js                   the dashboard: its data, the page, report.html
  hooks/dashboard.client.js         the dashboard's script in the browser
  hooks/dashboard.css               its look, light and dark
  hooks/office.js                   /crew:visualize: the office's scene, its page, the note
  hooks/tasks.js                    /crew:tasks: every task on this machine, with a status each
  hooks/office.client.js            the office in the browser: the room, the crew, what moves
  hooks/office.css                  the frame around it and its motions
  hooks/seat.js                     a three-terminal lead's panes in tmux: open, peek, type
  hooks/onboard.js                  finds a running team lead's name for an outside session (/crew:onboard)
  skills/continue/SKILL.md          the continue command
  skills/cleanup/SKILL.md           the cleanup command
  skills/standup/SKILL.md           the standup command
  skills/status/SKILL.md            the status command
  skills/visualize/SKILL.md         the visualize command
  skills/tasks/SKILL.md             the tasks command
  skills/onboard/SKILL.md           the onboard command
  skills/new-task/SKILL.md          the new-task command
  hooks/seat.test.js                tests for seat.js, against a real tmux server
  hooks/brief.test.js               tests for brief.js, on a task of weeks
  hooks/goal.test.js                tests for goal.js and the hooks that use it
  hooks/office.test.js              tests for the office, from the session records to what moves on the page
  hooks/tasks.test.js               tests for tasks.js, each on a made-up machine in temp folders
  hooks/test-tmp.js                 one temporary folder per test file, removed at its end
  hooks/role-hook.test.js
```

Run the tests:

```bash
node --test crew/hooks/role-hook.test.js crew/hooks/seat.test.js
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

## License

MIT. See [LICENSE](LICENSE).
