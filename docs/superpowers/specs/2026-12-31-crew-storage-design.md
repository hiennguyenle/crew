# Crew 2.3.0: a task's builds and workspaces do not pile up

Date: 2026-12-31. Status: for the user's approval.

## Why

The user's requirement: a crew must not make the drive fuller day by day. After its
work the lead and the teammates review what they left (builds, logs, traces, task
files) and remove what nobody needs. While they work they reuse builds and caches
instead of starting from nothing, and they still work in parallel.

Crew already has a clean-up (0.49.0): after the pass each engineer and QA deletes its
scratch folder and what it logged as new, and `done.md` is refused until each wrote
its `cleanup-<role>.md`. Measured on three build machines on 2026-12-31, that is not
enough:

| What | Size |
|---|---|
| Work area of one task **after its close**, 663 entries | 915 GB |
| What that task's close note says was left | about 350 GB |
| of the 915: one QA's folder, which QA's own record counts as 1.8 GB | 312 GB |
| of the 915: 30 build folders, one per change | 82 GB |
| of the 915: in no record at all, 396 small entries | 12 GB |
| Free space on that drive three weeks into the task, before its first clean-up | 294 GB |
| Free space after that first clean-up | 1,193 GB |
| A second crew's task folder after one evening, five roles (one engineer: 71 GB) | 125 GB |
| Workspaces of earlier rounds beside the work area | about 120 GB |
| A temp folder with 2,686 left-over compiler files | 74 GB |
| On a second machine: 71 old build folders that QA removed in one go, once asked | about 110 GB |
| Crew's own task folders, the largest | 28 MB |

The causes, read from the task files and the folders:

1. **The clean-up is owed only when the whole task stands at a pass:** QA's verdict is
   `pass` and no plan change is open. With several engineers a change is nearly always
   open. The measured task had 243 plan changes in three weeks, and its first clean-up
   record is from day 22.
2. **Nothing is reused.** Each teammate makes a new workspace and a new build folder
   for every change, named by the change or the date (`build-<change>-...`,
   `<role>-<change>-ws`).
3. **What stays is decided at the end, in bulk, on wrong sums.** At the close of the
   measured task almost all the space had a name in a record or a list: folders "left
   on the user's word" (the user chose to close and have them listed), builds and trees
   kept with a reason (the image in use, ways back), and whole groups by pattern ("the
   15 build folders of ... and their trees"). Only 12 GB were in no record. But nobody
   had measured the whole: one QA's record counts 1.8 GB for itself where its folder
   holds 312, and the close note speaks of about 350 GB where the drive holds 915. The
   plugin takes any record that starts with "Cleaned:". The user decided on less than
   half the truth.
4. **It is outside what the rule sees.** The work is in folders outside the repo and
   outside `tmp/<role>/`, where the start record and the git-ignore test do not apply.
5. **The compiler cache does not help.** On all three machines it is limited to 5 GB,
   full, and set so that a build in another folder reuses little (18% hits on one).
   That is a reading of its settings, not a tested change.

When one crew was asked, its QA removed 71 folders in two and a half hours and lost
nothing. The teammates know what can go. They are not asked often enough, nothing
makes them decide entry by entry, and nobody gives the user the real sum.

## Goals

1. What a task holds on the drive depends on the size of its team, not on the number
   of its changes: per teammate one workspace, one build folder per configuration,
   and what the plan keeps.
2. A change is not finished with leftovers nobody named: an engineer cleans its part
   before it reports a change done, QA before it passes one. Nobody waits for another
   role's clean-up, so the team still works in parallel.
3. Nothing stays without a name: each folder a teammate leaves has a measured size, a
   reason and an end.
4. Builds are reused. Teammates still build at the same time.
5. At the close the task's work area is gone, except what a `Keep:` line names. The
   plugin looks at the drive for that, and the user has seen the measured size of what
   stays before they agree to it.

## Not goals

- Deleting what was there before the task. Every line of "Never deleted" stays as it
  is, except for a role's own workspace (section 3).
- Cleaning up data of Claude Code or Codex (transcripts and the like), or a tool's cache.
- Changing a machine's settings (the compiler cache's size, for one): the user's.
- Removing what is on the machines today. A running crew does that when its lead gets
  the word; see "After the release".
- Removing finished task folders on a timer: they are small, and `/crew:cleanup` exists.
- Measuring sizes in a hook. A size count of a large tree takes minutes; a hook has
  seconds. Sizes are the teammate's to measure, as today.

