# Crew 2.4.0: `/crew:tasks`, every task on this machine

Short design, for a small feature. Date: 2026-12-31.

## Why

The user wants to open Claude, type one command, and see every task the crews have on
this machine, with the status of each: in progress, paused, done.

Today a bare `/crew:continue` lists the tasks of the repo it is typed in, as the first
step of taking one over; it does not say "paused" or whether a lead runs the task now.
`/crew:status` works only in a lead's terminal, for its one task. Nothing lists tasks
across repos.

## Goal

One read-only command, `/crew:tasks` in Claude Code and `$crew tasks` in Codex, that
lists every Crew task stored on this machine, grouped by repo, with one status each.

## Not goals

- It takes no role, writes nothing, asks no teammate and starts nothing.
- No tasks of other machines: a task that was teleported away shows as "moved".
- No sizes on the drive (`/crew:cleanup` lists those) and no progress detail
  (`/crew:status` shows that for one task).
- No filter or argument in this version.

## What must not happen

- The command is slow: the prompt hook has 5 seconds, and a machine can hold a thousand
  session records.
- It lists a folder that is no task, or fails because a record points at a folder that
  is gone.
- It changes anything on the drive.

## Approaches

How the other repos are found:

1. **From what Crew already keeps (chosen).** The repo of the session, every repo folder
   of the shared task home (its `repo.txt` names the repo), and every repo that a Crew
   session record of either tool names. No new state to keep right.
2. **A registry file** that the hooks append to when a task is created. Exact from then
   on, but tasks made before the update are missing until a hook runs in their repo, and
   a moved or deleted repo leaves a stale line.
3. **Scanning the drive** for `.crew` folders. Finds everything, and is far too slow for
   a hook on a large drive.

## The design

**Where tasks are looked for.** In each repo found as above: `.crew/` (Claude Code), the
repo's folder in the shared home (older Claude Code tasks) and `.crew-codex/` (Codex). A
folder counts as a task by the rule the other commands use (its name is a task name). In
one tool a name is one task, as for the other commands; the same name in both tools is
two tasks. A record that names a folder that is gone, or a folder that is no task home,
is skipped: only `.crew` and `.crew-codex` of a repo, a repo's folder in the shared home
and Codex's fallback folder hold tasks.

**One status per task**, the first that applies:

| Status | When |
|---|---|
| moved | teleported to another host |
| handed over | let go by its lead for a team that comes later, in either tool |
| done | closed by the lead |
| paused | a pause is in force |
| passed | QA passed it, the lead has not closed it |
| in progress | the start is approved |
| planning | no approved start yet |

**Beside the status:** the tool (Claude Code or Codex); `lead running` when a session
that leads the task runs now, else nothing; and when the task's files last changed
("12 min ago", "yesterday", a date).

**What the user sees:**

```
Crew tasks on this machine: 4 in 2 repos

my-app  /path/to/my-app
  battery-fix     in progress   Claude Code   lead running   12 min ago
  login-timeout   paused        Claude Code                  yesterday
  ota-retry       done          Codex                        2026-12-29

other-repo  /path/to/other-repo
  sensor-cal      planning      Claude Code                  3 days ago

To go on with one: open Claude Code (or Codex) in its repo and type /crew:continue <task>
(Codex: $crew continue <task>).
```

**Order and caps.** The session's repo first, then the others by their newest change. In
a repo: tasks with a running lead, then the other unfinished ones, then the finished
ones, each by newest change. Every unfinished task is printed; of the finished ones the
3 newest of a repo, with the rest counted ("and 7 more done"). A hook's answer is cut at
10,000 characters, so the whole text stays under 9,000 and ends with a count of what it
left out ("and 12 more tasks in 3 repos").

**Time.** The prompt hook has 5 seconds. The listing reads every record folder once,
starts no process per record or per task, and stops reading after 1.5 seconds: it prints
what it has and counts the rest.

**Answering.** In Claude Code the plugin answers the command itself, with no model call,
as `/crew:status` does, from any session with or without a role. Where a hook cannot end
the prompt, the model gets the list as a note and shows it. In Codex the list comes back
as the command's context, as `$crew status` does, also in a session that leads no task.

**Texts.** A row in the README's command table and a short section; the skill file of
the command; `tasks` in the Codex skill's command list.

**Version 2.4.0** in both manifests.

## Also in 2.4.0: the teammates' tab in cmux

Asked for on 2026-12-31. When a lead runs in cmux, the plugin opens a split that shows
the teammates' tmux session. The split's tab has no name, so cmux shows its command
(`exec '/usr/bin/tmux' -L claude-swarm-… attach`). The plugin now names the tab
`<task> team` right after it opens the split, with one rename call of cmux 2 (seen live:
the tab has no name before the call and keeps the given one after it). A split opened
through the older cmux command is left as it is.

## Limits, named

- A repo is found through the shared home or a session record. A repo with neither (the
  settings folder was emptied, or task folders were copied from another machine) is
  listed when the command is typed inside it.
- A Codex task kept in Codex's fallback storage is listed only when a session record
  names its repo.
- The status is read from the task's files at the moment of the call.

## Checks before the release

- Tests first: two repos and both tools; each status; a task in two places listed once;
  a record that points nowhere and a folder that is no task skipped; the caps; the
  answer with no model call from a plain session and from a lead; `$crew tasks` in a
  fresh Codex session; nothing on the drive changed by the call.
- A timing test with a thousand session records.
- One live look in a scratch session: the command costs no model call.
- The whole suite, `claude plugin validate`, and one fresh reviewer on the branch.

## Left to the builder

The exact column widths and wording of the lines, and how the time is rounded.
