# Crew 0.21.0: Progress Board and Status-Bar Line Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A live board in a pane and one line in the lead's status bar show who is working or idle and how far the task is, with no model turn spent.

**Architecture:** `stage()` in `continue.js` stays the one reader of the task files and gains structured fields. A new `crew/hooks/status.js` joins that with Claude Code's team file (`isActive`, `tmuxPaneId`), the live tmux panes and an idle time the hook writes on `TeammateIdle`, and renders a board or a line. After a spawn `panes.js` opens the board next to the teammates and writes down which tmux server they live in (`<task folder>/idle/.tmux-<lead session id>`), so the board and the line can ask that server from any terminal.

**Tech Stack:** Node (no dependencies), `node --test`, tmux, Claude Code hooks.

**Spec:** `docs/superpowers/specs/2026-12-05-crew-progress-design.md`

## Global Constraints

- No dependency. Nothing here changes a task file; the only writes are inside `<task folder>/idle/`, and only when the task folder exists.
- `status.js` never throws to the terminal: a missing or half-written file reads as "not there yet". `--line` prints nothing and exits 0 on any error.
- The `TeammateIdle` hook prints nothing and exits 0 in every case.
- The words for a checklist's and a change's state are the ones `stage()` prints today. `stage().text` does not change for any existing fixture.
- States: `working`, `idle`, `not spawned`, `gone`, `?`. Stages: `planning`, `steps`, `building`, `testing`, `passed`, `failed`, `blocked`, `change open`.
- The plugin does not edit the user's status-bar settings.
- Test command: `node --test crew/hooks/role-hook.test.js`. The 184 existing tests keep passing unchanged.
- Version `0.21.0`. No attribution lines in commit messages.

## Review Focus

1. A teammate whose pane was killed mid-turn (`isActive: true`, its `tmuxPaneId` not among the live panes) must read `gone`, never `working`. Test in Task 2.
2. A half-written or unexpected team file (not JSON, no `members`, a member without `isActive`) must not break the board or the line: state `?` or no state column. Test in Task 2.
3. `--line` in a session that holds no crew role, an engineer's three-terminal session, or with garbage on stdin prints nothing and exits 0: it runs in every Claude Code session of the user once configured. Test in Task 4.
4. `TeammateIdle` from a team that is no crew team, or with a `teammate_name` that is no crew name or carries path characters (`../x`), writes nothing. Test in Task 3.
5. After `/crew:continue` two lead records point at one task folder: the board reads the newest lead's team file, not the old one's flags. Test in Task 2.

---

### Task 1: `stage()` returns what it read

**Files:**
- Modify: `crew/hooks/continue.js` (`stage`, exports)
- Test: `crew/hooks/role-hook.test.js`

**Interfaces:**
- Produces: `stage(dir)` keeps `approved`, `passed`, `busy`, `text` and adds:
  - `result: 'pass' | 'fail' | 'blocked' | null`
  - `parts: [{ n: number, title: string, engineer: string, qa: string }]` (`qa` is the name its `QA:` line gives, else `qa-quinn`)
  - `engineers: [{ name, owns: boolean, list: null | { verdict: 'approved' | 'rejected' | 'not reviewed', done: boolean, ticked: number, boxes: number } }]` for every staffed engineer
  - `changes: [{ n: number, engineer: string, state: string }]`, open changes only; `state` is the text after `change <n> open: ` in `text`
- `ticked` and `boxes` count lines that start with `- [x]` (or `- [X]`) and `- [ ]` before the first line starting `## ` in the checklist.
- Also exported from `continue.js`: `read(dir, name)`.

