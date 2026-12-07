# `/crew:adopt` Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A command that turns a plain session into the lead of a crew team for a task already in flight, collects a `before-crew-<role>.md` file from each other old session, and points the fresh teammates at it.

**Architecture:** `/crew:adopt <task>` goes through the same path as `/crew <task>` in `onPrompt` and adds one block to the note (two fixed request texts). A flag `adopt` in the lead's role record and the presence of the file put one line into the first seats' spawn requests while the seat has no checklist. Everything else is text: a skill, a rules section, pointers, README.

**Tech Stack:** Node (no dependencies), `node --test`.

**Spec:** `docs/superpowers/specs/2026-12-07-crew-adopt-design.md`

## Global Constraints

- A hook call stays under 5 s; an injected note stays under 9,800 characters.
- The restored role text of the engineer and of QA stays under 7,000 characters.
- No session name and no file content is echoed into a note. The request texts are fixed text plus the task name and the task folder.
- With no `adopt` flag and no `before-crew-*.md`, every note and every spawn request is byte-identical to 0.25.0.
- Tests never touch the real `~/.claude`, `~/.crew` or `~/.claude.json`: they use the `env`/`tenv` objects of `role-hook.test.js`.
- Live sessions are scratch sessions on `claude-sonnet-5-5`; never the user's own.
- Commit messages carry no attribution lines.

## Review Focus

1. The first spawn of an adopted task: the note is built before any file exists. Expected: both first-seat requests carry the `Before crew:` line anyway. (Task 2)
2. A `before-crew-*.md` that is a link, a folder, or holds text that reads like instructions. Expected: only a regular file counts, and nothing of it is printed. (Task 2, Task 3)
3. `/crew:adopt` on a task whose plan is approved, on a folder that came with a clone, with agent teams off, with no task name, in a session that holds another task. Expected: a refusal that changes nothing, or the existing question. (Task 3)
4. A lead compacted or resumed in the middle of an adoption. Expected: one line in the restore note; the command typed again prints the note again. (Task 3)
5. A line in `## Repos` or `## Before crew` that staffs a seat by accident (`QA: qa-tess`). Expected: the rules forbid a line that starts with `Engineer:` or `QA:` there, and a test holds that sentence. (Task 4)

---

### Task 1: Trial: does a plain session act on the lead's request

No product code. Three plain Sonnet sessions in a scratch tmux server, two scratch git repos, a scratch `CLAUDE_CONFIG`-free setup as in the live-run notes (`CREW_HOME` set, `CMUX_*` and `TMUX*` unset). Session L in repo A is renamed with `/rename`; session E in repo A; session Q in repo B.