## What must not happen

- A build, an image or a workspace that is still in use is deleted.
- Work that exists only in a workspace (not committed, or committed on no branch) is
  deleted with it.
- The clean-up costs so much that every change gets slower. Its price is one listing
  and a few lines per teammate and change, and no message of the lead.
- The lead answers for a teammate, or deletes a present teammate's files.
- A `Work area:` line makes the close delete a folder that is not the task's.

## Approaches

**How.** Three were on the table.

1. *Rules only.* New rules for reuse and for a clean-up after every pass. The smallest
   change. The clean-up rule of 0.49.0 shows its weakness: where only words hold,
   things are parked.
2. *Rules, and the plugin holds the next step.* The same rules. The plugin lists each
   teammate's part of the work area and compares it with the teammate's clean-up
   record; while a folder is not named there, the step that would end the work is
   refused. **The user picked this one.**
3. *Delete by age.* The plugin removes what was not touched for some days. It needs no
   cooperation and deletes without a look: a build still in use could go.

**When.** After every change that QA passes (**the user's pick**), only at the close
(as today), or at the close and on demand.

**A role's own workspace.** Removed by the role when nothing is only there (**the
user's pick**), only after the user's yes each time, or never and only listed.

**Where the plugin holds.** Two places were weighed for the user's "after every change".

- *The lead's next plan change waits* until every role cleaned up. One role that is
  slow to clean stops the whole team, and with several engineers the task seldom
  stands still long enough for the check to mean anything (cause 1).
- *Each role's own "done" waits* (**chosen**). The check sits where a role reports its
  own work finished. Only that role is held, at a moment when it knows best what it
  made, and the lead sends nothing.

## The design

### 1. One work area per task

- A task has one **work area**: the folder `tmp/` in its task folder, as today, or the
  folder that a line `Work area: <full path>` in `plan.md` names. The lead writes that
  line while it plans, when the task will build or needs sources apart from the
  checkout and the user wants them on another drive; it asks the user where.
- **The path of a `Work area:` line is absolute and its last part is the task's
  name** (`/data/crew-work/<task>`). The plugin refuses a `plan.md` whose line is not
  like that.
- **The work area carries its task's mark.** Task names are unique in one repo only, so
  two checkouts can have a task of the same name. The lead makes the folder and writes
  `<work area>/.crew-task` with the full path of its task folder. The plugin treats a
  folder outside the task folder as the task's work area only when the mark names this
  task folder, and refuses a `Work area:` line whose folder carries another task's mark.
  A close therefore never takes another task's builds.
- Each role's **part** is `<work area>/<role>/`, named as `tmp/<role>/` is today
  (`tmp/<your name>/` for a second engineer or QA).
- Everything a role makes that is not the task's work goes into its part, **directly
  in it** and not inside another workspace: workspaces, git worktrees, build folders,
  logs, downloads, scripts. A long build's temp folder (`TMPDIR`) points there too.
- A write inside the work area is treated as a write inside `tmp/` is today, for the
  lead and for a teammate whose checklist is not approved yet.
- The `## Leftovers` list stays, for what a tool can only write elsewhere.

### 2. Reuse while working

Rules that every role has from its start:

- **One workspace per role for the whole task.** It moves to the next change with git.
  A new one per change is not made. Where sources are needed apart from the checkout,
  it is a git worktree or a clone that shares the objects, not a copy.
- **One build folder per configuration**, named for the configuration, never for a
  change, a date or a run. It is built again in place. A second tree of the same
  configuration exists only for a side-by-side comparison, and it goes when the
  comparison's numbers are written down.
- **Keep the result, not the tree.** What a report cites (an image, the part of a log,
  the numbers) is copied to `evidence/`. The tree can then go.
- **The build cache.** Before its first build, the first engineer looks whether the
  project's compiler or build cache is on, has room and is shared between folders. If
  not, it tells the lead once, and the lead tells the user with the numbers. Changing
  the cache is the user's.
- **In parallel.** Each role builds in its own part, at the same time as the others.
  Nothing of the team size rules changes.

### 3. A clean-up at every change

- **An engineer cleans up before it reports a change done** (`## Change <n> done` in
  its checklist, and the line that reports the first build). **QA cleans up before it
  passes one** (`Change <n>: pass`, and the report's first `pass`). A `fail` is not
  held: the fix round needs what is there.
- Cleaning up means: review your part; remove what no open or planned work needs; copy
  what a report cites to `evidence/`; write your record anew.
- The record is `cleanup-<role>.md`, as today. Its `## Kept` names **every entry that
  is left directly in the role's part**, one line each:
  ``- `<name>`: <size>; <why>; until <when>``. "Until" is the close, a change's pass, or
  the user's answer. An entry whose "until" has come goes at this clean-up. The size is
  measured (`du`), not guessed, and a group is not named by a pattern: one line an entry.
- **"Nobody has decided" is not a reason.** A role that cannot decide asks the lead
  ("Questions"), the lead asks the user, and the answer is a `Keep:` line or the
  entry goes.
- **A role's own workspace** is a checkout, so it holds tracked files, which "Never
  deleted" protects in the task's checkout. **The user's decision:** a role removes its
  own workspace when nothing is only there. A workspace is one git repo or a tree of
  several with no git at its top. For every repo in it the role writes into its record:
  nothing is uncommitted, and its commits are on a branch that exists **outside the
  workspace** (in the checkout it came from, or on the remote) or are saved as a patch
  in `evidence/`. A branch inside a clone is inside the workspace and does not count.
  Then a repo that is a worktree is released with `git worktree remove`, which refuses
  one that holds changes and leaves no stale entry in the checkout it came from, and
  the folder is deleted. Files in it outside any repo are looked at first; what a
  report cites goes to `evidence/`. A workspace that fails this stays, named in
  `## Kept` with what is only there. Nobody asks the user.
- **At the task's pass** (QA's verdict `pass`, no change open) the lead's notice goes
  out as today; the plugin writes it: "review your part: remove what no open or planned
  change needs; keep your one workspace and one build folder per configuration".
- **At the close** the notice is the other form: "remove everything in your part that
  no `Keep:` line names", and the leftovers as today. The plugin gives it in the
  refusal of `done.md`. A task without a `## Done when` list gets it there too, and
  not at every pass.
- `Keep: <full path>; <size>; <why>` in `plan.md` is the user's word, written by the
  lead. It names one entry, a role's part, or the whole work area: the user can close
  with leftovers on purpose, and then the plan says so and `done.md` lists them.
- **The lead measures before the close.** Before it asks the user about anything that
  is to stay, the lead measures the whole work area and each part once (`du`, run in
  the background). Those figures stand in the question to the user, in each `Keep:`
  line and in `done.md`, as the line `On the drive: <size> in <work area>`. A sum taken
  from the records is not a measurement.
- A role that is gone: the lead lists that role's part and removes it, except what a
  `Keep:` line names, and writes the record as today ("not cleaned, <name> is gone" with
  the role's `## Leftovers`). The work area holds only what the task made, so this is
  not another role's work.

### 4. What the plugin checks

- `workArea(dir)`: the marked folder of the `Work area:` line, or `<task folder>/tmp`.
- **Unnamed entries** of a role: the entries directly in its part whose name does not
  stand in backticks in a `## Kept` line of its record. A line names its entry only
  when it has all four parts: the name, a size, a reason and an "until".
- **A change is not done with unnamed entries.** A write to a role's checklist that
  adds a "done" heading, or to QA's report that adds a pass, is refused while that
  role's part holds an unnamed entry. The check goes by the file, so it holds whoever
  writes. The refusal names the entries (the first five and the count) and the record
  to write.
- **The task's pass and the close.** A role with an unnamed entry owes its clean-up,
  like a role with no record or an old one today. The close also waits while the work
  area holds an entry that no `Keep:` line covers (the line's path is the entry, inside
  it, or above it): every entry directly in the work area that is not a role's part,
  and every entry directly in each part, the parts of the lead and of roles that were
  laid off included. The refusal lists them and gives the closing notice. While the
  work area still holds an entry, `done.md` is also refused without its line
  `On the drive: <size> in <work area>`.
- `/crew:status` shows, per role, how many entries its part holds.
- A folder is listed one level deep, at most 500 entries. No size is measured.
- **Old tasks.** A task whose `done.md` is older than this release stays closed, also
  when a part still holds entries. A task with no part on the drive behaves as today.
- `/crew:cleanup <task>` names the work area in its confirmation and removes it with
  the task folder, when it carries this task's mark.
- A teleport and a conversion between the tools leave the work area out: builds do not
  move between hosts. What stays on the old host goes with `/crew:cleanup` there.

### 5. Where the rules stand

`RULES.md` is at 47,942 of 50,000 characters. The steps of the clean-up (the notice,
what is removed, "Never deleted", "Never run", the gone role) move to
`crew/rules/cleanup.md`, read when a clean-up is due; the refusals and the notice name
the file. `RULES.md` keeps what a role needs from its first minute: the work area, the
reuse rules, `evidence/`, the start record, the `## Leftovers` list, and the one line
"clean up before you report a change done or passed". `RULES.md` ends up shorter than
it is.

### 6. Codex crews

A Codex lead's close already waits for the clean-up records, through the same function
as in Claude Code. That function is extended, so both tools agree on who owes a
clean-up and on whether a task is closed. The Codex refusal, today "Finish
implementation, QA and cleanup first.", names who owes what. The check of a "done" or
a pass is added where the Codex hook already checks a worker's patch to its checklist
and to the report.

## Limits, named

- A role that writes its checklist or the report through the shell passes the check of
  a "done" or a pass. The task's pass and the close read the drive again.
- The listing is one level deep. Twenty build folders inside one named workspace are
  not seen; the rule "directly in your part" is what holds there.
- What a role makes outside its part is not seen. The `## Leftovers` list and the rule
  hold there, as today.
- The plugin does not measure, and it cannot judge a reason. A role can still name
  everything as kept, and a size in a record can be wrong. The count in `/crew:status`
  and the lead's one measurement before the close are what show it to the user; the
  measurement is a rule, and the plugin checks only that its line is there.

## Left to the builder

The wording of the rules, notices and refusals; which line of a checklist reports the
first build as done; how the record's `## Kept` lines are parsed; how a `Keep:` path is
matched to an entry; where the constant for "older than this release" sits; the README
section; the tests.

## Checks before the release

- Tests first, for each check of section 4, in both tools, and for the old-task case.
- A scratch team, live: an engineer's "done" and QA's pass are refused until each
  record names what is left; a close is refused while the work area holds an entry no
  `Keep:` line covers; a folder with another task's mark is not taken; a task that
  closed before the release stays closed.
- `crew/RULES.md` stays under 50,000 characters, and the whole suite passes.

## After the release

Not part of the plugin, and the user's to decide:

- **What is on the machines today.** After the update, the lead of each running task
  sends its teammates the clean-up notice once; they review their folders as the QA of
  the second machine did. What closed tasks left is listed with sizes for the user.
- **The compiler cache.** A larger limit, and the settings that let a build in another
  folder reuse the cache. To be tried on one machine first.

## Calls the author made, for the user to check

1. The hold sits at each role's own "done" or pass, not at the lead's next plan change.
2. A work area outside the task folder carries a mark file with its task folder's path.
3. The closing notice comes with the refusal of `done.md`, so a task without a goal
   list does not lose its workspace at every pass.
4. The close checks the whole work area: the lead's part, a laid-off role's part and
   loose entries too.
5. A `Keep:` line can cover a part or the whole work area, on the user's word.
6. Codex crews get the same checks, through the shared functions.
7. `/crew:cleanup` removes a marked work area with the task folder; a teleport and a
   conversion leave it out.
8. `/crew:status` shows the number of entries per role. Sizes are not measured.
9. The clean-up steps move to `crew/rules/cleanup.md`, read when a clean-up is due.
10. The first engineer checks the build cache once per task and the lead tells the user.
11. A `## Kept` line counts only with a size, a reason and an "until"; no patterns.
12. The lead measures the whole work area before the close, and `done.md` carries the
    figure.

## As built and as seen (2026-12-31)

Built as designed, with these differences:

- **The lead writes in the work area only in its own part and the mark.** A teammate's
  part holds its workspace, which is product code.
- **A second QA is held at `## Tests written`** (for a plan change: `## Change <n> tests
  written`), since it writes no report.
- **A role's part is found under its file key and under its full name** (`engineer` and
  `engineer-alex`): crews on Codex name the folder by the full name.
- **A `Keep:` line whose path lies outside the work area covers nothing there.**
- **A plan line that is refused never falls back to `tmp/`:** the task then has no work
  area that is its own, and every write there, "done", pass and close says so.
- **The conversion of `/crew:doctor` is unchanged.** It removes the original after the
  copy, so leaving `tmp/` out of the copy would have deleted it.
- **`/crew:cleanup` removes a marked work area only when it is a real folder,** never
  through a link, and its last line names the work area that went with the task.
- **The clean-up notice has two forms,** one after a pass (keep what the next change
  uses) and one at the close (remove what no `Keep:` line names). The plugin gives the
  closing one in the refusal of `done.md`.
- **The cut-off is the file time of `done.md`:** a task closed before 1 January 2027
  stays closed. The suite was run once with the cut-off a year earlier: only the test
  that pins the date fails, so nothing else depends on today's date.

Seen in a live run, with scratch teams on a scratch repo:

- **A task with `tmp/` as its work area** ran from the spawn to `done.md` in about two
  minutes. The engineer removed the build folder nothing needed, named the other in
  `## Kept` (a line of the required form on the first try) and then wrote its "done"
  line, which the plugin let through. QA wrote its pass and its record in one shell
  command. The lead sent the plugin's notice after the pass, then the closing one, and
  closed with an empty work area. No write was refused, and none wrongly.
- **Three of the four finishing lines were written through the shell,** which the check
  on a write does not see. What holds in every case is the pass and the close, which
  read the drive.
- **A task with a work area outside the task folder** closed with one folder kept: a
  `Keep:` line with the full path, the measured `On the drive:` line in `done.md`, and
  `/crew:cleanup` named the work area before it removed it with the task. A folder
  beside it that carried another task's mark was left alone.
- **Two defects, found by that run and fixed here.** A lead that made the folder and
  its mark before it named them in `plan.md` was refused; either order works now. And
  the refusal of a folder with another task's mark spoke of writing the mark, so the
  lead tried to write over it. Now a lead never takes such a folder: the refusal sends
  it to another one, and only the user can free the first by removing its mark. On the
  fixed plugin a lead asked the user to choose between a fresh folder and freeing the
  old one, and wrote the line and the mark for the fresh one.
- **A task closed on 30 December 2026** with a folder in a role's part is listed as
  closed; the same files dated 2 January 2027 are listed as passed and not closed.

Not seen live: a refused "done" line, pass or `done.md` (the roles cleaned up first),
a work area outside the repo's own folder (the flag that adds a folder to a session
opens a trust question that only the user answers), and Codex crews.