- [ ] **Step 1: Write the failing test** `stage also returns what it read, as data`

  Fixture: plan approved with `## Part 1: slugify` (`Engineer: engineer-alex`, `QA: qa-quinn`), `## Part 2: clamp` (`Engineer: engineer-ben`, `QA: qa-tess`), `## Change 1` (`Engineer: engineer-ben`); `impl-checklist.md` = `- [x] a\n- [ ] b\n- [x] c\n## Review 1 by lead\nVerdict: approved\n## Change 9\n- [ ] not counted\n`; no checklist for `engineer-ben`.

  ```js
  assert.deepEqual(s.parts, [{ n: 1, title: 'slugify', engineer: 'engineer-alex', qa: 'qa-quinn' }, { n: 2, title: 'clamp', engineer: 'engineer-ben', qa: 'qa-tess' }]);
  assert.deepEqual(s.engineers, [
    { name: 'engineer-alex', owns: true, list: { verdict: 'approved', done: false, ticked: 2, boxes: 3 } },
    { name: 'engineer-ben', owns: true, list: null },
  ]);
  assert.deepEqual(s.changes, [{ n: 1, engineer: 'engineer-ben', state: 'no steps yet' }]);
  assert.equal(s.result, null);
  ```
  And on the existing fixture of `a plan with no parts reads exactly as before`: `s.parts` is `[]`, `s.engineers` is `[{ name: 'engineer-alex', owns: true, list: { verdict: 'not reviewed', done: false, ticked: 0, boxes: 0 } }]`.

- [ ] **Step 2: Run it and see it fail**

Run: `node --test crew/hooks/role-hook.test.js 2>&1 | grep -E "^ℹ (pass|fail)"`
Expected: pass 184, fail 1.

- [ ] **Step 3: Add the fields to `stage()`'s return**, built from the values it already computes; `text` is still joined from the same values.

- [ ] **Step 4: Run the tests.** Expected: pass 185, fail 0.

- [ ] **Step 5: Commit**

```bash
git add crew/hooks/continue.js crew/hooks/role-hook.test.js
git commit -m "feat: stage returns the parts, checklists and changes it read"
```

### Task 2: the reader and its two renderings

**Files:**
- Create: `crew/hooks/status.js`
- Test: `crew/hooks/role-hook.test.js`

