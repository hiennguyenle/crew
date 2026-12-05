# Crew 0.23.0: `/crew:status` and `/crew:brief` Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Two read-only commands for the lead: `/crew:status` lists the plan's work items as done, in progress or pending; `/crew:brief` gives the goal, what is expected at the end, and a short status.

**Architecture:** As `/crew:standup`: the `UserPromptSubmit` hook puts a note with the exact facts in front of the skill text. The facts come from `status()` in `crew/hooks/status.js`, the code behind the board. The skill texts tell the lead how to map the plan's items onto those facts.

**Tech Stack:** Node (no dependency), `node --test`.

**Spec:** `docs/superpowers/specs/2026-12-05-crew-status-brief-design.md`

## Global Constraints

- No dependency, Node only.
- Both commands only read: no notice to a teammate, no file written, no step started, nothing approved.
- The progress words are the ones `status()` returns. No second wording.
- The hook stays silent for every other prompt: the two commands are matched by one regular expression before any file is read.
- `RULES.md` is not changed.
- Version `0.23.0`.
- Text from the task files that code does not check (a part's title) does not go into the note. The lead reads it from `plan.md` itself.
- Test command for every task: `node --test crew/hooks/role-hook.test.js` (run from the repo's top folder).

## Review Focus

- A lead reports an item `done` that no file shows as done. Expected: `unclear` or `pending`. Pinned by the skill-text test in Task 2 and seen in the live run of Task 3.
- A file with an odd name in the task folder (it may have come with a clone). Expected: the note lists only `plan.md`, `impl-checklist[-<name>].md`, `test-checklist[-<name>].md` and `qa-report.md`. Test in Task 1.
- `/crew status` typed with a space. Expected: the "name of a crew command" answer, no task named `status` is started. Test in Task 1.
- The command typed in a teammate's pane. Expected: the existing "typed in the lead's pane" answer. Test in Task 1 (the existing loop gets both commands).
- A task with no `plan.md` yet. Expected: the note says so and the lead reports one line. Test in Task 1.

---

### Task 1: the note

**Files:**
- Modify: `crew/hooks/status.js` (new `note`, exported)
- Modify: `crew/hooks/role-hook.js` (`COMMANDS`, `onPrompt`)
- Test: `crew/hooks/role-hook.test.js` (new section at the end: `0.23.0: /crew:status and /crew:brief`)

**Interfaces:**
- Consumes: `status(dir, { members, panes })`, `team`, `livePanes`, `clock` in `status.js`; `readState` from `role-hook.js`.
- Produces: `note(kind, sessionId, argText, env)` in `status.js`, returning a string. `kind` is `'status'` or `'brief'`; the header word is `kind.toUpperCase()`.

The texts (`<CMD>` is `STATUS` or `BRIEF`, `<cmd>` is `status` or `brief`):

- No role: `CREW <CMD>: this session holds no crew role, so it has no task. Report nothing. Tell the user to type /crew:<cmd> in the lead's terminal of the task.`
- Not the lead: `CREW <CMD>: this session holds the <role> role on task <task>. Only the lead reports on the whole task. Report nothing and write nothing. Tell the user to type /crew:<cmd> in the lead's terminal.`
- Another task named: `CREW <CMD>: this session holds the lead role on task <task> and reports only on that task. Report nothing. Tell the user to type /crew:<cmd> in the lead's terminal of the task they mean.`
- The lead, one item per line:
  - `CREW <CMD> for task <task>. This session holds the lead role.` (on a team: `..., as the lead of a team.`)
  - `Task folder: <dir>`
  - `Stage: <stage word>`
  - per row of `status()`: `<who>: <state> · <progress> · waits for <waits>`, empty cells left out. `<who>` is the row's name on a team and its role otherwise. An idle row with a time reads `idle since <HH:MM>`.
  - per open change: `change <n> (<engineer>): <state>`
  - with `plan.md`: `Files to read:` and then one full path per line, sorted, for the names matching `^(plan|qa-report|(impl|test)-checklist(-[a-z-]+)?)\.md$`
  - without `plan.md`: `No plan.md yet: the task is in planning. Say that in one line and stop.`
  - last line: `Report from the files as they are now, not from memory. Write no file, send no notice, start no step and approve nothing.`

- [ ] **Step 1: Write the failing tests**

Use the helpers that exist in the test file (`join`, `task`, `rdir`, `duo21`, the team-file writer used by the `--line` test, `tprompt`, `mateSplit`). Tests, each through `handle` with a `UserPromptSubmit` input, for both commands in a loop:

  - `status and brief are not roles`: `parseRoleCommand('/crew:status')` is `null`; a session without a role gets the "no crew role" text; no role record is written.
  - `status and brief are answered in the lead's terminal only, and for the session's own task`: engineer session `ea` gets `Only the lead reports`; lead `pa` with `/crew:status beta` gets `reports only on that task`; `/crew:status alpha` starts `CREW STATUS for task alpha`.
  - `the note gives a team lead the stage, each teammate's progress and the open change`: a lead record on a `duo21`-like task with a team file; the note has `as the lead of a team`, `Stage: `, a line starting `engineer-alex: working`, a line `engineer-ben: idle since ` and the board's progress words for it, a line `change 1 (engineer-ben): `, and no part title.
  - `the note for three terminals names roles, without a state`: lead `pa` on `alpha` with an approved plan and a checklist; a line starting `engineer: ` with no `working`/`idle`.
  - `the note lists the task files to read, and only those`: the folder also holds `notes.md`, `plan.md.bak` and `impl-checklist-$(x).md`; the note lists the four kinds only, as full paths.
  - `without a plan the note says the task is in planning`: no `plan.md`; the note has `No plan.md yet` and no `Files to read:`.
  - `the two notes differ only in their first word`: the `brief` note with `BRIEF` replaced by `STATUS` equals the `status` note.
  - `"/crew status" is a command name, not a task`: `/crew status` and `/crew brief` on a team-enabled env give `is the name of a crew command`.
  - add `'/crew:status'` and `'/crew:brief'` to the loop of the existing test `a crew command typed in a teammate's pane stores nothing and points at the lead's pane`.

- [ ] **Step 2: Run the tests to see them fail**

Run: `node --test crew/hooks/role-hook.test.js 2>&1 | tail -40`
Expected: the new tests FAIL (no note is returned, `status` is not in `COMMANDS`); every older test passes.

- [ ] **Step 3: Implement**

`status.js`: `function note(kind, sessionId, argText, env)` with the texts above, built from `readState` and `current(state.dir, sessionId, env)`; export it.
`role-hook.js`: add `'status'` and `'brief'` to `COMMANDS`; in `onPrompt`, after the standup branch:

```js
// /crew:status and /crew:brief are no roles: they get a note with where the task stands. Nothing is written.
const asked = /^\/crew:(status|brief)(?=\s|$)([\s\S]*)$/.exec(String(input.prompt));
if (asked) return output('UserPromptSubmit', require('./status.js').note(asked[1], input.session_id, asked[2], env));
```

- [ ] **Step 4: Run the tests to see them pass**

Run: `node --test crew/hooks/role-hook.test.js 2>&1 | tail -8`
Expected: `fail 0`.

- [ ] **Step 5: Commit**

```bash
git add crew/hooks/status.js crew/hooks/role-hook.js crew/hooks/role-hook.test.js
git commit -m "feat: /crew:status and /crew:brief get a note with where the task stands"
```

### Task 2: the skill texts, the README, the version

**Files:**
- Create: `crew/skills/status/SKILL.md`, `crew/skills/brief/SKILL.md`
- Modify: `README.md` (command table, a short section after the standup section, the file tree at the end, the troubleshooting row "You cannot tell where the task stands")
- Modify: `crew/.claude-plugin/plugin.json` (`0.23.0`), the eight version assertions in the test file
- Modify: `docs/superpowers/specs/2026-12-05-crew-status-brief-design.md` (status line: approved by the user on 2026-12-05)
- Test: `crew/hooks/role-hook.test.js`

**Interfaces:**
- Consumes: the note of Task 1 (`CREW STATUS`, `CREW BRIEF`, `Stage:`, `Files to read:`).
- Produces: nothing later tasks use.

Both skill files: front matter `name`, `description`, `disable-model-invocation: true`, no `argument-hint`. The body follows the spec's "`/crew:status` (skill text)" and "`/crew:brief` (skill text)" sections step for step, and ends with the sample output from the spec. Both say: work only from the note starting `CREW STATUS` / `CREW BRIEF`; if the note is missing, the plugin's hook did not run, tell the user and stop. `/crew:status` also says to read a file that `plan.md` names as holding the plan.

- [ ] **Step 1: Write the failing tests**

  - `the status skill marks an item done only when a file shows it`: the file has `name: status`, `disable-model-invocation: true`, the words `done`, `in progress`, `pending`, `unclear`, a sentence matching `/never guess/i`, `CREW STATUS`, and matches `/write no file/i` and `/send no notice/i`.
  - `the brief skill gives the goal, what done looks like and where the task stands`: `name: brief`, `CREW BRIEF`, `Goal`, `Done when`, `Where it stands`, a sentence matching `/do not invent/i`, and the same two read-only matches.
  - `the README lists both commands and says how they differ from the standup and the board`: `/crew:status` and `/crew:brief` in the command table; a sentence matching `/interrupts? nobody/i`.
  - the eight version assertions expect `'0.23.0'`.

- [ ] **Step 2: Run the tests to see them fail**

Run: `node --test crew/hooks/role-hook.test.js 2>&1 | tail -40`
Expected: the three new tests and the eight version tests FAIL.

- [ ] **Step 3: Write the two skill files, the README parts, the version**

- [ ] **Step 4: Run the tests to see them pass**

Run: `node --test crew/hooks/role-hook.test.js 2>&1 | tail -8`
Expected: `fail 0`.

- [ ] **Step 5: Commit**

```bash
git add crew README.md docs/superpowers
git commit -m "feat: the status and brief commands, their README section; 0.23.0"
```

### Task 3: one live run, and the ledger

**Files:**
- Modify: `docs/workflow-build-ledger.md` (entry `2026-12-05, 0.23.0`)

**Interfaces:**
- Consumes: the plugin from the worktree, loaded with `--plugin-dir`.
- Produces: nothing.

- [ ] **Step 1: A scratch repo with a stored task**

In the scratchpad: a git repo, and under `.crew/<task>/` a `plan.md` with `Start: approved by the user`, a goal section, six numbered work items and a "done when" section, and an `impl-checklist.md` with eight steps, three ticked, and an approved review. No team is spawned.

- [ ] **Step 2: A Sonnet lead answers both commands**

In tmux: `claude --model claude-sonnet-5-5 --plugin-dir <worktree>/crew`, `/crew:lead <task>`, then `/crew:status`, then `/crew:brief`. Follow the memory note on live-run pitfalls.
Expected: the status report lists six items with the plan's numbers; only items whose steps are ticked read `done`; the brief has `Goal`, `Done when` and `Where it stands`; the transcript shows no Write, no Edit and no message tool call after the two commands.

- [ ] **Step 3: Remove the scratch repo, its project folder, its trust entry and its role record**

- [ ] **Step 4: Write the ledger entry and commit**

```bash
git add docs/workflow-build-ledger.md
git commit -m "docs: status and brief, seen live"
```
