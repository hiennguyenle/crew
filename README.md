# workflow: role commands for Claude Code sessions

A Claude Code plugin that gives a terminal session a role on a named task. You open
one session per role, and the sessions hand work to each other.

| Command | Role | Expected model |
|---|---|---|
| `/workflow:principal-engineer <task>` | Defines the task with you, writes the plan, reviews both checklists, reports at the end | Fable |
| `/workflow:engineer <task>` | Writes the implementation checklist, implements after approval | Opus 5.5 |
| `/workflow:qa <task>` | Writes the test checklist, adds the tests after approval, runs them and the existing suite | Opus 5.5 |

Everything the roles produce for a task lands in `docs/workflow/<task>/` in the repo
you are working in: `plan.md`, `impl-checklist.md`, `test-checklist.md`,
`qa-report.md` and `sessions.md`. The full rules are in `workflow/RULES.md`.

## Install

Inside Claude Code:

```
/plugin marketplace add hiennguyenle/workflow
/plugin install workflow@hien-tools
```

Or from a shell:

```bash
claude plugin marketplace add hiennguyenle/workflow
claude plugin install workflow@hien-tools
```

Then restart open sessions. Requires Claude Code 2.1.224 or later and `node` on your
PATH (the plugin's hook is a small node script with no dependencies).

The repository is private, so the machine needs git access to it (for example
`gh auth login`, or an SSH key and `git@github.com:hiennguyenle/workflow.git` as the
marketplace source).

To update later:

```bash
claude plugin marketplace update hien-tools
claude plugin update workflow@hien-tools
```

## Daily use

The principal engineer is the main session. Open the three terminals in the repo in
this order, all in the same permission mode and with the same task name:

```bash
# 1. the main session
claude --model claude-fable-5-2     # then: /workflow:principal-engineer <task>
# 2. the engineer; it tells the principal it is here
claude --model claude-opus-5-5      # then: /workflow:engineer <task>
# 3. QA; it tells the principal it is here
claude --model claude-opus-5-5      # then: /workflow:qa <task>
```

The role command names each session `<task>-<role>` for you, for example
`battery-fix-engineer`. To come back to one later:

```bash
claude --resume battery-fix-engineer
```

Tell the principal what you want built and work out the plan with it. The engineer and
QA only announce themselves and wait. **Nothing starts until you approve the start in
the principal's terminal.** After that the sessions notify each other; you watch, and
step in when one of them asks you something.

## Several tasks at once

The task name is the key. Each task has its own three sessions and its own folder
`docs/workflow/<task>/`, and tasks never talk to each other:

- A session holds one role on one task. For another task, open new terminals, or run
  `/clear` in a session and then the role command for the new task. A second role
  command in a session that still holds a role is refused.
- A role session cannot message a session that belongs to another task, in any form.
  The plugin blocks the send. Workflow notices are held tighter still: they go only to
  the session listed for the role in the sender's own `sessions.md`, by short id.
- If a notice for another task does arrive (for example from a stale `sessions.md`
  line), the receiving role does not act on it and tells you.
- The block works on tasks whose sessions took their role through the role command on
  this machine. It does not stop a role session from messaging a session that holds
  no workflow role.

## Things to know

- The start is yours alone: the principal asks you once the plan is ready, and no
  other session can approve it.
- A role command needs a task name: letters, digits, dot, dash, underscore.
- A role only reaches sessions that are open. If one is closed, the sender tells you
  which terminal to open and stops. Open it and run its role command again: it reads
  the task folder, tells the others it joined, and the task carries on.
- Never put a role session in plan mode, and answer its dialogs: a session in plan
  mode or waiting in a dialog does not act on notices.
- The role command replaces any name you gave the session with `-n` or `/rename`.
- The role comes back by itself after `/compact` and after `claude --resume`. It is
  lost after `/clear`: retype the role command.
- No role commits or pushes unless you ask it to.
- When QA cannot run a repo's tests at all, it reports `Verdict: blocked` and asks you.
- After each handoff a role tells you what it sent and what should appear next. If
  that never appears, look at the terminal it named.
- The model is not switched for you. A role warns once when the session runs a
  different model from the one it expects.

## Developing the plugin

Try a change without installing anything:

```bash
claude --plugin-dir /path/to/this/repo/workflow
```

You can also add your clone as the marketplace
(`claude plugin marketplace add /path/to/this/repo`). Claude Code then runs the plugin
live from that folder, so whatever is checked out there is what every session runs:
keep `main` checked out with a clean working tree, and edit on a branch only while no
role session is running. A marketplace name can be added once, so use either the
clone or the GitHub source for `hien-tools`, not both.

To release a change: bump `version` in `workflow/.claude-plugin/plugin.json`, commit,
push, and run the two update commands above on each machine.

## Tests

```bash
node --test workflow/hooks/role-hook.test.js
```
