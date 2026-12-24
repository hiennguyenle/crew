# Crew 2.1.0: pane teammates are placed, the checklist rules are held — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** The plugin knows the task and seat of every engineer and QA call, and refuses their edits outside the task folder until the lead approved their checklist.

**Architecture:** One new module, `crew/hooks/mates.js`, answers "whose call is this" for the three ways a teammate runs, keeps a pane teammate's record in its task folder, and holds the gate. `role-hook.js` and `pause.js` ask it instead of guessing. The checklists are read with the functions the board already uses (`verdict`, `stage` in `continue.js`).

**Tech Stack:** Node.js (no dependencies), `node:test`. Claude Code hooks: `PreToolUse` (Read, Edit, MultiEdit, Write, NotebookEdit, Bash, SendMessage), `TeammateIdle`.

**Spec:** `docs/superpowers/specs/2026-12-24-crew-pane-identity-design.md` (approved by the user 2026-12-24).

## Global Constraints

- Worktree `<worktree>` = the checkout of branch `feat/pane-identity`. The main checkout is never touched. Nothing is pushed before the user says so.
- Whole suite: `node --test crew/hooks/*.test.js crew/codex/*.test.js` (648 pass at the start). `claude plugin validate crew` and `claude plugin validate .` pass at the end.
- Only documented hook input is read: `session_id`, `agent_id`, `agent_type`, `cwd`, `tool_name`, `tool_input`, `teammate_name`, and `team_name` as a fallback. No process flags, no `scratchpad_dir`.
- The record is `<task>/idle/mate-<session id>`, one line: the teammate's name. Written through `idleFile()` (never through a link). A session id that fails `SESSION_RE` gets no record. Nothing new under the settings folder.
- The gate reads checklists only through `verdict()` and `stage()` of `continue.js`.
- A hook that throws stays silent (the `try` in `handle`); the record's write never keeps a brief from being built.
- Codex (`crew/codex/`) is not changed. `hooks.json` is not changed.
- `RULES.md` stays under 50,000 characters.
- Every refusal names the next step. The words `open your brief with the Read tool` are in the not-placed refusal; the words `not made through the shell either` end every gate refusal.
- No attribution lines in commits.

## Review Focus

1. **A path that is not what it looks like:** a relative `file_path`, a `notebook_path`, a link inside the task folder that points at a product file. Expected: resolved like the lead's guard; the link's target decides. Test in Task 2.
2. **A record that cannot be trusted:** a session id or a name with `/` or `..`, a record whose name has another role than the session, a role record that names a folder which is gone. Expected: no file outside `idle/`, the teammate counts as not placed, no throw. Tests in Task 1.
3. **A team in flight at the update:** a pane teammate that read its brief before 2.1.0 and has no record. Expected: one refusal that names the brief, then the read places it and the same edit passes. Test in Task 2.
4. **A call from another repo of the task:** `cwd` in a repo that has no `.crew`. Expected: found through the lead's role record. Test in Task 1.
5. **An engineer that follows the flow:** open approved steps while a plan change waits; a fix after a failed run; a task before the start; a review `by principal-engineer`. Expected: passes. Tests in Task 2.

---

### Task 1: whose call is it, and the pane record

**Files:**
- Create: `crew/hooks/mates.js`, `crew/hooks/mates.test.js`
- Modify: `crew/hooks/role-hook.js` (`onRead`, `onIdle`, the exports), `crew/hooks/role-hook.test.js` (the idle-event helpers)

**Interfaces:**
- Produces, from `mates.js`:
  - `who(input, env)` → `{ role, name, dir }` | `{ role, unplaced: true }` | `null`. In order: `agent_id` and `teamRoleOf(input, state)` → `{ role, name: input.agent_type, dir: state.dir }`; no `agent_id` and `teamRoleOf` → the record, else unplaced; the session's own record with role `engineer` or `qa` (its subagents too) → `{ role, name: TEAM_NAME[role], dir: state.dir }`; else `null`.
  - `folders(input, env)` → every task folder to look in: those of the call's repo (`taskHomes` × `listDir`), then the `dir` of every role record, without doubles, missing folders dropped.
  - `onBrief(input, env)` → void. Writes the record for a pane teammate that reads its brief.
  - `atIdle(input, env)` → the task folder of the teammate whose turn ended, or `null`.
  - `recordFile(dir, sessionId)` → the record's path.
