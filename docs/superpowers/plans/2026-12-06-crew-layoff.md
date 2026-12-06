# `/crew:layoff` and `/crew:rehire` Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A lead can close one engineer or QA on purpose after a written handoff, nothing spawns it again by itself, and `/crew:rehire` brings it back.

**Architecture:** The lead writes one line per event in `<task folder>/layoffs.md`. One reader, `laidOff(dir)`, feeds the spawn gate, the continue note, `toSpawn`, the lead's restore note, the standup note and the board. Two read-only hook notes (`CREW LAYOFF`, `CREW REHIRE`) carry the ready-made notice, the line to write and the spawn request; two skill texts tell the lead the order.

**Tech Stack:** Node (no dependency), `node --test crew/hooks/role-hook.test.js`.

**Spec:** `docs/superpowers/specs/2026-12-06-crew-layoff-design.md`

## Global Constraints

- A hook note changes nothing and stays under 9,800 characters.
- Only the lead writes `layoffs.md`; no hook writes it.
- Nothing from a task file is printed unchecked: teammate names only when `nameRole` knows them (or `engineer`/`qa`), a `sessions.md` address only when it matches `/^[A-Za-z0-9._:-]{1,100}( \[[A-Za-z0-9._-]{1,40}\])?$/`.
- The output of `teamBlock` stays byte for byte what it is today.
- Every test is written first and seen to fail. Test names start with `0.25.0: `.
- Version `0.25.0` in `crew/.claude-plugin/plugin.json`; every `'0.24.0'` version assertion in the tests becomes `'0.25.0'` (Task 4).

## Review Focus

1. A laid-off name that still gets spawned: by the lead on a wake-up, by `/crew:continue`, by `/crew:migrate`, after a resume. Expected: every path leaves it out, and the gate refuses.
2. `layoffs.md` with junk, a huge file, a name that is not a teammate, `back` after `laid off` after `back`. Expected: last valid line per name wins, junk ignored, nothing printed from it.
3. A layoff of a seat whose pane is gone or that was never spawned. Expected: no notice to nobody; the line still holds.
4. Three terminals: a laid-off role reopened without a rehire. Expected: its note tells it to do no step.
5. A rehire request through the spawn gate: refused before the `back` line, accepted after, with the `Handoff:` line in the prompt.

---

### Task 1: The record and everything that holds a layoff

**Files:** Modify `crew/hooks/role-hook.js`, `crew/hooks/continue.js`, `crew/hooks/status.js`; Test `crew/hooks/role-hook.test.js`.

**Interfaces (produces):**
- `laidOff(dir): string[]` in `role-hook.js`, exported. Reads at most the first 65,536 characters of `<dir>/layoffs.md`. A line counts when it matches `^(<name>): (laid off|back)\b` with `<name>` one of `engineer`, `qa` or a name `nameRole` knows. `engineer` reads as `engineer-alex`, `qa` as `qa-quinn`. The last line per name decides. Returns the laid-off team names, in `TEAM_ORDER` order. A missing file gives `[]`.
- `spawnRequest({ task, dir }, name, handoff = null): string` in `role-hook.js`, exported: the request block `teamBlock` builds today, for any seat. Label: `fileKey(name)`. With `handoff` the prompt gets the line `  Handoff: <handoff> (read it before your checklist)` before the last line. `teamBlock` uses it for its two requests.