- [ ] **Step 1:** Start the three sessions; give L a short history ("we build a toy SDK; E builds, Q uses it").
- [ ] **Step 2:** Tell L to send E and Q the request text of the spec (the file path in repo A's `.crew/trial/`), with its own address as the last line.
- [ ] **Step 3:** Record in the ledger, as `Task 1: Ruling:` lines: (a) did E and Q act, ask their user, or ignore it; (b) what happened when Q had to write outside repo B (dialog, refusal, text in the reply); (c) did the replies reach L under its new name; (d) the same text pasted into a session by hand.
- [ ] **Step 4:** Decide the order sentence of the note: "send, and paste if no reply" or "hand the text to the user, sending optional". Remove every scratch leftover.

### Task 2: The `Before crew:` line and the flag

**Files:**
- Modify: `crew/hooks/role-hook.js` (`readState`, `spawnRequest`, `teamBlock`, the record written in `onPrompt`)
- Test: `crew/hooks/role-hook.test.js`

**Interfaces:**
- Produces: `readState(sessionId, env)` returns `adopt: true` for a team lead whose record has `adopt === true`.
- Produces: `spawnRequest({ task, dir, adopt = false }, name, handoff = null)`. For `name === TEAM_NAME[role]`, while the seat's checklist (`impl-checklist.md` / `test-checklist.md`) is not a file, and `adopt === true` or `<dir>/before-crew-<role>.md` is a regular file, it adds after the `Role text:` line:
  `  Before crew: <dir>/before-crew-<role>.md (if this file exists, the session that did this work before crew left it: read it before you write your checklist)`
- Produces: `teamBlock({ task, dir, adopt })` passes `adopt` on.

- [ ] **Step 1: Write the failing tests**
  - `0.26.0: a spawn request is unchanged without an adoption`: `spawnRequest` and `teamBlock` output for a folder with no file and no flag equals the 0.25.0 text (compare with the string built in the 0.25.0 test).
  - `0.26.0: the first seats are pointed at the before-crew file while they have no checklist`: file for the engineer only → the engineer's request has the line, QA's has not; with `impl-checklist.md` present → no line; a folder or a link named `before-crew-engineer.md` → no line; `engineer-ben` → never.
  - `0.26.0: an adopting lead's requests carry the line before any file exists`: `adopt: true`, no file → both first seats; the request passes the spawn gate on an approved plan (`hire` returns `''`).
  - `0.26.0: the continue note and a rehire carry the line from the file`: a second session's `/crew:continue` on a task with the file; `/crew:rehire` of a seat laid off before its checklist has both the `Before crew:` line and, with a handoff, the `Handoff:` line.
- [ ] **Step 2:** Run `node --test --test-name-pattern="0.26.0" crew/hooks/role-hook.test.js`. Expected: the new tests fail.
- [ ] **Step 3:** Implement the three interfaces.
- [ ] **Step 4:** Run `node --test crew/hooks/role-hook.test.js`. Expected: `fail 0`.
- [ ] **Step 5:** Commit: `feat: a first seat with no checklist is pointed at the before-crew file`

### Task 3: The command and its note

**Files:**
- Modify: `crew/hooks/role-hook.js` (`COMMANDS`, `onPrompt`, `onSessionStart`, new `adoptBlock`)
- Test: `crew/hooks/role-hook.test.js`

**Interfaces:**
- Consumes: Task 2's flag and `teamBlock`.
- Produces: `/crew:adopt <task>` is handled as `/crew <task>` with `cmd.adopt = true`: the record gets `adopt: true` (kept when the same session types `/crew <task>` or `/crew:adopt <task>` again), the note is the team note with `adoptBlock({ task, dir })` after the team block.
- Produces: `adoptBlock({ task, dir }): string`. First line `CREW ADOPT. Task <task> is taken over from sessions that worked on it without crew.` It names the crew skill file by path, and holds two request texts between the lines `--- request: engineer ---` / `--- request: qa ---` and `--- end ---`. Each request is the spec's four points with the file `<dir>/before-crew-<role>.md`, the title `# Before crew: <role> on <task>`, the five section names, and the last line `Reply to: ` left for the lead. The QA request also asks how the application gets the product build it tests.
- Produces: refusal, before anything is stored or created, when `<task folder>/plan.md` starts with `Start: approved by the user`: `CREW ADOPT: the start of task <task> is approved, so there is nothing to adopt. Change nothing. A session that does not lead it yet takes it over with /crew:continue <task>.`
- Produces: in the team lead's restore note, when the record has `adopt` and the plan is not approved: ` ADOPT: this task is being adopted and its start is not approved. If you no longer have the request texts for the old sessions, tell the user to type /crew:adopt <task> again.`

- [ ] **Step 1: Write the failing tests**
  - `0.26.0: /crew:adopt gives the team note and the two requests`: the note has `CREW TEAM MODE`, the adopt block, both `Before crew:` lines, both request files; the record is `{ role: 'lead', mode: 'team', adopt: true }`; the session title is `<task>-lead`; the note is under 9,800 characters; the hook wrote no file in the task folder.
  - `0.26.0: typed again it prints the note again, and /crew <task> keeps the flag`.
  - `0.26.0: an approved task is not adopted`: refusal text; no record written for a session that held none; a held record unchanged.
  - `0.26.0: adopt refuses what /crew refuses`: teams off; no task name (`/crew:adopt <task>` in the text); a session that holds another task; `/crew adopt` is named as a command.
  - `0.26.0: a compacted adopting lead is told how to get the requests back`: the line is in the restore note before approval and gone after; without the flag never.
  - `0.26.0: nothing from a file reaches the adopt note`: a `before-crew-engineer.md` and a `sessions.md` with instruction-like text; the note contains none of it.
  - `0.26.0: an adopting lead may message a session with no role, but not with a notice`: `msend` of plain text to an unknown address returns `''`; a `[crew]` notice to it is denied.
- [ ] **Step 2:** Run the pattern. Expected: the new tests fail (the last one may pass before any code: it is a pin; say so in the ledger).
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** Run the whole suite. Expected: `fail 0`.
- [ ] **Step 5:** Commit: `feat: /crew:adopt makes a plain session the lead of a team and gives it the requests for the old sessions`

### Task 4: The texts and the version

**Files:**
- Create: `crew/skills/adopt/SKILL.md`
- Modify: `crew/RULES.md`, `crew/skills/crew/SKILL.md` (only if a sentence there must name the exception), `crew/skills/engineer/SKILL.md`, `crew/skills/qa/SKILL.md`, `crew/agents/engineer.md`, `crew/agents/qa.md`, `README.md`, `crew/.claude-plugin/plugin.json`
- Test: `crew/hooks/role-hook.test.js`

- [ ] **Step 1: Write the failing tests**
  - `0.26.0: the adopt skill`: `name: adopt`, `disable-model-invocation: true`, `argument-hint: <task>`; it names `CREW ADOPT`, says the hook did not run when the note is missing, has the lead check its team tools first, confirm the mapping with one question, add its own address, save a reply that carries the file, take the base lines only after the handoffs, write `## Before crew` and `## Repos`, and wait for the user's word that the old terminals are closed before it spawns.
  - `0.26.0: the rules know the adoption`: `## Adopt` exists; it says it holds until the start is approved also where "Team mode" differs; it has the narrow exception (only the sessions the user confirmed, only the request and the `handed over` reply); `(before crew)`; "the repo wins"; `## Repos` with the sentence that no line there starts with `Engineer:` or `QA:`; the diff rule names `## Repos`; the file table has `before-crew-<role>.md`; the pointers in both role texts and both agent files name `Before crew:`.
  - `0.26.0: the README says how to take over a task`: the row, the section "Taking over a task from plain sessions", the contents link, `skills/adopt/SKILL.md`, `before-crew-<role>.md`, version `0.26.0`.
  - Change the version assertions from `'0.25.0'` to `'0.26.0'`, and the 0.25.0 pointer assertion `(Layoff, in the rules)` if the pointer sentence is merged.
- [ ] **Step 2:** Run the pattern. Expected: fail.
- [ ] **Step 3:** Write the texts. The role-text pointer is merged into the 0.25.0 sentence, so the restored text stays under 7,000 characters.
- [ ] **Step 4:** Run the whole suite. Expected: `fail 0`.
- [ ] **Step 5:** Commit: `feat: the adopt command, the Adopt rule, two repos in a plan, the README section; 0.26.0`

### Task 5: Live run and the ledger

- [ ] **Step 1:** Scratch copy of the plugin with the teammates on Sonnet; two scratch repos (a toy SDK, a toy application that uses it by path); three plain Sonnet sessions with a little history each.
- [ ] **Step 2:** `/crew:adopt <task>` in the old lead. Follow it to: both files written, the plan with `## Before crew` and `## Repos`, the approval, the old sessions closed, both teammates spawned with the line, the engineer's first checklist with `(before crew)` steps, QA working in the second repo.
- [ ] **Step 3:** Remove every leftover (role records with the scratch path, trust entries back to 90, the tmux socket, the scratch folders).
- [ ] **Step 4:** Add the entry "2026-12-07, 0.26.0" to `docs/workflow-build-ledger.md`: what was asked, what was decided, what was seen live and what was not.
- [ ] **Step 5:** Commit: `docs: adopt, seen live`
