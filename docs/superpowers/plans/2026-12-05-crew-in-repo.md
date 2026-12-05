# Crew 0.22.0: Task Files in the Repo Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A task's files live in `<repo root>/.crew/<task>/`, ignored by git through `.crew/.gitignore`; tasks that already exist in `~/.crew` stay there.

**Architecture:** `taskDir()` in `role-hook.js` is the one place that decides a task's folder; everything else takes the folder it returns. It gains the rule "the old folder if it exists, else the repo's". Creation, listing, cleanup and the roster scan are adapted around it.

**Tech Stack:** Node (no dependencies), `node --test`, git.

**Spec:** `docs/superpowers/specs/2026-12-05-crew-in-repo-design.md`

## Global Constraints

- `taskDir(cwd, task, env)` returns the old folder `<crewHome>/<repo name>-<6 hex>/<task>` when that folder exists, or when the repo root is the user's home folder; else `<repo root>/.crew/<task>`. `crewHome(env)` stays `env.CREW_HOME || ~/.crew` and now means the old home only.
- `.crew/.gitignore` is written with the content `*\n` only when it does not exist.
- `readState` believes a stored folder when its last part is the task and it is either directly inside a folder named `.crew` or inside `crewHome(env)`; otherwise it works the folder out again.
- The injected notes keep their size limits (the existing size tests are not changed).
- Test command: `node --test crew/hooks/role-hook.test.js`. Version `0.22.0`. No attribution lines in commits.

## Review Focus

1. A task folder that arrived with the repo (it has a `plan.md`, this machine has no role record for it) must give the lead an `ASK FIRST` line, for `/crew`, `/crew:lead` and `/crew:continue`.
2. Nothing may delete or write outside `<repo>/.crew` or the old home: `/crew:cleanup --delete` with a task name, a symlinked `.crew`, a repo root that is the home folder.
3. A read-only or missing repo folder: the role command still works (old home) and says where the files are.
4. An old task in `~/.crew` is found by every command, from any session, and never gets a second folder in the repo.
5. A repo path with a space, and a session in a subfolder or a linked worktree.

---

### Task 1: where a task's folder is

**Files:** Modify `crew/hooks/role-hook.js` (`taskDir`, `readState`, the creation in `onPrompt`). Test: `crew/hooks/role-hook.test.js`.

- [ ] **Step 1: failing tests** (a new section, with temp git repos of their own):
  - a new task in a git repo gets `<repo>/.crew/<task>/`, `.crew/.gitignore` is `*\n`, there is no `repo.txt`; from a subfolder and from a linked worktree it is the main checkout's `.crew`; a repo path with a space works;
  - with real git: `git status --porcelain` is empty, `git add -A` stages nothing, `git stash -u` and `git clean -fd` leave the folder and its files;
  - an existing `.crew/.gitignore` with other content is left as it is;
  - a task whose old folder exists keeps it, and gets no folder in the repo;
  - a cwd that cannot be written (`/repo`, which does not exist) puts the task in the old home, and the note says so on a line starting `TASK FILES:`;
  - a repo root equal to the home folder keeps the old layout;
  - `readState` believes `<x>/.crew/<task>` whatever `CREW_HOME` is, and works out again a stored folder of another shape outside the old home.
- [ ] **Step 2: run, see them fail.**
- [ ] **Step 3: implement.** Then repair the existing tests that assumed the old layout (paths, `repo.txt`, "outside the repo"); record how many as a ruling.
- [ ] **Step 4: run the suite.** Expected: all pass.
- [ ] **Step 5: commit** `feat: a task's files live in the repo's .crew, which ignores itself`

### Task 2: listing, cleanup and other tasks' sessions

**Files:** Modify `crew/hooks/continue.js` (`tasksOf`), `crew/hooks/cleanup.js` (`inspect`, `tasksOf`, `remove`), `crew/hooks/role-hook.js` (`otherRosters`). Test: `crew/hooks/role-hook.test.js`.

- [ ] **Step 1: failing tests:** `/crew:continue` and `/crew:cleanup` with no name list a repo's tasks from both places, each once; `--delete` removes an in-repo task, its records, and `.crew` with its ignore file when it was the last task, and leaves `.crew` when another task remains; `--delete` of an old task works as before; a `.crew` that is a symlink is not followed for a delete; a notice addressed to a session of another task whose folder is in another repo is still refused (three terminals).
- [ ] **Step 2: run, see them fail.**
- [ ] **Step 3: implement.**
- [ ] **Step 4: run the suite.**
- [ ] **Step 5: commit** `feat: continue and cleanup find tasks in the repo and in the old home`

### Task 3: a task folder this machine did not make

**Files:** Modify `crew/hooks/role-hook.js` (`onPrompt`). Test: `crew/hooks/role-hook.test.js`.

- [ ] **Step 1: failing tests:** a lead (`/crew x`, `/crew:lead x`, `/crew:continue x`) on a folder that already has a `plan.md` and no role record on this machine gets a line starting `ASK FIRST: this task folder was not made by a crew session on this machine`; a folder the machine has a record for, a new folder, and an engineer's role command get none; with a file under `.crew` tracked by git the lead's note has a line starting `GIT: git tracks files under`.
- [ ] **Step 2: run, see them fail.**
- [ ] **Step 3: implement.**
- [ ] **Step 4: run the suite.**
- [ ] **Step 5: commit** `feat: the lead asks before trusting a task folder that came with the repo`

### Task 4: texts and version

**Files:** Modify `crew/hooks/role-hook.js` (`folderNote`), `crew/RULES.md` (Task folder; the diff paragraph; the git rule), `README.md` (where the files are, cleanup, the permission row, `CREW_HOME`, a line on updating), `crew/skills/cleanup/SKILL.md`, `crew/.claude-plugin/plugin.json`, `docs/workflow-build-ledger.md`, `docs/superpowers/specs/2026-12-01-workflow-roles-design.md`. Test: `crew/hooks/role-hook.test.js`.

- [ ] **Step 1: failing tests:** no text says the folder is outside the repo; `RULES.md` names `.crew/<task>/`, says git ignores it, and forbids `git clean -x` and `git stash -a`; the README shows `<repo>/.crew/<task>/` and says old tasks stay in `~/.crew`; version `0.22.0`.
- [ ] **Step 2: run, see them fail.**
- [ ] **Step 3: write the texts.**
- [ ] **Step 4: run the suite.**
- [ ] **Step 5: commit** `docs: the task folder is in the repo; 0.22.0`

### Task 5: seen live, kept small

- [ ] One scratch lead without `CREW_HOME`, started in a subfolder of a toy repo whose path has a space: the folder is `<repo>/.crew/<task>`, `git status` is clean. One teammate spawned: its idle file lands there and the board shows a state. A second task started from a linked worktree lands in the main checkout's `.crew`. Read-only: the listing for a real repo still shows the user's old task.
- [ ] Record it in `docs/workflow-build-ledger.md`, remove the scratch records, commit `docs: task files in the repo seen live`.
