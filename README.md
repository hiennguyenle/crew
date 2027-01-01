# Crew for Claude Code and Codex

Crew runs one coding task as a small team. A **lead** works out the plan with you and
reviews the work, an **engineer** builds, and **QA** tests. You talk to the lead. The
roles hand the work to each other.

- **You decide what gets built and when it starts.** Nobody writes code before you
  approve the start, and nothing is committed unless you ask.
- **Every step is on file:** the plan, the checklists, their reviews and the test report
  lie in the task's folder, where you can read them.
- **A task outlives its terminal.** It comes back after `/compact`, a closed window or a
  crash, and it can move to another machine or to the other tool.

Claude Code and Codex each run their own team. Never run two teams against the same
product files at once.

## Install

**Claude Code** 2.1.224 or later, with `node` and `git` on your PATH:

```bash
claude plugin marketplace add anthropics/claude-plugins-official
claude plugin marketplace add hiennguyenle/crew
claude plugin install crew@hien-tools
```

Then restart open sessions. The first line is for the superpowers plugin, which Crew needs
and Claude Code installs with it; skip it if `claude plugin marketplace list` already shows
`claude-plugins-official`.

**Codex CLI**, from a local checkout of this repository:

```sh
codex plugin marketplace add "$PWD"
codex plugin add crew@hien-tools
```

Then trust the Crew hooks in `/hooks` and restart.