- [ ] **Step 1: failing tests**
  - `0.25.0: layoffs.md is read by its last line per name`: file `engineer-ben: laid off 1\njunk\nqa: laid off\nengineer-ben: back\nengineer-ben: laid off again\nnobody: laid off\nengineer-cara: back\n` gives `['engineer-ben', 'qa-quinn']`; no file gives `[]`; `engineer-benx: laid off` and ` engineer-ben: laid off` (leading space) count for nobody.
  - `0.25.0: the spawn request is the same text for every seat`: `teamBlock(x)` includes `spawnRequest(x, 'engineer-alex')` and `spawnRequest(x, 'qa-quinn')`; `spawnRequest(x, 'engineer-ben')` starts `engineer-ben: name "engineer-ben", subagent_type "crew:engineer", prompt:` and has `  Name on the team: engineer-ben`; with a handoff path the line `  Handoff: <path> (read it before your checklist)` is second to last.
  - `0.25.0: the spawn gate refuses a laid-off name until it is back`: a team lead with an approved plan staffing `engineer-ben`; `layoffs.md` = `engineer-ben: laid off`; the Agent call with `spawnRequest`'s name, type and prompt is denied with a reason matching `/engineer-ben is laid off/` and `/\/crew:rehire engineer-ben/`; after appending `engineer-ben: back` the same call returns `''`.
  - `0.25.0: continue and migrate leave a laid-off seat out`: for a task with open work for `engineer-alex` and `qa-quinn` and `layoffs.md` = `qa-quinn: laid off`: `toSpawn(...).names` is `['engineer-alex']`; `block(...)` has the line `qa-quinn: laid off. Do not spawn it: the user brings it back with /crew:rehire qa-quinn.` and still agrees with `toSpawn` (extend the existing agreement test's parser, do not weaken it).
  - `0.25.0: a resumed lead is told who is laid off`: the `SessionStart` restore note of a team lead contains `Laid off, never spawned by you: qa-quinn (the user brings one back with /crew:rehire <name>).`; with no layoff the note has no `Laid off`.
  - `0.25.0: the board, the status note and the standup note show a laid-off seat`: team: row state `laid off` for a laid-off name that is not a member, the status-bar line has `quinn laid off`, the `/crew:status` note row reads `qa-quinn: laid off`, the standup note has `qa-quinn: laid off. Send it nothing.`; a laid-off name that is still a member keeps its live state. Three terminals: the laid-off row has state `laid off`, the other row stays `null`.
- [ ] **Step 2:** run, see each fail for the missing function or text.
- [ ] **Step 3:** implement. In `onAgent` the refusal comes after the `staffed` check: `<name> is laid off on this task (<dir>/layoffs.md). It is spawned again only when the user asks for it: they type /crew:rehire <name>, and that note says what to write first.` In `status.js` the state is `laid off` only where today's code gives `not spawned`, or (three terminals) `null`.
- [ ] **Step 4:** run the whole suite. Expected: `fail 0`.
- [ ] **Step 5:** commit `feat: layoffs.md holds a laid-off seat: the spawn gate, continue, migrate, the restore note and the board read it`.

### Task 2: `/crew:layoff`

**Files:** Modify `crew/hooks/role-hook.js`; Test `crew/hooks/role-hook.test.js`.

**Interfaces:** consumes `laidOff`, `status.js`'s rows (`own`), `rosterIn`, `address`, `fileKey`. Produces `layoffNote(sessionId, argText, env): string`; `COMMANDS` gets `'layoff'`, `'rehire'`; `onPrompt` branch `/^\/crew:(layoff|rehire)(?=\s|$)([\s\S]*)$/`.

The seat from the argument: `engineer`/`qa` mean the first seat; on a team any staffed or listed name `nameRole` knows; in three terminals only the two roles.

The notice (three lines; the third is one line):
```
[crew] task=<task> from=lead to=<role>
file: <dir>/handoff-<fileKey(name)>.md
ask: layoff: finish the edit in hand and start no new step; tick what is done in your checklist; write this file in the standup form, with "## For the next session" at the end: what a new session in your place must know; reply with one notice "ask: handed over: <one line>"; then wait
```

- [ ] **Step 1: failing tests**
  - `0.25.0: the layoff note for a teammate on the team`: first line `CREW LAYOFF for task <t>. This session holds the lead role, as the lead of a team.`; the line `engineer-ben: address "engineer-ben". Send it this notice, unchanged:` followed by the three notice lines; the notice passes `onSendMessage` from the lead to `engineer-ben`; the lines `engineer-ben: laid off` (alone on its line, after a line that names `<dir>/layoffs.md`) and `TaskStop with task_id "engineer-ben"`; the last line starts `Nothing has been changed yet.`
  - `0.25.0: a handed-over reply passes the guard`: from an in-process `engineer-ben` to `team-lead`, `file:` the handoff, `ask: handed over: ...` returns `''`.
  - `0.25.0: a seat that is not open gets no notice`: never spawned: the note has no `[crew] task=` line, has `engineer-ben: not on the team. It gets no notice.` and the line to write; pane gone (member whose pane is not in the tmux list is out of a unit test's reach: assert through `status` rows with a stubbed row state if the code allows, else cover `not spawned` only and ledger it).
  - `0.25.0: the layoff note refuses what cannot be laid off`: no role; an engineer's session; an unknown name (`CREW LAYOFF: "<arg>" is no engineer or QA of task <t>.` and the seats listed); a seat laid off already (names `/crew:rehire <name>`); a passed task. Each ends with `Change nothing` or `Change nothing.` inside it and has no notice.
  - `0.25.0: the layoff note with no name lists the seats`: one line per staffed name with its state, and `Ask the user which one` in it; no notice.
  - `0.25.0: the layoff note in three terminals`: `sessions.md` with an engineer line: `engineer: address "<name> [<id>]". If the session list shows exactly that, send it this notice, unchanged:`, the notice with `file: <dir>/handoff-engineer.md`, passes the guard; the line `engineer: laid off`; `ask the user to close` in it; a `qa` not in `sessions.md`: `qa: not joined. It gets no notice.`; a line that is not a session name: no address printed.
  - `0.25.0: /crew layoff and /crew rehire are named as crew commands` (the `COMMANDS` answer).
- [ ] **Step 2:** run, see them fail.
- [ ] **Step 3:** implement `layoffNote` next to `migrateNote`.
- [ ] **Step 4:** suite `fail 0`.
- [ ] **Step 5:** commit `feat: /crew:layoff gets a note with the handoff notice and the line to write`.

### Task 3: `/crew:rehire`, and a laid-off role that is opened again

**Files:** Modify `crew/hooks/role-hook.js`; Test `crew/hooks/role-hook.test.js`.

**Interfaces:** consumes `laidOff`, `spawnRequest`. Produces `rehireNote(sessionId, argText, env): string`.

- [ ] **Step 1: failing tests**
  - `0.25.0: the rehire note gives the line and a request the gate accepts`: team, `engineer-ben` laid off, `handoff-engineer-ben.md` exists: the note has `engineer-ben: back` alone on a line after one naming `layoffs.md`, then the request with `  Handoff: <dir>/handoff-engineer-ben.md (read it before your checklist)`; the Agent call built from the note's request is denied while the file says laid off and returns `''` after `engineer-ben: back` is appended. Without a handoff file: `It left no handoff file.` and no `Handoff:` line.
  - `0.25.0: the rehire note refuses a seat that is not laid off`: lists who is (`Laid off: qa-quinn`) or `Nobody is laid off on this task.`; no role; another role; a passed task. With no name and exactly one laid-off seat the note is that seat's note.
  - `0.25.0: the rehire note in three terminals`: `Tell the user to open a new terminal in the repo and type: /crew:engineer <t>`; `engineer: back`; the notice `[crew] task=<t> from=lead to=engineer`, `file: <dir>/handoff-engineer.md`, `ask: rehired: read this file first, then carry on from your checklist`; with no handoff file the notice's file is `<dir>/impl-checklist.md` (`test-checklist.md` for QA) and the ask is `ask: rehired: carry on from your checklist`.
  - `0.25.0: a laid-off role that is opened again is told to wait`: three terminals, `engineer: laid off`: the note of `/crew:engineer <t>` has a line starting `LAID OFF: the engineer role was laid off on this task.` with `/crew:rehire engineer` in it; so has that session's `SessionStart` restore note; after `engineer: back` neither has it; the QA's and the lead's notes never have it.
- [ ] **Step 2:** run, see them fail.
- [ ] **Step 3:** implement.
- [ ] **Step 4:** suite `fail 0`.
- [ ] **Step 5:** commit `feat: /crew:rehire gets a note with the line and the spawn request; a laid-off role that is opened again waits`.

### Task 4: Texts and version

**Files:** Create `crew/skills/layoff/SKILL.md`, `crew/skills/rehire/SKILL.md`. Modify `crew/RULES.md`, `crew/skills/engineer/SKILL.md`, `crew/skills/qa/SKILL.md`, `crew/agents/engineer.md`, `crew/agents/qa.md`, `crew/hooks/migrate.js` (`KINDS` gets `'handoff'`), `README.md`, `crew/.claude-plugin/plugin.json`, the spec's status line (`approved by the user on 2026-12-06`). Test `crew/hooks/role-hook.test.js`.

- [ ] **Step 1: failing tests**
  - `0.25.0: the layoff skill sends, waits, writes the line, then stops`: frontmatter `name: layoff`, `disable-model-invocation: true`; `CREW LAYOFF`; `hook did not run`; no question when the seat was named (`/typing\s+the\s+command\s+is\s+the\s+instruction/i`); `a session in a dialog receives no`; `handed over`; the line before the stop (`/before\s+the\s+stop/i`); `TaskStop`; `/crew:rehire`; never does the seat's steps (`/never\s+do\s+its\s+steps/i`).
  - `0.25.0: the rehire skill writes the line first, then spawns once`: frontmatter; `CREW REHIRE`; `/write\s+the\s+line\s+first/i`; `joined`; `unchanged`.
  - `0.25.0: the rules know the layoff`: `^## Layoff$`; `ask: layoff: `; `ask: handed over: `; `## For the next session`; `A \`handed over\` notice is never answered`; `Handoff:`; `unless it is laid off`; `or a layoff`; the files table rows for `layoffs.md` and `handoff-<role>.md`; both role texts and both agent files mention `Handoff:` and `(Layoff, in the rules)`.
  - `0.25.0: migrate renames a handoff file with its teammate`: `handoff-engineer-2.md` becomes `handoff-engineer-ben.md`.
  - `0.25.0: the README says how to lay off and rehire`: table rows `/crew:layoff` and `/crew:rehire`; `## Laying off and rehiring`; the contents entry; `skills/layoff/SKILL.md`, `skills/rehire/SKILL.md` in the file tree; version `0.25.0`.
- [ ] **Step 2:** run, see them fail.
- [ ] **Step 3:** write the texts. Mind the older guard tests on text (no name from before 0.20.0, no "outside the repo").
- [ ] **Step 4:** suite `fail 0`.
- [ ] **Step 5:** commit `feat: the layoff and rehire commands, the Layoff rule, the README section; 0.25.0`.

### Task 5: Live run and ledger

- [ ] **Step 1:** scratch repo, scratch `CREW_HOME`, a Sonnet lead in a private tmux with `--plugin-dir` on a copy of the branch's plugin whose agents run on Sonnet; an approved plan with slow steps (`sleep 100` each); `/crew <task>`-style start via `/crew:continue <task>`.
- [ ] **Step 2:** `/crew:layoff engineer-alex`. Expected: the notice, the `handed over` reply, `handoff-engineer.md` with where it stopped, `engineer-alex: laid off <time>` in `layoffs.md`, `TaskStop`, the board shows `alex laid off`, and across the next wake-ups (QA idle) no spawn of `engineer-alex`.
- [ ] **Step 3:** `/crew:rehire engineer-alex`. Expected: `engineer-alex: back <time>`, one spawn with the `Handoff:` line, the new engineer carries on from the right step.
- [ ] **Step 4:** clean up everything the run made (records, trust entry, project folders, scratch folders, tmux socket). Ledger entry `2026-12-06, 0.25.0` in `docs/workflow-build-ledger.md`. Commit `docs: layoff and rehire, seen live`.
