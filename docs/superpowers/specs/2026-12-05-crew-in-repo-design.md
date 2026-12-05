# Crew 0.22.0: task files in the repo

Date: 2026-12-05. Status: approved by the user on 2026-12-05.

## Intent

The user wants a task's files with the code, not in the home folder: `.crew` in the repo,
kept out of git by default. Today they are in `~/.crew/<repo>-<6 hex>/<task>/`, which is
hard to find, and which a session outside auto mode has to ask permission to read.

This reverses the user's choice of 0.6.0, which moved the files out of the repo
(`docs/workflow/`) so they could not be committed by accident. The ignore file is what
makes the repo safe this time.

## Decided by the user

- **Where:** `<repo root>/.crew/<task>/`. The repo root is the main checkout, also for a
  session in a subfolder or in a linked worktree, so every role finds one folder. Outside
  a git repo it is the folder the session started in.
- **Out of git:** the plugin writes `.crew/.gitignore` containing `*`. The folder ignores
  itself; no tracked file of the repo changes.
- **Old tasks:** a task that already exists in `~/.crew` is continued and cleaned up
  where it is. No file is moved.

## Design

- **Which folder a task has.** The old folder if it exists, else the repo's. So an old
  task never splits in two, and the rule is the same in every session.
- **Creating.** The role command creates `.crew/<task>/` and, if it is not there, the
  ignore file. An existing ignore file is never rewritten. No `repo.txt` any more.
- **When the repo cannot be written** (read-only checkout, the folder is gone): the task
  goes to `~/.crew` as before, and the note says where the files are. It must not fail
  silently.
- **A repo whose root is the home folder** keeps the old layout: its `.crew` would be the
  old tasks' folder.
- **Listing** (`/crew:continue`, `/crew:cleanup`): the tasks of both places.
- **Cleanup** removes the task folder, and `.crew` itself (with its ignore file) once no
  task is left in it.
- **Other tasks' sessions** (the three-terminal check that a notice is not addressed to
  another task's session) are found through the role records, not by scanning `~/.crew`.
- **`CREW_HOME`** no longer chooses where new tasks go. It names the old home: where old
  tasks are looked for and where files go when the repo cannot be written.

### Trust: a task folder this machine did not make

In `~/.crew` only this user's sessions could write `Start: approved by the user`. In a
repo, a task folder can arrive with a clone or a branch.

- A lead that takes up a task folder which already has a `plan.md`, and for which this
  machine has no role record, gets an `ASK FIRST` line: before anything else it asks the
  user once whether the plan and its approvals are theirs.
- If git tracks anything under `.crew`, the lead is told to tell the user: the ignore
  file does not keep tracked files out of commits.
- Not covered: an engineer or QA of three terminals joining such a folder directly.

### Git commands that take ignored files

`git clean -x` (and `-X`) and `git stash -a` remove ignored files, so they would remove
the task files. The rules forbid them in a repo with a crew task (`git stash -u` and
`git clean -fd` are fine). This is a rule, not a check.

## Constraints

- The folder note that is injected into every role sits near the 10,000-character cap:
  the git rule goes into `RULES.md`, not into that note.
- Whether a stored task folder is believed must not depend on the session's environment:
  teammates' hooks, the board and the status bar run with a different one.
- The test suite moves to the new layout as a whole; a small section keeps the old one.

## Checks before it ships

- Tests, including one with real git: `git status --porcelain` is empty with a task in
  place, `git add -A` stages nothing of it, `git stash -u` and `git clean -fd` leave it.
- Live, kept small (no full team run: everything downstream only takes a folder path):
  a task started from a subfolder and from a linked worktree lands in the main checkout's
  `.crew`; one teammate's idle time lands there and the board shows it; a repo path with
  a space; the user's old task is still listed.

## Not covered

- Moving old tasks into the repo.
- A build or script of the repo's own that deletes ignored files.
- Tools that scan the repo (linters, watchers, a Docker build context) seeing `.crew`.

## As built (0.22.0), where it differs

- **Who vouches for a folder.** Not "a role record on this machine", but the record of the session whose role command made the folder. A record written when a session only joined is there before the user has answered. So the question comes back in every new lead session on a folder that came with the repo: nothing records the answer.
- **Links.** A `.crew`, a task folder or a `.crew/.gitignore` that is a link is never used or written through: the task goes to the old home. A link at `idle` is removed, not followed.
- **A working folder that is gone** counts as "cannot be written".
- **Cleanup** removes `.crew` with its last task only when nothing is left in it but the ignore file the plugin wrote.
- **The `TASK FILES:` line** says "could not be used", for every reason a new task lands in the old home.

