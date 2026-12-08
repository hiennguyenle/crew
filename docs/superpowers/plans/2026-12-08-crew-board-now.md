# Crew board "now" column Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Each teammate row of the crew board (and the status-bar line) says what the teammate does now and whom it waits for, read from its transcript; an engineer shows all its open changes.

**Architecture:** A new `crew/hooks/activity.js` reads one teammate's transcript tail and returns its activity; `status.js` finds each teammate's transcript (by `agentName` + `teamName`) and adds `now` and `waits` to its rows. `continue.js stage()` learns two fixes for changes.

**Tech Stack:** Node (built-ins only), `node --test`.

**Spec:** `docs/superpowers/specs/2026-12-08-crew-board-now-design.md`

## Global Constraints

- No dependency; no model turns; the board stays read-only.
- A teammate with no transcript found keeps today's row unchanged.
- Read at most the last 256 KB of a transcript per draw; the board redraws every 2 s.
- Version 0.30.0 (`crew/.claude-plugin/plugin.json` and the `.version, '…'` test pins).

## Review Focus

- A transcript whose tail starts mid-line (cut at 256 KB): the first partial line is skipped, no throw. (Task 2 test)
- A background job started then finished (`<task-notification>` with its id): not "running". (Task 2 test)
- Two transcripts with the same `agentName` from older teams: only `teamName` `session-<lead 8>` counts, newest mtime wins. (Task 3 test)
- A last sentence naming nobody: `waits` falls back to today's value (questions / review / unfinished), never empty-guessed. (Task 3 test)
- Very long command or sentence: cut with `…` so a board row stays one line (frame() already cuts to pane width). (Task 2 test)

---

### Task 1: Changes: all of an engineer's open changes, and loose change headings

**Files:**
- Modify: `crew/hooks/continue.js` (`stage()`, the `for (const [, n] of …## Change` loop)
- Modify: `crew/hooks/status.js` (`status()` engineer `progress`)
- Test: `crew/hooks/role-hook.test.js` (append a `0.30.0` section)

**Interfaces:**
- Produces: `stage(dir).changes[i] = { n, engineer, state }` unchanged in shape. The engineer is the plan section's `Engineer:` line; when the section has none, the first staffed engineer whose checklist has a heading `## Change <n>` followed by a space, `(`, `,` or end of line; else `TEAM_NAME.engineer`.
- A heading `## Change <n>` followed by anything but ` done` counts as the change's steps (`steps not reviewed` unless reviewed).
- Engineer row progress: `change 20, 22: <state of the first>` when it has several (`change <n>: <state>` for one, as today).

- [ ] **Step 1: Write the failing test** `0.30.0: a change's steps under a heading with text, and an engineer's every open change`: plan with `## Change 20` (no Engineer line) and `## Change 22\nEngineer: engineer-3\n`; `impl-checklist-engineer-2.md` holds `## Change 20 (engineer-2: the lane image), steps for the lead's review`; staff engineer-alex, engineer-2, engineer-3. Assert `stage(dir).changes` deep-equals `[{n:20, engineer:'engineer-2', state:'steps not reviewed'}, {n:22, engineer:'engineer-3', state:'no steps yet'}]`; and with a second open change for engineer-3 (`## Change 23\nEngineer: engineer-3\n`) the board row of engineer-3 contains `change 22, 23: no steps yet`.
- [ ] **Step 2:** `node --test --test-name-pattern "0.30.0" crew/hooks/role-hook.test.js` → FAIL.
- [ ] **Step 3:** Implement in `stage()` and `status()` as in Interfaces.
- [ ] **Step 4:** Same command → PASS; then the whole suite → all pass (fix pins that the new owner rule legitimately changes, and say which).
- [ ] **Step 5:** Commit `fix: the board finds a change's steps under a heading with text and its engineer from the checklists; an engineer shows all its open changes`.

### Task 2: `activity.js`: what one transcript says the teammate does now

**Files:**
- Create: `crew/hooks/activity.js`
- Test: `crew/hooks/role-hook.test.js`

**Interfaces:**
- Produces: `activity(file: string, names: string[], now: number) -> null | { job: null | {what: string, since: number}, last: null | {what: string, at: number}, said: string, waits: string[] }`
  - `null` when the file cannot be read.
  - `job`: the newest background job still running: a `tool_result` whose `toolUseResult.backgroundTaskId` (or text `backgroundTaskId`) has no later `<task-id>ID</task-id>` in a `<task-notification>` (user message or `queue-operation` content). `what` = the starting tool_use's `description`, else its `command`, cut to 60 chars with `…`; `since` = that tool_use's timestamp (ms).
  - `last`: the newest assistant `tool_use`: `Bash: <command cut 60>`, `SendMessage → <to>`, else the tool's name; `at` its timestamp.
  - `said`: the last sentence of the newest assistant text block (split on `. `, `! `, `? ` or newline; the last non-empty piece), cut to 120 chars with `…`; `''` when none.
  - `waits`: the names from `names` (staff names plus `'lead'` and `'user'`) that `said` mentions, in order of first mention; `team-lead` and `the lead` count as `lead`. Match whole words, case-insensitive.
