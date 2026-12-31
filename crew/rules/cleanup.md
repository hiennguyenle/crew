# Crew rules: clean up

One part of the crew rules, read when its moment comes: a clean-up is due (before you report a change done or passed, on a `clean up` notice, before the close), or the plugin refused a line and named this file. `RULES.md`, one folder up, holds the rest and is read first; a section named in quotes that is not in this file is there, or in the file that its heading there names.

## Clean up: the steps

"Clean up", in `RULES.md`, says where a role keeps what it makes and how it uses it again. This file says what happens when a clean-up is due.

**The work area and its mark.** The work area is `tmp/` in the task folder, and then it needs no line and no mark. When the builds are to lie elsewhere (another drive, a place the user names), the lead writes `Work area: <full path>` into `plan.md`. The path is absolute, lies outside the task folder, and its last part is the task's name. It is a folder of its own: never a repo, a checkout, the home folder, or a folder that holds one of them, because `/crew:cleanup` removes a marked work area whole. The lead makes that folder and writes `<work area>/.crew-task`, before anyone builds there. Its first line is the task folder's full path, and it has no other. Only the lead writes the mark. Until the mark is there the folder is not the task's: the plugin refuses writes into it, and while the folder is on the drive also every "done" and pass, and the close, and says so.

- The line and the mark may be written in either order.
- A folder that holds something already is not yours to mark: what was there before the task is not the task's, and the close and `/crew:cleanup` would remove it. The plugin refuses the mark. Take a fresh folder. Only the user can give it to the task, by writing the mark themself: ask them, and tell them what the folder holds.
- A folder that carries the mark of another task is not yours, and a lead never writes over that mark: the plugin refuses the line and the mark. Take another path. Only the user can give that folder to this task (the same task after a move between Claude Code and Codex on one machine): they remove its `.crew-task` themself, and then you write the mark and the line.
- After a teleport, or a move between Claude Code and Codex, the work area did not come along: builds do not move between hosts. With `tmp/` the team builds again in the new task folder. With a `Work area:` line the lead makes the folder on the new host and writes its mark, or changes the line.
- A task that was running before this rule and has its builds in a folder of its own: that folder holds something already, so the user decides. If its last part is the task's name, they write the mark and you write the line. If it is not, they decide whether the folder is renamed or the builds move.

**Before you report a change done or passed** (each change, and the first build):

1. Stop what you started for this change and no longer need.
2. List your part (`ls`). For each entry: does an open or planned change need it? If not, it goes, after you copied what a report or a checklist cites to `evidence/`.
3. Measure what stays (`du -sh <entry>`), and write `cleanup-<role>.md` anew (named like your other files): the first line `Cleaned: <date> <time> by <role>`, then `## Removed` (each path and its size, and the total freed), `## Kept` and `## Stopped`. `## Kept` has one line for each entry left directly in your part: ``- `<name>`: <size>; <why>; until <when>``. "Until" is the close, a change's pass, or the user's answer. An entry whose "until" has come goes now. A group is not named by a pattern: one line an entry.
4. Write the "done" line or the pass. The plugin refuses it while an entry of your part is not named, and lists the entries. More than 500 entries in a part are never accepted: remove, or gather what belongs together into one folder that you name.

"Nobody has decided" is not a reason to keep something. Ask the lead ("Questions"); the lead asks the user; the answer is a `Keep:` line in `plan.md`, or the entry goes.

**A workspace of your own** is a checkout, so it holds tracked files, which "Never deleted" below protects in the task's checkout. Its code waits for your approved checklist like the checkout's: until then the plugin refuses a write to a file of a git checkout in the task folder or the work area. You remove your own workspace when nothing is only there. A workspace is one git repo, or a tree of several with no git at its top. For every repo in it you write into your record: nothing is uncommitted, and its commits are on a branch that exists outside the workspace (in the checkout it came from, or on the remote) or are saved as a patch in `evidence/`. A branch inside a clone is inside the workspace and does not count. Then a repo that is a worktree is released with `git worktree remove`, which refuses one that holds changes and leaves no stale entry in the checkout it came from, and the folder is deleted. Files in it outside any repo are looked at first; what a report cites goes to `evidence/`. A workspace that fails this stays, named in `## Kept` with what is only there. Nobody asks the user for this.

