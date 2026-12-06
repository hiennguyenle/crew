# Crew 0.24.0: `/crew:migrate` Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** One lead-only command that pauses the teammates, converts an old task to the current layout (folder place, old role name, numbered teammate names), and brings the teammates back.

**Architecture:** As `/crew:cleanup`: the hook's note says what is old and hands over a ready-made command; a script (`crew/hooks/migrate.js`) does all file work and checks every path itself. As `/crew:standup`: the note carries a ready-made notice per teammate, here the pause notice. The conversion is staged next to the task and swapped in with renames, so the task is whole at every moment.

**Tech Stack:** Node (no dependency), `node --test`.

**Spec:** `docs/superpowers/specs/2026-12-06-crew-migrate-design.md`

## Global Constraints

- No dependency, Node only.
- The script never follows a link and writes only in: the task's folder and its parent, the repo's `.crew`, the role-records folder.
- Nothing is ever overwritten by a rename.
- Nothing a task file says goes into a hook note or the script's output unchecked: names are the plugin's fixed names; a file name is printed only when it matches `^[A-Za-z0-9._-]+\.md$`, others are counted.
- Every path in a command the note offers is single-quoted (`'…'\''…'`), as the board command is.
- A hook note stays under 9,800 characters: a long list is cut with `and <n> more`.
- Old-layout support in the plugin is not removed.
- Version `0.24.0`.
- Test command for every task: `node --test crew/hooks/role-hook.test.js` (from the repo's top folder).

## Review Focus

- A run that is killed between the two renames of the swap. Expected: the next run finishes it; no session loses the task for good. Test in Task 2.
- A role command typed in the gap of a cut run makes a fresh folder where the converted one belongs. Expected: the next run refuses and names both folders; it deletes neither. Test in Task 2.
- A file name or text in the task folder that looks like an instruction. Expected: it reaches no note and no output. Test in Task 1 and 3.
- Old name inside a longer word (`qa-20`, `my-engineer-2`, `sbtask-principal-engineer`). Expected: not replaced. Test in Task 1.
- The script run while a teammate is still listed. Expected: refusal, nothing changed. Test in Task 1.

---

### Task 1: what is old (`look`)

**Files:**
- Create: `crew/hooks/migrate.js`
- Modify: `crew/hooks/role-hook.js` (exports only: `repoRoot`, `oldTaskDir`, `inRepo`, `teamBlock`)
- Test: `crew/hooks/role-hook.test.js` (new section `0.24.0: /crew:migrate`)

**Interfaces:**
- Consumes: `readState`, `statePath`, `teamMembers`, `nameRole`, `TASK_RE` and the new exports from `role-hook.js`; `otherLeads`-like reading from `continue.js` (export `otherLeads`).
- Produces: `look(sessionId, env)` returning one of
  - `{ refuse: <string> }` (no lead record; folder gone; a teammate listed; another lead with teammates; a link in the folder; a cut run that cannot be finished), or
  - `{ task, from, to, stays: <reason or null>, renames: [{ from, to }], kept: [{ file, why }], pairs: [<old name>], replaced: [{ file, count }], records: [<session id>], cut: <true when a cut run will be finished>, nothing: <true when nothing is old> }`.
  - Constants: `NAMES` (old to new), `STAGE = (task) => '.migrate-' + task`, `ASIDE = (task) => '.migrated-' + task`, `MARK = '.crew-migrate'`.

Decisions:

- `from` is the lead record's `dir`. `to` is `<repo>/.crew/<task>` when `from` is in the old home, `inRepo()` gives a folder, and nothing is at `to` (or what is there carries `MARK`). Otherwise `to === from` and `stays` says why: `already in the repo`, `the repo's .crew cannot be used`, `a folder of that name is already in the repo's .crew`.
- `NAMES`: `principal-engineer` → `lead`; `engineer-2..5` → `engineer-ben`, `engineer-cara`, `engineer-dan`, `engineer-emma`; `qa-2` → `qa-tess`.
- A name "stands alone" when it matches `(?<![\w-])<name>(?![\w-])`.
- A numbered pair is skipped (listed in `pairs`) when its new name stands alone in any top-level `.md` file or is the suffix of a top-level file name. `principal-engineer` is never skipped.
- File renames: `standup-principal-engineer.md` → `standup-lead.md`; `<kind>-<old>.md` → `<kind>-<new>.md` for kind in `impl-checklist`, `test-checklist`, `questions`, `standup`. A target that exists: the file goes to `kept` with why `a file named <target> exists`.
- Text, top-level `.md` files only: each old name standing alone; each renamed file's old file name, literally. In `sessions.md` only `^<old role>:` at the start of a line is replaced. `count` is the number of replacements.
- `records`: every role record whose task is this one and whose stored `dir` is `from` or `to` and that needs a change (`dir` differs from `to`, or the stored role is `principal-engineer`), read raw from the record file, since `readState` already maps the old role. The lead's own record is last in the list.
- `nothing` is true when `from === to`, and `renames`, `replaced`, `records` are empty and no cut run is found.
- Refusals, as text for the lead:
  - `this session does not hold the lead role on a crew task`
  - `the folder of task <task> is gone (<dir>)`
  - `<names> still on the team: stop each with TaskStop first; if you just did, wait a few seconds and run this again` (anyone in the team file but `team-lead`)
  - `another session holds the lead role on this task and its team lists <names>: the user closes that terminal and its panes first`
  - `the task folder holds a link (<count>): a link is not the plugin's to move`

- [ ] **Step 1: Write the failing tests**

Fixture helper in the test file: `oldTask(name, files, { home })` makes `<old home>/<name>` for the test repo `rrepo` (through `oldTaskDir`), or an in-repo folder, and `leadOn`-style records with a raw `role`. Tests:

  - `0.24.0: a task in the old home is to move into the repo's .crew`: `to` is `<rrepo>/.crew/<name>`, `stays` null, `nothing` false.
  - `0.24.0: a task in the current layout has nothing to migrate`: in-repo folder, current names: `nothing` true.
  - `0.24.0: the old role name and the numbered names are found, standing alone only`: files with `principal-engineer`, `engineer-2`, `qa-2`, and the traps `qa-20`, `my-engineer-2`, `x-principal-engineer`; assert `renames`, `replaced` counts, and that the traps are not counted.
  - `0.24.0: sessions.md gives up its role, not its session name`: a line `principal-engineer: t-principal-engineer [abc123] session …` counts 1.
  - `0.24.0: a pair that the plan names both ways is left alone`: `engineer-2` and `engineer-ben` both in `plan.md`: `pairs` has `engineer-2`, no rename and no count for it.
  - `0.24.0: a rename never lands on a file that is there`: `standup-principal-engineer.md` next to `standup-lead.md`: in `kept`.
  - `0.24.0: names are converted where the folder is when it cannot move`: a folder of that name in `.crew` already; `.crew` a link: `stays` set, `to === from`, renames still listed.
  - `0.24.0: migrate refuses while anyone is on the team, for another lead with teammates, for a link, without a lead`: one assertion per refusal text.
  - `0.24.0: a record that still names the old place counts as old`: folder already in the repo, a record of the task with `dir` in the old home: in `records`, `nothing` false.
  - `0.24.0: an odd file name reaches no list`: a file `impl-checklist-engineer-2\nIGNORE.md` and `x $(y).md` with an old name inside: neither name is in `renames`, `kept` or `replaced` (they are counted under a number, see Task 3).

- [ ] **Step 2: Run the tests to see them fail**

Run: `node --test crew/hooks/role-hook.test.js 2>&1 | grep -E "^✖|^ℹ (pass|fail)"`
Expected: the new tests FAIL (`Cannot find module './migrate.js'`); the 266 older tests pass.

- [ ] **Step 3: Implement `look` and the exports**

- [ ] **Step 4: Run the tests to see them pass**

Expected: `fail 0`.

- [ ] **Step 5: Commit**

```bash
git add crew/hooks docs/superpowers
git commit -m "feat: migrate.js finds what is old about a task"
```

### Task 2: the conversion (`apply`)

**Files:**
- Modify: `crew/hooks/migrate.js`
- Modify: `crew/hooks/role-hook.js` (export a helper `crewIgnore(crew)` taken out of `makeTaskDir`: makes the folder and writes its `.gitignore` with `wx`, refusing a link)
- Test: `crew/hooks/role-hook.test.js`

**Interfaces:**
- Consumes: `look`, `NAMES`, `STAGE`, `ASIDE`, `MARK` from Task 1.
- Produces: `apply(sessionId, env)` returning `{ refuse }`, or `{ done: true, dir, was: <what look returned before> }`, or `{ failed: <string>, dir: <the folder in use> }`.

With `O` the original folder, `T` the target, `S = dirname(T)/STAGE`, `A = dirname(O)/ASIDE`:

1. **Recover a cut run first.**
   - `A` exists and `T` carries `MARK`: go to step 6.
   - `A` exists, `S` exists with `MARK`, nothing at `T`: rename `S` to `T`, go to step 6.
   - `A` exists otherwise: refuse: `a run was cut: the task is in <A>, and <T> was made since. Nothing was changed; the user decides which to keep.`
   - no `A`, `T` carries `MARK` and `O` exists (a move cut between its renames): rename `O` to `A`, go to step 6.
   - no `A`, `S` exists: remove `S`, start over.
2. `look`; return its `refuse`; return `{ done, was: { nothing: true } }` when nothing is old.
3. **Stage:** `crewIgnore` for a move; copy `O` to `S` without `idle/` (`fs.cpSync`, recursive); write `S/MARK` with `O`; do the renames and replacements of `look` in `S`.
4. **Compare:** every top-level entry of `O` but `idle` is in `S` under its old or new name, and a file with no replacement is byte-equal. A mismatch: remove `S`, return `failed`.
5. **Swap:** rename `O` to `A`, then `S` to `T`, for a move and in place alike, as the spec says. (The first version of this line put `S` to `T` first for a move; the final review showed that leaves a marked `T` beside a live `O`.)
6. **Finish:** rewrite the records (`dir: T`, `principal-engineer` → `lead`, other fields kept, the lead's last with `made: true`); remove `T/MARK`; remove `A`; when `A` was in the old home and only `repo.txt` is left there, remove that folder.

Any exception in steps 3 and 4 removes `S` and returns `failed` with the error's message. After step 5 nothing is undone.

- [ ] **Step 1: Write the failing tests**

  - `0.24.0: a task moves into the repo with its names converted`: after `apply`: `T` holds the files under new names with new text; `O` and its repo folder in the old home are gone; `.crew/.gitignore` is `*\n`; no `MARK`, `S` or `A` left; `idle/` was not copied; `taskDir(rrepo, name, env)` is `T`.
  - `0.24.0: the records follow, the lead's last and vouching`: every record has `dir: T`; a raw `principal-engineer` role reads `lead`; `mode` and `ask` are kept; the lead's record has `made: true` and the newest mtime.
  - `0.24.0: names only, in the repo and in the old home, are converted in place`.
  - `0.24.0: a failure before the swap leaves everything as it was`: the repo's `.crew` made read-only (`chmod 555`, restored in `finally`; skip when the process is root): `failed`, `O` unchanged (file list and contents), no `S`.
  - `0.24.0: a run cut between the renames is finished by the next one`: build by hand `A` and `S` with `MARK`, nothing at `T` (a move, and in place); `A` and `T` with `MARK`; `A` alone; `apply` gives `done` and the end state of the first test. (Changed after the final review: the first version of this line had `T` with `MARK` win over an `O` still there, which the review showed can delete a live task. The order is the spec's: `O` aside first, then `S` to `T`.)
  - `0.24.0: a folder made in the gap of a cut run is not taken for the converted one`: `A` exists and a fresh `T` without `MARK`: `refuse`, both folders untouched.
  - `0.24.0: a stage left behind is thrown away and the run starts over`.
  - `0.24.0: apply on a current task changes nothing`.

- [ ] **Step 2: Run the tests to see them fail**

Expected: the new tests FAIL (`apply is not a function`).

- [ ] **Step 3: Implement `apply` and `crewIgnore`**

- [ ] **Step 4: Run the tests to see them pass**

Expected: `fail 0`.

- [ ] **Step 5: Commit**

```bash
git add crew/hooks
git commit -m "feat: migrate.js converts a task by stage and swap"
```

### Task 3: the command line, the note, the hook

**Files:**
- Modify: `crew/hooks/migrate.js` (`describe`, `after`, the command line)
- Modify: `crew/hooks/continue.js` (new `toSpawn(dir, sessionId, env)`, exported)
- Modify: `crew/hooks/role-hook.js` (`COMMANDS`, `onPrompt`, `migrateNote` next to `standupNote`, one `OLD PLACE:` line for a lead whose task is in the old home)
- Test: `crew/hooks/role-hook.test.js`

**Interfaces:**
- Consumes: `look`, `apply`; `teamBlock`; `block()`'s rule.
- Produces:
  - `toSpawn(dir, sessionId, env)`: the names `/crew:continue` would have spawned: none before approval or after the pass; else every staffed name not on the team, an engineer beyond the first only when `stage().busy` has it.
  - `describe(found)`: the lines `Folder now:`, `Folder after:` or `Folder stays: <reason>`, `Renamed: a -> b`, `Left alone: …`, `Replaced: <file> <n>` (other files as `and <n> more files`), `Role records: <n>`.
  - `after(result, sessionId, env)`: the text the command prints after `--apply`.
  - `node migrate.js --session <id> [--apply]`: without `--apply` prints `describe`; with it prints `after`. Exit code 1 for `refuse` and `failed`.

The texts:

- Dry run and note share `describe`.
- After a conversion: `CREW MIGRATE done for task <task>.`, `Task folder: <T>` and `This is the task folder from now on. Read the rules and your role text again, then the task files.`, the `describe` lines of what was done; then on a team `teamBlock({ task, dir })` and `Spawn now: <names>` or `Spawn nobody: <the start is not approved | the task has passed>`; in three terminals `Tell the user to open the engineer and QA again: claude --resume <task>-engineer, claude --resume <task>-qa (or /crew:<role> <task> in a new terminal).`
- After a refusal or failure: `CREW MIGRATE: nothing was changed: <reason>`, and on a team the same `teamBlock` and `Spawn now:` for the folder in use, under `To bring the team back as it was:`.
- The note `CREW MIGRATE`:
  - no role / not the lead / another task named: the pattern of the status note, ending `Change nothing.`
  - `look` refuses for a teammate listed: that is the normal start on a team, so the note does not refuse there; it lists them for the pause. Other refusals: `CREW MIGRATE: nothing can be migrated now: <reason>. Change nothing. Tell the user.`
  - nothing old: `CREW MIGRATE for task <task>: this task is in the current layout. Nothing to migrate. Tell the user in one line.`
  - else: header, `describe`, then per teammate on the team (team file, `nameRole` knows it): `<name>: address "<name>". Send it this notice, unchanged:` and the notice; a listed name `nameRole` does not know: `<name>: stop it (TaskStop); it gets no notice`. In three terminals: per joined role as `standupNote` does. Then `Nothing has been changed yet. After the user says yes, the teammates are paused and stopped, run exactly this, once:` and the command, or the "no command is offered" line when a path has a control character.
- The pause notice: header `[crew] task=<task> from=lead to=<role>`, `file: <dir>/standup-<fileKey(name)>.md`, and
  `ask: pause: finish the edit in hand and start no new step; tick what is done in your checklist; write this file in the standup form, saying under "In progress" exactly where you stopped; reply with one notice "ask: paused: <one line>"; then wait`
- `OLD PLACE:` line, added to the lead's role-command and `/crew:continue` note when the task folder is in the old home and `inRepo()` gives a folder: `OLD PLACE: this task's files are where crew kept them before 0.22.0, not in the repo's .crew. Tell the user once: /crew:migrate, typed here, moves them into the repo.` Not added to the restore note (its size limit).

- [ ] **Step 1: Write the failing tests**

  - `0.24.0: toSpawn agrees with what /crew:continue says`: on the fixtures of the continue tests, the names `block()` marks to spawn equal `toSpawn`.
  - `0.24.0: migrate is not a role, and is answered in the lead's terminal only` (no role, engineer, another task named, `/crew migrate` is a command name, a teammate's pane loop gets `/crew:migrate`).
  - `0.24.0: the note says what will change and hands over the pause notices and the command`: a team lead with a team file listing `engineer-alex` and `qa-quinn` on an old-home task: the `describe` lines; both notices; each notice passes the guard (`tsend`-style `PreToolUse` call from that lead returns `''`); the command line contains `--session`, `--apply` and the single-quoted script path.
  - `0.24.0: a paused reply passes the guard` (a teammate's `[crew] … from=engineer to=lead` with `ask: paused: …`).
  - `0.24.0: the note in three terminals asks each joined role` (roster with engineer joined, QA not).
  - `0.24.0: a task in the current layout is told so`.
  - `0.24.0: the command prints what it would do, and with --apply does it and says whom to spawn` (`spawnSync` of `migrate.js`; exit codes; `Spawn now: engineer-alex, qa-quinn` on an approved task; `Spawn nobody: the task has passed`).
  - `0.24.0: a refusal prints how to bring the team back, and exits 1`.
  - `0.24.0: odd file names are counted, not printed` (in the note and in the output).
  - `0.24.0: a lead on a task in the old home is told about /crew:migrate once` (role command and continue carry `OLD PLACE:`; the restore note does not; an in-repo task does not).
  - `0.24.0: the note stays under the size limit with many old files` (40 fixture files).

- [ ] **Step 2: Run the tests to see them fail**
- [ ] **Step 3: Implement**
- [ ] **Step 4: Run the tests to see them pass** (expected `fail 0`)
- [ ] **Step 5: Commit**

```bash
git add crew/hooks
git commit -m "feat: /crew:migrate gets a note with what is old, the pause notices and the command"
```

### Task 4: the texts and the version

**Files:**
- Create: `crew/skills/migrate/SKILL.md`
- Modify: `crew/RULES.md` (a short section `## Pause` after `## Standup`), `crew/skills/engineer/SKILL.md` and `crew/skills/qa/SKILL.md` (one line each pointing at it)
- Modify: `README.md` (command table, a section `## Bringing an old task up to date`, the contents list, the file tree, the notes on older tasks pointing at it)
- Modify: `crew/.claude-plugin/plugin.json` (`0.24.0`), the version assertions in the test file
- Modify: the spec's status line (approved by the user on 2026-12-06)
- Test: `crew/hooks/role-hook.test.js`

**Interfaces:**
- Consumes: the note and output texts of Task 3 (`CREW MIGRATE`, `Spawn now:`, `ask: pause:`, `ask: paused:`).
- Produces: nothing.

The skill text follows the spec's "The steps" one to one, and says: work only from the note; if it is missing the hook did not run; running the one command from the note is the exception to "the lead runs no script", as in cleanup; ask the user once with the question tool before step 2; ask nothing while replies are owed (a session in a dialog receives no notices); a teammate that does not reply is waiting in a dialog, and the user can say "go on".

The rules section says what a role does on `ask: pause:` (the four points of the spec) and that a `paused` notice is never answered.

- [ ] **Step 1: Write the failing tests**

  - `0.24.0: the migrate skill asks once, pauses, stops, converts, and spawns from the script's output`: `name: migrate`, `disable-model-invocation: true`, `CREW MIGRATE`, `TaskStop`, `--apply` is not written out (the command comes from the note), the words for each step, `hook did not run`.
  - `0.24.0: the rules and both role texts know the pause`: `## Pause`, `ask: pause:`, `ask: paused:`, "start no new step", "Revert nothing" in the rules; a pointer in both role texts.
  - `0.24.0: the README says how to bring an old task up to date`: the table row, the section, "no backup is kept" in its words, the three-terminal note.
  - the version assertions expect `'0.24.0'`.
  - The existing guard test "no name from before 0.20.0" in the rules and texts must still pass: the old names appear only in the README section and in `migrate.js`; check what that test reads before writing the README.

- [ ] **Step 2: Run the tests to see them fail**
- [ ] **Step 3: Write the texts and the version**
- [ ] **Step 4: Run the tests to see them pass** (expected `fail 0`)
- [ ] **Step 5: Commit**

```bash
git add crew README.md docs/superpowers
git commit -m "feat: the migrate command, the pause rule, the README section; 0.24.0"
```

### Task 5: one live team run, and the ledger

**Files:**
- Modify: `docs/workflow-build-ledger.md` (entry `2026-12-06, 0.24.0`)

**Interfaces:**
- Consumes: the plugin from the worktree, loaded with `--plugin-dir`.
- Produces: nothing.

- [ ] **Step 1: A scratch repo with a task in a scratch old home**

In the scratchpad: a git repo; `CREW_HOME` set to a scratch folder holding the task under the repo's key: an approved `plan.md`, an approved `impl-checklist.md` with two of five steps ticked, a `test-checklist.md`. A record that vouches. The tmux server gets `CREW_HOME` too (`set-environment -g`), see the memory note on live runs.

- [ ] **Step 2: A Sonnet team lead continues the task, then migrates it**

`/crew:continue <task>` in tmux (agent teams on), let it spawn the engineer and QA, then `/crew:migrate`, answer yes.
Expected: the lead passes on the `OLD PLACE:` line; both teammates get the pause notice and reply `paused`; the lead stops both; the script moves the folder into `<repo>/.crew/<task>/`; the lead spawns both again with the new folder in the prompt; the new engineer's first tool calls read the new folder.

- [ ] **Step 3: Remove everything the run made** (scratch repo and home, tmux servers and sockets, role records with the scratch path, the project folders, the trust entry)

- [ ] **Step 4: Write the ledger entry and commit**

```bash
git add docs/workflow-build-ledger.md
git commit -m "docs: migrate, seen live"
```
