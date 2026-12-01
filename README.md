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

```bash
claude plugin marketplace add /Users/hien/Repositories/claude
claude plugin install workflow@hien-tools
```

Requires Claude Code 2.1.224 or later.

## Daily use

Open three terminals in the repo, all in the same permission mode:

```bash
claude --model claude-fable-5-2 -n principal-engineer:<task>   # then: /workflow:principal-engineer <task>
claude --model claude-opus-5-5  -n engineer:<task>             # then: /workflow:engineer <task>
claude --model claude-opus-5-5  -n qa:<task>                   # then: /workflow:qa <task>
```

Start them one at a time and let each one join before the next. Then tell the
principal what you want built. From there the sessions notify each other; you watch,
and step in when one of them asks you something.

## Things to know

- A role command needs a task name: letters, digits, dot, dash, underscore.
- A role only reaches sessions that are open. If one is closed, the sender tells you
  which terminal to open and stops. Open it and run its role command again: it reads
  the task folder, tells the others it joined, and the task carries on.
- Never put a role session in plan mode, and answer its dialogs: a session in plan
  mode or waiting in a dialog does not act on notices.
- The role comes back by itself after `/compact` and after `claude --resume`. It is
  lost after `/clear`: retype the role command.
- No role commits or pushes unless you ask it to.
- The model is not switched for you. A role warns once when the session runs a
  different model from the one it expects.

## After editing the plugin

Claude Code reads this plugin live from this folder, so whatever is checked out here
is what every session runs. Keep `main` checked out with a clean working tree, and
edit on a branch only while no role session is running.

After a change, bump `version` in `workflow/.claude-plugin/plugin.json`, then:

```bash
claude plugin marketplace update hien-tools
claude plugin update workflow@hien-tools
```

Restart open sessions to pick the change up.

## Tests

```bash
node --test workflow/hooks/role-hook.test.js
```