**After the pass** (QA's verdict is `pass` and no change is open) the lead sends each engineer and QA this notice. The plugin writes it, with the full path of the role's part:

```
[crew] task=<task> from=lead to=<role>
file: <task folder>/cleanup-<role>.md
ask: clean up: the task passed. Stop what you started; review <your part> and your ## Leftovers: remove what no open or planned change needs, keep your one workspace and one build folder for each configuration; never the task's work, what plan.md asks for or keeps, or what was there before; no git clean and no clean or prune command of a tool; write this file; then send the lead one notice "ask: cleaned: <space freed>, <n> kept"
```

**At the close** the notice has another `ask:` line. The plugin gives it in the refusal of `done.md`, so a task that passes many times does not lose its workspace at every pass:

```
ask: clean up: the task closes. Stop what you started; remove everything in <your part> that no "Keep:" line of plan.md names (a workspace only when nothing is only there), and the paths your ## Leftovers marks new and git ignores; never the task's work, what plan.md asks for or keeps, or what was there before; no git clean and no clean or prune command of a tool; write this file; then send the lead one notice "ask: cleaned: <space freed>, <n> kept"
```

On it you do this, in this order, and nothing else:

1. Stop every process you started and left running. Stop a container without removing its volumes (`docker stop`, or `docker compose down` without `-v`).
2. Your part, by the full path the notice gives. After the pass: as in "Before you report a change done or passed" above. At the close: measure, then remove, every entry that no `Keep:` line of `plan.md` names; your workspace by the rule above.
3. Your `## Leftovers`. After the pass: remove what no open or planned change needs; a build folder the next change builds in stays. At the close: measure, then delete, each `new` line, one path at a time, by its own name, and only when all of this holds: nothing below says to keep it; and, inside a repo, `git check-ignore -q <path>` says git ignores it. An untracked file that git does not ignore is work to commit: it stays.
4. Write `cleanup-<role>.md` anew, as above. Write it last, after any change to your checklist.
5. Notify the lead: `ask: cleaned: <space freed>, <n> kept`.

**Never deleted**, whatever is on your list. Each goes under `## Kept` with its size, and the user decides:

- the task's work ("Clean up", in `RULES.md`), and anything `plan.md` asks for or a `Keep:` line names;
- a file git tracks, and an untracked file git does not ignore, in the task's checkout (your own workspace: the rule above);
- anything that was there before the task, even when your builds added to it;
- a config or secrets file (`.env`, `*.local`, editor and IDE settings);
- a volume or a database, unless its own `## Leftovers` line says `new`;
- a shared cache that other work uses too (the package manager's, the build tool's);
- build output another task shares: if `.crew/` holds another task without `done.md`;
- another role's files, anything of another task, the task folder's own files;
- anything you are not sure is the task's.

**Never run** to clean up: `git clean` in any form, `git stash`, `git checkout -- .`, `git restore .`, `git reset --hard`; a tool's own clean or prune command (`flutter clean`, `gradle clean`, `docker system prune`, `npm cache clean`, `simctl erase`); or a delete by a pattern or a folder name you have not looked at first. List what a path holds, then delete that path.

**When the record is missing.** If `plan.md` has no `## Ignored at start` (a task from before that rule) or your checklist has no `## Leftovers`, clean up only your own part, and list under `## Kept` what you think the task made elsewhere.

A second `clean up` notice while you clean, or after you have: answer `cleaned` again and delete nothing more, unless you built again since.

**The lead.** Its own scratch is in `<work area>/lead/`, and in the work area it writes nowhere else but the mark: a teammate's part holds its workspace. After the `clean up` notice it writes nothing into a checklist. A plan change or a new QA run after a clean-up builds again: the clean-up is then done again before the next close. A role that was laid off or never worked on the task writes no clean-up file.

**The lead before the close.** Before it asks the user about anything that is to stay, the lead measures the whole work area and each part once (`du -sh`, run in the background: it can take minutes). Those figures stand in the question to the user, in each `Keep: <full path>; <size>; <why>` line of `plan.md`, and in `done.md` as the line `On the drive: <size> in <work area>`. A sum taken from the records is not a measurement. A `Keep:` line names one entry, a role's part or the whole work area: the user can close with something left on purpose, and then the plan says so. The plugin refuses `done.md` while the work area holds an entry that no `Keep:` line covers, with the closing notice for each role whose part holds one, and while it holds anything and `done.md` lacks that line. What is in the lead's own part, in the part of a laid-off role, or in no part, the lead removes itself: it lists the path first, then removes it by its full path.

**A role that is gone** and cannot be asked: the lead spawns it for the clean-up only. Only for one that cannot be brought back, the lead lists that role's part and removes it, except what a `Keep:` line names (the work area holds only what the task made), and writes the file itself: first line `Cleaned: <date> <time> by the lead: not cleaned, <name> is gone`, then the lines of that role's `## Leftovers`, and it tells the user what is still on the drive. After a resume the engineer and QA are gone: the lead spawns one that owes its clean-up, for the clean-up only.

**After the task.** `/crew:cleanup <task>`, typed by the user, removes the task folder with `tmp/` in it. A work area outside the task folder is removed with it only when it carries this task's mark; the answer names it first. The order is: the work area first, its mark last, then the task folder. When a part of it cannot be removed (a module cache is read-only), the answer names that part and nothing else goes; the command is run again once the part can be removed. `/crew:status` shows how many entries each role's part holds. The plugin lists one level deep and measures nothing: twenty build folders inside one workspace are not seen, and that is what "directly in your part" is for.
