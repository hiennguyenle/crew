# The task files

Where a task is stored, what each role reads of it, and how an old task is converted. Back to the [README](../../README.md).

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
  [`/crew:cleanup <task>`](cleanup.md#cleaning-up-a-task).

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