- Consumes from `role-hook.js` (add to its exports what is missing): `readState`, `teamRoleOf`, `nameRole`, `TEAM_NAME`, `taskHomes`, `listDir`, `safeCwd`, `idleFile`, `SESSION_RE`, `statePath`.

- [ ] **Step 1: Write the failing tests** in `crew/hooks/mates.test.js`, with a world of its own (a temp repo with `.crew/<task>/plan.md`, a temp `CLAUDE_CONFIG_DIR`, a team lead made with the real `/crew <task>` prompt through `handle`):

  - `a pane teammate is placed by the read of its brief`: `PreToolUse` `Read` of `<task>/idle/brief-engineer.md` with `{ session_id: P1, agent_type: 'crew:engineer' }` → `idle/mate-<P1>` holds `engineer-alex`; `who()` gives `{ role: 'engineer', name: 'engineer-alex', dir }`. The read of `brief-engineer-ben.md` by another session → `engineer-ben`. Before any read: `{ role: 'engineer', unplaced: true }`.
  - `the wrong brief places nobody`: a `crew:engineer` session reads `brief-qa.md`, `brief-lead.md`, a brief in a folder without `plan.md` → no record.
  - `the three ways a teammate runs`: in-process input (`agent_id`, `agent_type: 'qa-quinn'`, the lead's session) → `{ role: 'qa', name: 'qa-quinn', dir }`; a three-terminal engineer (`/crew:engineer <task>` typed) → `{ role: 'engineer', name: 'engineer-alex', dir }`, and the same with an `agent_id` (its subagent); the lead, a lead's subagent (`agent_type: 'general-purpose'`), a session without a role → `null`.
  - `the turn end corrects the seat and needs no team_name`: P1 placed as `engineer-alex`; `TeammateIdle` `{ session_id: P1, agent_type: 'crew:engineer', teammate_name: 'engineer-ben' }` with no `team_name` → the record says `engineer-ben`, `idle/engineer-ben` exists. In-process `TeammateIdle` `{ session_id: lead, agent_id, teammate_name: 'qa-quinn' }` with no `team_name` → `idle/qa-quinn` exists. A pane without a record and with `team_name: session-<first 8 of the lead>` → placed and the idle file written; without `team_name` → nothing written, `''` returned.
  - `a call from another repo is found through the lead's record`: P1 placed; `who({ ...P1, cwd: <a second temp repo> })` → the same task folder.
  - `a record that cannot be trusted places nobody`: `session_id: '../x'` reading its brief → no file anywhere but `idle/`'s own entries, `who()` unplaced; a record whose text is `qa-quinn` for a `crew:engineer` session → unplaced; a role record whose folder was removed → `who()` does not throw.
  - `a session that moves to another task leaves no record behind`: P1 reads its brief in task A, then in task B → the record lies in B only.

- [ ] **Step 2: Run** `node --test crew/hooks/mates.test.js` — Expected: FAIL, `Cannot find module './mates.js'`.
- [ ] **Step 3: Implement `mates.js`** (`who`, `folders`, `onBrief`, `atIdle`, `recordFile`). The brief's path is matched with the pattern `brief.js` uses (`<…/.crew/…>/idle/brief-<engineer|qa>[-name].md`); the plain file means `TEAM_NAME[role]`. `atIdle`: `agent_id` → the session's own team-lead record; else the record (name set to `teammate_name` when its role fits the session's `agent_type`, or when there is no `agent_type`); else the `team_name` fallback that `onIdle` has today, which also writes the record.
- [ ] **Step 4: Wire it in `role-hook.js`:** `onRead` calls `mates.onBrief` after `brief.onRead`, inside its own `try`; `onIdle` becomes: no role in `teammate_name` → `''`; `dir = mates.atIdle(input, env)`; write `idleFile(dir, teammate_name)` when the folder exists.
- [ ] **Step 5: Run** `node --test crew/hooks/mates.test.js` — Expected: PASS. Then the whole suite. The two idle-event tests of `role-hook.test.js` now meet records: `idleFiles()` leaves out `mate-*`, and the test of events that write nothing uses a session id of its own. Any other test that fails gets a `Ruling:` line.
- [ ] **Step 6: Commit** `feat: the plugin places a teammate in its own pane`.

### Task 2: the gate

**Files:**
- Modify: `crew/hooks/mates.js`, `crew/hooks/mates.test.js`, `crew/hooks/role-hook.js` (`onWrite`), `crew/hooks/continue.js` (exports, only if `stage` or `verdict` lacks what the gate needs), `crew/hooks/role-hook.test.js` (the tests in which a teammate edits a product file)

**Interfaces:**
- Consumes: `who`, `folders` (Task 1); `verdict(text)`, `stage(dir)` → `{ approved, result, changes: [{ n, engineer, state }] }`, `read(dir, name)` from `continue.js`; `realPath`, `safeCwd`, `denyWith`, `fileKey` and the old task home (`crewHome(env)`, exported in this task) from `role-hook.js`.
- Produces: `gate(input, env)` → the refusal text, or `''`. `onWrite` in `role-hook.js` starts with `const no = mates.gate(input, env); if (no) return deny(no);`.

- [ ] **Step 1: Write the failing test** `the gate, state by state`: one table, each row `{ who, start, checklist, changes, qa, file, want }`, run through `handle` with `PreToolUse` `Edit` and `file_path` (rows marked so use `Write`, `MultiEdit`, or `NotebookEdit` with `notebook_path`). `want` is `''` or a pattern of the refusal. Rows:

  | Who | State | File | Want |
  |---|---|---|---|
  | each of: pane placed, in-process, three terminals (engineer) | start approved, no checklist | product | `/write .*impl-checklist\.md.* notify the lead/` |
  | same three | steps, no verdict | product | `/has not reviewed/` |
  | same three | last verdict rejected | product | `/rejected/` |
  | same three | approved | product | `''` |
  | same three | any of the above | a file in the task folder, `tmp/engineer/x` in it, a file under `<config>/projects` | `''` |
  | QA, pane placed | `test-checklist.md` not reviewed / approved | product | refused / `''` |
  | `engineer-ben`, in-process | `impl-checklist-engineer-ben.md` approved, `impl-checklist.md` not | product | `''` |
  | `engineer-alex`, in-process | the reverse | product | `''` |
  | engineer | approved, `## Implementation done`, plan has `## Change 1`, no steps | product | `/steps of change 1/` |
  | engineer | the same, `## Change 1` steps in the checklist, no review | product | `/change 1.*review/` |
  | engineer | the same, review of change 1 approved | product | `''` |
  | engineer | approved, **no** `## Implementation done`, change 1 waits | product | `''` |
  | engineer | approved, done, `qa-report.md` says `Verdict: fail`, change 1 waits | product | `''` |
  | engineer | approved, done, change 1 `steps approved`, change 2 waits | product | `''` |
  | engineer | change 1 belongs to `engineer-ben` (its `Engineer:` line), `engineer-alex` done | product, as `engineer-alex` | `''` |
  | engineer, three terminals | `Start: not approved`, no checklist | product | `''` |
  | engineer | review heading `## Review 1 by principal-engineer`, approved | product | `''` |
  | pane, not placed | any | product | `/open your brief with the Read tool/` |
  | pane, not placed | any | a file in a task folder | `''` |
  | pane, not placed, `CREW_HOME` without `.crew` in its path | any | product | `''` |
  | the lead, a session without a role | any | product | as before this task (the lead's own refusal; `''`) |

  Every refusal in the table also matches `/not made through the shell either/`, except the not-placed one.

  Then three tests of their own:
  - `in flight at the update`: a pane session with no record edits a product file → refused; it reads its brief → the same edit passes (checklist approved).
  - `a path that is not what it looks like`: a relative `file_path` from a `cwd` inside the repo is refused like the absolute one; a link in the task folder that points at a product file is refused.
  - `the gate comes after the pause`: a paused task still answers with the pause's refusal.

- [ ] **Step 2: Run** `node --test crew/hooks/mates.test.js` — Expected: FAIL on the first refused row (`'' !== …`), since `gate` does not exist.
- [ ] **Step 3: Implement `gate(input, env)`** in the order of the spec's section 3: nobody's teammate → `''`; the file resolved as the lead's guard does; under `<config>/plans` or `<config>/projects` → `''`; not placed → `''` when `crewHome(env)` has no `.crew` in its path or the file lies in one of `folders()`, else the brief refusal; in the task folder → `''`; start not approved → `''`; the checklist's file by role and name; no file, `not reviewed`, `rejected` → their refusals; QA → `''`; the engineer's own changes in `stage().changes` that wait, with no approved work open (no `## Implementation done`, or `result === 'fail'`, or a change of its own at `steps approved`) → the change's refusal.
- [ ] **Step 4: Call it first in `onWrite`.**
- [ ] **Step 5: Run** the new tests — Expected: PASS. Then the whole suite: tests in which a teammate edits a product file and no refusal is meant (known: the lead's-guard test near "teammates may edit", the `engineer-ben` edit, the paused-task test's last lines) get an approved checklist and, for a pane, a read of its brief in their set-up. Each such change is a `Ruling:` line that names the test.
- [ ] **Step 6: Commit** `feat: a teammate's edit waits for the lead's approval of its checklist`.

### Task 3: the record's other users

**Files:**
- Modify: `crew/hooks/pause.js` (`guard`), `crew/hooks/role-hook.js` (the Bash branch of `handle`, `onSendMessage`, `onRead`), `crew/hooks/mates.test.js`

**Interfaces:**
- Consumes: `who(input, env)` (Task 1).

- [ ] **Step 1: Write the failing tests:**
  - `with two teams in one repo the pause holds its own team only`: two team leads with live records in one repo, tasks A and B, a pane teammate placed in each; A paused → A's teammate is refused a shell command, B's runs; both paused → both refused. A pane teammate that is not placed keeps today's result (held when exactly one live task is paused).
  - `a placed pane teammate's notice is checked against its task`: a notice with `task=<other task>` in its header → `/cannot send a notice for task/`; a notice for its own task that points at a file outside the task folder → the refusal an in-process teammate gets today; a correct notice → `''`.
  - `a brief named in a shell command is built in the teammate's own task only`: two tasks with `idle/brief-engineer.md`; a placed pane teammate runs `cat …/brief-engineer.md` → only its own task's brief has a new time.
- [ ] **Step 2: Run** — Expected: FAIL (B's teammate is held; the notice passes; both briefs are rebuilt).
- [ ] **Step 3: Implement:** `pause.guard`: for a pane teammate, `who()`'s folder when placed, today's search when not; remove the two `shortcut:` comments that the record makes untrue. `onSendMessage`: `known` is the lead's state in-process, `{ dir, task: basename(dir) }` for a placed pane teammate, `null` otherwise, and `mateName` becomes the placed name. The Bash branch: the session's own folder, else the placed folder, else all. `onRead`: the placed name instead of "with your own name in it".
- [ ] **Step 4: Run** the new tests, then the whole suite — Expected: PASS.
- [ ] **Step 5: Commit** `fix: the pause, notices and briefs go by a pane teammate's own task`.

### Task 4: the texts and the version

**Files:**
- Modify: `crew/RULES.md`, `crew/rules/more-roles.md`, `README.md`, `crew/.claude-plugin/plugin.json`, `.claude-plugin/marketplace.json`, `crew/hooks/role-hook.test.js` (the version pins and one test of the texts), the spec (section "As built")

- [ ] **Step 1: Write the failing test** `2.1.0: the texts say what the plugin holds`:
  - `RULES.md` contains, after the two "No … before … is approved" rules, `The plugin refuses such an edit` and `In Claude Code`; its length stays under 50,000.
  - `README.md` (whitespace folded): contains `until the lead approved its checklist`, `a file changed through a shell command is not stopped`, `before the start is approved`, `CREW_HOME`; no longer contains `it holds the pane teammates of both` nor `the plugin checks a notice's form and address, not its task folder`.
  - `more-roles.md` no longer contains `looks the same to the plugin as every other teammate of its role`, and still contains `waits for the tree to be at rest`.
  - both manifests say `2.1.0`.
- [ ] **Step 2: Run** `node --test --test-name-pattern="2.1.0: the texts" crew/hooks/role-hook.test.js` — Expected: FAIL on the first phrase.
- [ ] **Step 3: Write the texts** as the spec's section 5 lists them, and bump both manifests. Every other test that pins `2.0.0` as the current version moves to `2.1.0`.
- [ ] **Step 4: Run** the whole suite and both validations — Expected: PASS.
- [ ] **Step 5: Live checks, in scratch** (a private tmux server, the scratch repo, the plugin from the worktree; every run cleaned up by exact paths afterwards):
  1. A pane team builds a one-file task to its end. Expected: no gate refusal in any teammate's record; `idle/mate-<session>` holds each name. With the engineer's session id, the real hook is called by hand for a product file before the lead's verdict (refused) and after (passes).
  2. A team inside the lead's terminal builds a one-file task to its end. Expected: no gate refusal; idle files written.
  3. Two pane teams in the scratch repo, one paused: the other's teammate still runs a shell command (hook called by hand with its session id).
- [ ] **Step 6: Write "As built"** in the spec (what differs, what the runs showed), and commit `release: bump Crew to 2.1.0` and `docs: Crew 2.1.0 as built`.