**Interfaces:**
- Consumes: `stage`, `read` from `continue.js`; `staffed`, `nameRole`, `fileKey`, `readState`, `statePath` from `role-hook.js`.
- Produces, exported from `status.js`:
  - `leadOf(dir: string, env): string | null`: the session id of the newest (by record file mtime) role record with `mode: 'team'` whose `dir` is `dir`.
  - `team(sessionId: string | null, env): null | [{ name, isActive: boolean | undefined, pane: string | undefined }]`: the members of `teams/session-<first 8>/config.json` without `team-lead`; `null` when there is no readable file or no `members` array.
  - `status(dir: string, { members = null, panes = null, now = Date.now() }): { task, stage, rows, changes }` where `panes` is a `Set` of live tmux pane ids or `null` (could not ask), and each row is `{ name, role, state, since, work, progress, waits }`:
    - `state`: `null` when `members` is `null`; `'not spawned'` when the name is not among them; `'gone'` when `panes` is a Set, the member has a `pane` starting with `%` and the Set lacks it; `'?'` when `isActive` is not a boolean; else `'working'` or `'idle'`.
    - `since`: mtime in ms of `<dir>/idle/<name>` when `state` is `'idle'` and the file exists, else `null`.
    - `work`: `'part 1 slugify'`, `'parts 1, 2'` for more than one, `''` for none. A plan with no parts: `''`.
    - `progress`, engineer: `'no steps yet'` (no list), `'steps written'` (not reviewed), `'steps rejected'`, `'building 2/3'` (approved, not done; plain `'building'` when `boxes` is 0), `'done'`. An engineer that owns no part: `''`. An engineer with an open change (the first one that is its own) shows that instead: `'change 1: no steps yet'`, with the change's `state`.
    - `progress`, QA, from `test-checklist.md` (`qa-quinn`) or `test-checklist-<name>.md`: `'no cases yet'`, `'cases written'`, `'cases rejected'`, `'cases approved'`; `qa-tess` with a line `## Tests written`: `'tests written'`; `qa-quinn` once `result` is set: `'ran: pass'`, `'ran: fail'`, `'ran: blocked'`.
    - `waits`: `"the lead's review"` (engineer, `state === 'idle'`, and either its list verdict is `not reviewed` or its open change's state is `steps not reviewed`); `'an answer'` (its `questions-<fileKey(name)>.md` has more lines matching `^## Question \d+` than lines matching `^Answer \d+:`); `'engineer-alex'` or `'engineer-alex, engineer-ben'` (`qa-quinn` with `cases approved` or a verdict, listing the owners not done and the engineers of open changes whose state is not `done, QA not passed`). `''` otherwise. `'an answer'` wins when several apply.
    - `stage`: `planning` (not approved); `passed` (`stage().passed`); `change open` (result `pass`, a change open); `failed`; `blocked`; `steps` (an owner has no list or a verdict other than `approved`); `building` (an owner not done); else `testing`.
  - `board(st, now): string` and `line(st): string`, in these exact forms for the fixture of Step 1:

    ```
    crew duo21 · building                                  14:02:31

    engineer-alex   ● working      part 1 slugify   building 2/3
    engineer-ben    ○ idle 4m      part 2 clamp     change 1: no steps yet
    qa-quinn        ○ idle 1m      parts 1, 2       cases approved · waits for engineer-alex, engineer-ben

    change 1        engineer-ben   no steps yet
    ```

    ```
    duo21 building · alex ● 2/3 · ben ○ change 1 13:58 · quinn ○ waits alex, ben
    ```

    Board: columns padded with spaces to the widest cell; the clock is `now` as local `HH:MM:SS`, right after the stage with two spaces when the terminal width is unknown; `idle` with no `since` shows `○ idle`; state `null` drops the state column; `not spawned`, `gone` and `?` are shown as those words without a dot; an idle time of an hour or more reads `1h 05m`. Line: the human name only (`engineer-alex` → `alex`); `●` working, `○` idle, `✗ gone`, `– not spawned`, `?`; after the dot the progress shortened (`building 2/3` → `2/3`, `done`, `steps written` → `steps`, `cases approved` → `cases ok`, `change 1: …` → `change 1`, others as they are) or `waits <short names>` / `waits lead` / `waits answer` when `waits` is set; an idle teammate with `since` adds local `HH:MM`; with `members` null the line is `duo21 building`.

- [ ] **Step 1: Write the failing tests**, section `// --- progress: status.js ---`, on a fixture task folder `duo21` (plan with the two parts of Task 1 but both parts' QA `qa-quinn`; `impl-checklist.md` approved with 2 of 3 ticked; `impl-checklist-engineer-ben.md` approved and done; `test-checklist.md` approved; `## Change 1` for `engineer-ben`; `idle/engineer-ben` and `idle/qa-quinn` with mtimes 4 and 1 minutes before `now`), with `members = [{ name: 'engineer-alex', isActive: true, pane: '%1' }, { name: 'engineer-ben', isActive: false, pane: '%2' }, { name: 'qa-quinn', isActive: false, pane: '%3' }]`, `panes = new Set(['%1', '%2', '%3'])`, `now` = a fixed local time 14:02:31:

  - `board(status(...), now)` and `line(status(...))` equal the two blocks above (the board compared line by line after trimming line ends).
  - Stage, one assertion per word, each on a small fixture: `planning`, `steps`, `building`, `testing`, `passed`, `failed`, `blocked`, `change open`.
  - States: member missing → `not spawned`; `panes` without `%1` → `gone` for `engineer-alex` (Review Focus 1); `panes: null` → `working`; member without `isActive` → `?`; `members: null` → every `state` is `null` and the board has no `●` or `○`.
  - `team()`: a config file that is not JSON, and one without `members`, give `null`; `team(null, env)` gives `null` (Review Focus 2).
  - `leadOf()`: two team records for one folder, the older one's file touched to an earlier mtime → the newer id; no record → `null` (Review Focus 5).
  - Progress words: no checklist; steps written; steps rejected; `building` with no boxes; QA `no cases yet`, `cases written`, `ran: fail`; a `qa-tess` checklist with `## Tests written` → `tests written`.
  - Waits: idle `engineer-alex` with unreviewed steps → `the lead's review`, and `''` when it is `working`; `questions-engineer.md` with `## Question 1` and no `Answer 1:` → `an answer`, and `''` once `Answer 1: x` is there; `qa-quinn` → `engineer-alex`.

- [ ] **Step 2: Run them and see them fail** (module not found).

- [ ] **Step 3: Implement `status.js`** with the exports above. No CLI yet.

- [ ] **Step 4: Run the tests.** Expected: all pass.

- [ ] **Step 5: Commit**

```bash
git add crew/hooks/status.js crew/hooks/role-hook.test.js
git commit -m "feat: one reader for a task's progress, as a board and as a line"
```

### Task 3: idle since

**Files:**
- Modify: `crew/hooks/role-hook.js` (`handle`, new `onIdle`), `crew/hooks/hooks.json`
- Test: `crew/hooks/role-hook.test.js`

**Interfaces:**
- Produces: on `hook_event_name: 'TeammateIdle'` with `teammate_name` and `team_name`, the file `<task folder>/idle/<teammate_name>` exists with the current mtime. `handle` returns `''`.
- The task folder: `team_name` must match `^session-([0-9a-f]{8})$`; among the role records whose file name starts with those 8 characters, the one `readState` reads as `mode: 'team'` gives `dir`.

- [ ] **Step 1: Write the failing tests**

  - With the team lead `TP` of task `tango` (existing fixture): `handle({ hook_event_name: 'TeammateIdle', session_id: 'x1', teammate_name: 'engineer-ben', team_name: 'session-' + TP.slice(0, 8) }, tenv)` returns `''` and `<tdir>/idle/engineer-ben` exists; a second call makes its mtime newer or equal.
  - Nothing is written, and `''` comes back, for: `teammate_name: 'helper'`; `teammate_name: '../x'`; `team_name: 'session-00000000'`; `team_name: 'my-team'`; no `team_name` (Review Focus 4).
  - `hooks.json` has a `TeammateIdle` entry whose command is the role hook.
  - `/crew:cleanup` output for a task with `idle/engineer-ben` lists that file, and `--delete` removes the folder.

- [ ] **Step 2: Run them and see them fail.**

- [ ] **Step 3: Implement `onIdle(input, env)`**, call it from `handle`, and register the event in `hooks.json` (no matcher, `timeout: 5`).

- [ ] **Step 4: Run the tests.** Expected: all pass.

- [ ] **Step 5: Commit**

```bash
git add crew/hooks/role-hook.js crew/hooks/hooks.json crew/hooks/role-hook.test.js
git commit -m "feat: the plugin writes down when a teammate went idle"
```

### Task 4: the two commands

**Files:**
- Modify: `crew/hooks/status.js` (CLI at the bottom)
- Test: `crew/hooks/role-hook.test.js`

**Interfaces:**
- Consumes: the file `<dir>/idle/.tmux-<lead session id>` that Task 5 writes: a JSON array of tmux arguments naming the teammates' server (`["-L","claude-swarm-123"]`, `["-S","/tmp/tmux-501/default"]`, or `[]`).
- Produces:
  - `livePanes(dir, sessionId, exec): Set<string> | null` in `status.js`: `null` when the file is missing, unreadable or `[]`; else the pane ids from `tmux <args> list-panes -a -F '#{pane_id}'`; an empty Set when that call fails (the server is gone, so is every pane).
  - `node status.js --line`: reads JSON on stdin; `readState(input.session_id, process.env)` must have `role === 'lead'`; prints `line(status(dir, { members: team(session_id), panes: livePanes(dir, session_id) }))` and a newline. Anything else: prints nothing, exit 0.
  - `node status.js --watch <task folder>`: every 2 seconds clears the screen (`\x1b[2J\x1b[H`) and prints `board(...)` for `leadOf(dir)`; exits 0 when the folder no longer exists; `--once` prints the board one time and exits (used by the tests).

- [ ] **Step 1: Write the failing tests** (with `spawnSync(process.execPath, [statusJs, ...], { input, env })`)

  - `--line` with stdin `{"session_id": "<TP>"}` and `tenv`: stdout starts with `tango ` and has one line; exit 0.
  - `--line` prints nothing and exits 0 for: a session id with no record; the engineer session `ea` of the three-terminal fixture; stdin `not json`; empty stdin (Review Focus 3).
  - `--line` for a three-terminal lead (`/crew:lead` fixture session): one line, `<task> <stage>`, no dots.
  - `--watch <fixture folder> --once`: stdout has the header line `crew duo21 · building`; exit 0. `--watch /nonexistent --once`: exit 0, nothing on stderr.
  - `livePanes` with a fake `exec`: no file → `null` and no call; file `[]` → `null`; file `["-L","claude-swarm-100"]` → called with those two, then `list-panes`, `-a`, `-F`, `#{pane_id}`, and returns the Set of its lines; `exec` throwing → an empty Set.

- [ ] **Step 2: Run them and see them fail.**

- [ ] **Step 3: Implement the CLI** under `if (require.main === module)`, with one `try` around each command.

- [ ] **Step 4: Run the tests.** Expected: all pass.

- [ ] **Step 5: Commit**

```bash
git add crew/hooks/status.js crew/hooks/panes.js crew/hooks/role-hook.test.js
git commit -m "feat: the board and the status-bar line as commands"
```

### Task 5: the board opens next to the teammates; texts; version

**Files:**
- Modify: `crew/hooks/panes.js` (new `showBoard`), `crew/hooks/role-hook.js` (`onSpawned`), `crew/skills/crew/SKILL.md`, `crew/skills/continue/SKILL.md`, `crew/RULES.md` (Team mode: one bullet), `README.md` (new section `## See the progress`, contents entry, enforced list), `crew/.claude-plugin/plugin.json`, `docs/workflow-build-ledger.md`, `docs/superpowers/specs/2026-12-01-workflow-roles-design.md`
- Test: `crew/hooks/role-hook.test.js`

**Interfaces:**
- Produces: `showBoard(env, dir, sessionId, deps = {}): string` in `panes.js`, with `deps` as `show` has them (`exec`, `pid`). It is called after `show`, which has already waited for the teammates' server.
  - Where the teammates live: `['-S', <first field of env.TMUX>]` when `env.TMUX` and `env.TMUX_PANE` are set; else `['-L', socket]` when `swarm(exec, pid)` finds a server; else `[]`.
  - The file `<dir>/idle/.tmux-<sessionId>` holds that array as JSON. Same content as before → `''` and no call. Otherwise it is written (so a resumed lead, whose teammates get a new server, gets a board again).
  - The command is `"<process.execPath>" "<status.js>" --watch "<dir>"`.
  - A server is known: `exec('tmux', [...where, 'split-window', '-d', '-f', '-l', '9', ...(-t TMUX_PANE when set), command])`, and the return is a text starting `BOARD: ` that says a pane with the progress board is open next to the teammates, to tell the user in one line, and the command that opens it again.
  - No server, or `exec` throws: a `BOARD: ` text with only the command for the user to run in another terminal, the first time only (`''` when the file existed before).
- `onSpawned` returns the `PANES:` text and the `BOARD:` text joined by a newline (either may be empty).

- [ ] **Step 1: Write the failing tests**

  - `showBoard` with `TMUX: '/tmp/sock,1,0'`, `TMUX_PANE: '%0'` and a recording `exec`: one `tmux` call whose args start `-S`, `/tmp/sock`, `split-window` and end with a command containing `status.js`, `--watch` and the folder; the text starts with `BOARD: ` and contains the command; the file holds `["-S","/tmp/sock"]`; a second call returns `''` and makes no `split-window` call.
  - With no `TMUX` and the fake machine's swarm: args start with `-L`, `claude-swarm-100`, `split-window`. Then with a machine whose lead has another pid (a resumed lead): the board is opened again and the file holds the new socket.
  - With neither: no `split-window` call; the text starts with `BOARD: ` and contains `--watch`; the file holds `[]`; a second call returns `''`. A later call that finds a server opens the board.
  - `exec` throwing on `split-window`: the command-only text.
  - Through `handle`: the team lead's `PostToolUse` for a spawn of `engineer-alex` with `TMUX: 'x'` and no `TMUX_PANE` returns a note with a `BOARD: ` line and runs nothing; the same call again returns `''`.
  - Texts: `skills/crew/SKILL.md` and `skills/continue/SKILL.md` mention `BOARD:`; `README.md` has `## See the progress`, `--line`, `--watch` and `custom-command`; `plugin.json` version `0.21.0` (update the existing version assertions).

- [ ] **Step 2: Run them and see them fail.**

- [ ] **Step 3: Implement `showBoard`, wire it into `onSpawned`, write the texts.**

  README section, in this order: what the board shows (the sample), what the line shows (the sample), how each state is known in one line each, the status-bar setup in two forms (as the whole `statusLine` command; as a `custom-command` widget of `ccstatusline` with `commandPath`), with a command that finds the newest installed version (`ls -d ~/.claude/plugins/cache/<marketplace>/crew/*/hooks/status.js | sort -V | tail -1`), and what is not shown (in-process teammates, a teammate waiting for a permission).

- [ ] **Step 4: Run the tests.** Expected: all pass. Run `node crew/hooks/status.js --watch <a fixture folder> --once` by hand and read the board.

- [ ] **Step 5: Commit**

```bash
git add -A crew README.md docs
git commit -m "feat: the progress board opens next to the teammates; 0.21.0"
```

### Task 7: the lead closes the team when the task has passed

Added after the user's request of 2026-12-05 (the design's last section). Done before Task 6, so one live run covers both.

**Files:**
- Modify: `crew/hooks/status.js` (state `closed`; `--watch` ends by itself), `crew/hooks/panes.js` (`showBoard` opens a board whenever the server shows none for the task), `crew/hooks/continue.js` (`block` for a passed task), `crew/RULES.md`, `crew/skills/crew/SKILL.md`, `README.md`
- Test: `crew/hooks/role-hook.test.js`

**Interfaces:**
- `status()`: a staffed name that is not among the members reads `closed` when `stage().passed`, else `not spawned`. Board cell `closed`; line cell `<short> closed`.
- `--watch`: once a draw has seen a row in `working`, `idle` or `?`, a draw that sees none prints the board once more, a line saying the board ends, and exits 0.
- `showBoard`: the file `idle/.tmux-<id>` is still written when the server changed. The board is opened when `tmux <where> list-panes -a -F '#{pane_start_command}'` shows no pane running `--watch "<dir>"`; with such a pane it returns `''`.
- `block()`: for a passed task every name off the team reads `<name>: not on the team.`, a name on the team is to be stopped, and the last paragraph says to spawn nobody.

- [ ] **Step 1: Write the failing tests**: `closed` on a passed task and `not spawned` on one that has not passed; the watch process that ends after its teammates left the team file; `showBoard` opening again after its pane was closed, and not twice while it is there; `/crew:continue` on a passed task (no "spawn each role"); the rule in `RULES.md` (Team mode) and in the crew skill, both naming `TaskStop`; the README saying `closed`.
- [ ] **Step 2: Run them and see them fail.**
- [ ] **Step 3: Implement and write the texts.**
- [ ] **Step 4: Run the tests.** Expected: all pass.
- [ ] **Step 5: Commit** `feat: the lead closes the team when the task has passed`

### Task 6: Seen live

**Files:**
- Modify: `docs/workflow-build-ledger.md`

- [ ] **Step 1: One short team run** in private tmux (`tmux -L wfteam`), scratch `CREW_HOME`, toy repo in the scratchpad, lead and teammates on Sonnet, two parts.

- [ ] **Step 2: Check and record**

  - The board pane appears after the first spawn, and how Claude Code's layout treats it when the next teammate is spawned. If it is squeezed away or takes a teammate's place, change `showBoard` to a window of its own (`new-window -d -n board`), with its test, and record the ruling.
  - A teammate's row flips between `working` and `idle` within a few seconds; the idle time counts up; the fraction grows while an engineer builds.
  - Killing one teammate's pane shows `gone`.
  - `echo '{"session_id":"<the lead's id>"}' | node crew/hooks/status.js --line` prints the line; the same through `ccstatusline` with a scratch home shows it in the bar's output.
  - The lead tells the user the `BOARD:` line once.
  - Run through to the pass: the lead stops every teammate before its closing report, the board shows `closed` and then ends, and nothing of the team is left running (panes, the teammates' tmux server, node processes). After the lead quits, the same.
  - Quit the lead and resume it: before any respawn the line and the board show no teammate as `working`.
  - The README's status-bar command, typed as written, prints the line on this Mac (where the plugin is read from the checkout) and with a scratch plugin cache folder.
  - The private tmux server gets `CREW_HOME` in its global environment before the launch, so the teammates' hooks see the scratch task folder.

- [ ] **Step 3: Remove the scratch teams and records** (only those whose path contains the scratchpad) and commit the ledger lines.

```bash
git add docs/workflow-build-ledger.md
git commit -m "docs: the progress board and line seen live"
```