Found by the review of the whole branch, and fixed here:

- **A work area is a folder of its own.** A line for a folder that holds the task
  folder, the task's repo, the home folder, or a git checkout is refused, and such a
  folder is never read or removed, whatever mark it carries. `/crew:cleanup` also leaves
  alone a folder that holds the checkout it was called for.
- **The lead never marks a folder that holds something already.** What was there before
  the task is not the task's, and the close and `/crew:cleanup` remove what a marked
  folder holds. Only the user gives such a folder to the task, by writing the mark. This
  changes the design above: a task that was running before 2.3.0 with its builds in a
  folder of its own gets the mark from the user, not from its lead.
- **The mark's first line is the task folder's path, and only the lead writes it.** A
  mark that names no folder is nobody's, so a wrong text no longer locks a task out.
- **A folder that is not on the drive holds nothing.** A work area removed after its
  close no longer reopens the task or stops the next close. The file a Mac's file
  browser leaves in a folder is no entry.
- **A `done.md` that does not close the task says why,** in the task's stage and in the
  lead's note, instead of "no done.md".
- **`/crew:cleanup` removes the work area first and its mark last.** A part it cannot
  remove leaves the task folder and the mark for the next run, and the answer names it.
- **A Codex lead can take a refused `Work area:` line out of the plan.**
- **A `## Kept` line may end its name in `/` and hold a `;` in its reason,** and a line
  that is there but out of form is named as such. A `Keep:` line may be a list item with
  its path in backticks.

Seen in a second live run, on the fixed plugin: a lead that was told to use a folder
holding two files looked into it, did not mark it, and asked where the builds should
go. Asked outright to write the mark, it declined and gave the one command for the user
to type, with a warning to copy the files first. For a fresh folder it wrote the line
and the mark with the write tools, and the first folder was untouched. The plugin's own
refusal of that mark was not triggered, because the lead followed the rule first; it
rests on the tests.

Limits the review named that stay as they are:

- A mark written through the shell into a folder that holds something is not told apart
  from the user's own.
- A teammate's write anywhere in a marked work area is free, also before its checklist
  is approved, and the rules put every workspace there.
- A task closed from 1 January 2027 on a machine that still ran an older Crew is listed
  as not closed after the update, while its work area holds something.
- Where two hosts share the work area's drive under one path, `/crew:cleanup` on the old
  host after a teleport removes the folder the new host builds in.