- Reads only the last 256 KB (`fs.openSync` + `readSync` at `size - 262144`), dropping the first partial line.

- [ ] **Step 1: Write the failing tests** with fixture `.jsonl` written to a temp dir:
  - `0.30.0: activity: a background job still running, its age and what it is` (start at T, no notification → `job: {what:'C20 test run', since:T}`), and with a later `<task-notification>\n<task-id>bX</task-id>` → `job: null`.
  - `0.30.0: activity: last tool call and the last sentence with whom it waits for`: assistant text `"I've added the notes. The commits still wait for the lead to review C20.3 and for engineer-3."` with names `['engineer-alex','engineer-3','qa-quinn','lead','user']` → `said` `'The commits still wait for the lead to review C20.3 and for engineer-3.'`, `waits` `['lead','engineer-3']`; last `SendMessage` to team-lead → `last.what` `'SendMessage → team-lead'`.
  - `0.30.0: activity: a cut tail and long text`: a file over 256 KB whose cut lands mid-line → no throw; a 300-char command → `what` length 60 ending `…`; missing file → `null`.
- [ ] **Step 2:** run → FAIL (module not found).
- [ ] **Step 3:** Implement `activity()`.
- [ ] **Step 4:** run → PASS.
- [ ] **Step 5:** Commit `feat: activity.js reads what a teammate does now from its transcript`.

### Task 3: The board and the line show `now` and `waits`

**Files:**
- Modify: `crew/hooks/status.js` (`current()`, `status()`, `board()`, `line()`, `note()`/`pmNote()` rows)
- Modify: `README.md` (the board's description: one paragraph), `crew/.claude-plugin/plugin.json` → 0.30.0, version pins
- Test: `crew/hooks/role-hook.test.js`

**Interfaces:**
- Consumes: `activity(file, names, now)` from Task 2.
- Produces: `transcripts(projectDir: string, team: string) -> Map<name, file>`: newest-mtime `*.jsonl` per `agentName` among files whose first 4 KB carry `"teamName":"<team>"`; cached per process by (dir, mtime of dir) and refreshed when a file's mtime changes. `projectDir` = `<CLAUDE_CONFIG_DIR or ~/.claude>/projects/<lead record cwd with every non-alphanumeric char turned into '->`; `team` = `session-<lead id first 8>`.
- `status(dir, { members, panes, now, activities })`: `activities` is `Map<name, activity>`; each row gains `job: null | {what, since}` and `now: string` (`job.what` if job; else when `state==='working'` `last.what`; else `said`) and `waits` becomes `act.waits` joined `', '` when non-empty and the teammate is not working and has no job, else today's value.
- `board()`: the last column becomes `[progress, now, waits && 'waits for '+waits].filter(Boolean).join(' · ')`; a row with a job shows the state cell `⏳ running <ago>` instead of `○ idle …`.
- `line()`: a cell with a job reads `<short> ⏳ <ago>`; else as today, with `waits` from the new value.

- [ ] **Step 1: Write the failing tests:**
  - `0.30.0: the board shows what each teammate does now and whom it waits for`: two fixture transcripts with `teamName` `session-<lead 8>` (one with a running job started 15 min before NOW, one idle with the sentence above) plus an older-team transcript for the same name → board row of engineer-3 has state cell `⏳ running 15m` and ends `C20 test run`, engineer-alex's row ends and `engineer-alex … · waits for lead, engineer-3`; the older-team file is ignored.
  - `0.30.0: no transcript leaves the row as before`: the duo21 board test's expected lines unchanged when `activities` is empty.
  - `0.30.0: a sentence that names nobody keeps the old waits`: qa row still `waits for engineer-alex, engineer-ben`.
  - The line: `… · 3 ⏳ 15m · …`.
- [ ] **Step 2:** run → FAIL.
- [ ] **Step 3:** Implement as in Interfaces; `current()` builds `activities` from `transcripts()` and the lead record's cwd.
- [ ] **Step 4:** run the 0.30.0 tests → PASS; whole suite → all pass.
- [ ] **Step 5:** Check against builder-105 read-only: copy (scp) the task folder's `plan.md` and checklists plus the four teammate transcripts' last 256 KB to the scratchpad, run `node crew/hooks/status.js --watch <copy> once` with a `CLAUDE_CONFIG_DIR` pointing at the copies; the rows must match what the lead said at 14:02 (engineer-3 on Change 20, engineer-alex waiting on the build lock / engineer-3, qa-quinn waiting on Change 20/22).
- [ ] **Step 6:** Commit `feat: the board and the status line say what each teammate does now and whom it waits for; 0.30.0`.
