# Clean up

What Crew removes from the drive, when, and how to delete a task. Back to the [README](../../README.md).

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