Updates, a machine with Crew 1.x and the old plugin `workflow`:
[Install and update](docs/guide/install.md). What changed in each version:
[Releases](https://github.com/hiennguyenle/crew/releases).

## Quick start

```bash
tmux new -As crew      # a pane for each role; iTerm2 and cmux work too
claude
```

1. First time on a machine: type `/crew:doctor`. It checks what a team needs and sets it
   up after you confirm.
2. Type `/crew battery-fix`, or say what you want: `/crew fix battery reporting on wake`.
3. Work out the plan with the lead. When it asks for the start, pick **Start**.
4. The lead opens the engineer and QA and they work. Only the lead asks you anything.
   `/crew:status` gives you a link to the live dashboard.
5. At the end the lead reports what was built, what was tested and what is open.

In Codex it is the same with `$crew battery-fix`: see [Codex CLI](docs/guide/codex.md).
Without Claude Code's agent teams, open [three terminals](docs/guide/start.md#three-terminals)
and type one role command in each. For one small change, a plain session is quicker than
Crew.

## Commands

`<task>` is a short name you choose, such as `battery-fix`: letters, digits, dot, dash and
underscore. It ties the sessions of a task together.

| Command | What it does | More |
|---|---|---|
| `/crew <task, or your request>` | Starts a task in one terminal. This session leads, and opens the engineer and QA after you approve the start. | [Team mode](docs/guide/start.md#team-mode-one-terminal) |
| `/crew:lead`, `/crew:engineer`, `/crew:qa <task>` | The same task in three terminals, one role in each. | [Three terminals](docs/guide/start.md#three-terminals) |
| `/crew:new-task [task, or your request]` | Opens the next task in the same session, once the last one is closed. | [The next task](docs/guide/resume.md#the-next-task-in-the-same-session) |
| `/crew:onboard <task>` | Turns a task that runs in plain sessions into a Crew task. | [Onboarding](docs/guide/onboarding.md#onboarding-a-task-from-plain-sessions) |
| `/crew:status` | A link to the live dashboard, how far the task is and who waits. No model call. | [Status](docs/guide/progress.md#status-ask-the-lead) |
| `/crew:tasks` | Every Crew task on this machine, with its status. Works in any session. No model call. | [Every task on this machine](docs/guide/progress.md#every-task-on-this-machine) |
| `/crew:visualize` | A link to the office: the team at work in pixel art. For fun. | [The office](docs/guide/dashboard.md#the-office) |
| `/crew:standup` | Every role says what is done and what is next, and the lead sums it up. | [Standup](docs/guide/progress.md#standup-where-the-task-stands) |
| `/crew:estimation` | When the task will be done, from the team's guesses and its measured pace. | [Estimation](docs/guide/progress.md#estimation-when-will-it-be-done) |
| `/crew:pause` | Everyone stops and waits. | [Pausing](docs/guide/resume.md#pausing-a-task) |
| `/crew:continue [task]` | Ends a pause, or brings an unfinished task back with its team. | [Coming back](docs/guide/resume.md#coming-back-in-team-mode) |
| `/crew:restart` | Relaunches the team for a Claude Code update. | [Restarting](docs/guide/resume.md#restarting-for-an-update) |
| `/crew:handoff [task]` | Writes down everything a later team needs, then lets the work go. | [Handing over](docs/guide/moving.md#handing-work-over-to-a-team-that-comes-later) |
| `/crew:migrate [task]` | Moves the task between Claude Code and Codex. | [Changing tool](docs/guide/moving.md#moving-a-task-between-claude-code-and-codex) |
| `/crew:teleport [host] [path]` | Moves the task to another machine over ssh. | [Teleporting](docs/guide/moving.md#teleporting-a-task-to-another-host) |
| `/crew:doctor` | Checks this machine and, in the lead's terminal, the task. Run it until it says `PASSED`. | [Old tasks](docs/guide/files.md#bringing-an-old-task-up-to-date) |
| `/crew:cleanup <task>` | Deletes a task's stored files after you confirm. | [Cleaning up](docs/guide/cleanup.md#cleaning-up-a-task) |

Most of them are typed in the lead's terminal. In Codex write `$crew status` for
`/crew:status`, and so on; `onboard` and the three role commands are for Claude Code only.

## Guide

| Page | What is in it |
|---|---|
| [Install and update](docs/guide/install.md) | Requirements, superpowers, updates, coming from `workflow` |
| [Start a task](docs/guide/start.md) | One terminal or three, [the flow step by step](docs/guide/start.md#the-flow-step-by-step), [more than one engineer](docs/guide/start.md#more-than-one-engineer-and-qa) |
| [Agree on the task](docs/guide/planning.md) | [Requirements and the alignment page](docs/guide/planning.md#requirements-through-the-brainstorming-skill), [the goal and the Later list](docs/guide/planning.md#the-goal-and-the-later-list), [asking for more](docs/guide/planning.md#asking-for-more-after-the-start), [who asks you](docs/guide/planning.md#only-the-lead-asks-you) |
| [See where a task stands](docs/guide/progress.md) | Status, [the board and the status bar](docs/guide/progress.md#see-the-progress), standup, estimation, all tasks |
| [The dashboard and the office](docs/guide/dashboard.md) | The two live pages |
| [Pause, come back, go on](docs/guide/resume.md) | Pausing, coming back, updates, the next task, [several tasks at once](docs/guide/resume.md#several-tasks-at-once), [when something stalls](docs/guide/resume.md#when-something-stalls) |
| [Onboarding](docs/guide/onboarding.md) | Taking over work from plain sessions |
| [Move a task](docs/guide/moving.md) | To the other tool, to a later team, to another machine |
| [The task files](docs/guide/files.md) | [Where they are](docs/guide/files.md#where-the-task-files-are), [the brief](docs/guide/files.md#the-brief-a-long-task-stays-small), converting an old task |
| [Clean up](docs/guide/cleanup.md) | [What leaves the drive and when](docs/guide/cleanup.md#no-junk-left-on-the-drive), deleting a task |
| [Rules, settings and limits](docs/guide/limits.md) | [What the plugin holds](docs/guide/limits.md#what-is-enforced-and-how), [models, effort and other settings](docs/guide/limits.md#settings-and-limits) |
| [Codex CLI](docs/guide/codex.md) | Everything that is different in Codex |
| [Developing the plugin](docs/guide/developing.md) | Files, tests, releases |

## License

MIT. See [LICENSE](LICENSE).
