# Crew 0.20.0: Human Names and `lead` Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Teammates are spawned and addressed as `engineer-alex`, `qa-quinn` and so on, and the role `principal-engineer` is named `lead` everywhere.

**Architecture:** One seat table in `crew/hooks/role-hook.js` replaces the numbered names; a `fileKey` helper keeps seat 1 on the plain files. The role rename is a mechanical replace over `crew/` and `README.md`, with two read-side aliases for old tasks.

**Tech Stack:** Node (no dependencies), `node --test`, Claude Code plugin texts in Markdown.

**Spec:** `docs/superpowers/specs/2026-12-04-crew-names-and-lead-design.md`

## Global Constraints

- Seats: engineers `engineer-alex`, `engineer-ben`, `engineer-cara`, `engineer-dan`, `engineer-emma`; QA `qa-quinn`, `qa-tess`. Seat 1 is `engineer-alex` and `qa-quinn`.
- Seat 1 keeps the plain files (`impl-checklist.md`, `test-checklist.md`, `questions-engineer.md`, `questions-qa.md`, `standup-engineer.md`, `standup-qa.md`). Every other name's files carry the full name.
- `engineer-2` to `engineer-5` and `qa-2` stay valid names in code. No rule text, skill, agent text or README mentions them.
- The role is `lead`: command `/crew:lead`, folder `crew/skills/lead`, session title `<task>-lead`, header `from=lead` / `to=lead`. Prose says "the lead". `team-lead` (Claude Code's address) is unchanged.
- The restore-note size tests keep their limits (`< 9500`, `< 9800`, `< 7000`, `< 9000`). Trim wording, never the limit.
- Test command: `node --test crew/hooks/role-hook.test.js`. All 164 existing tests keep passing, edited only where they name the role or a teammate.
- No attribution lines in commit messages. Old docs under `docs/` are not rewritten.
- Text tests match a phrase on one line: after a replace, reflow a wrapped line when its test fails.

## Review Focus

1. An old one-engineer task folder (plain files, no `Engineer:` line) continued on 0.20.0: `engineer-alex` must be the one brought back, and the stage text must read as before. Test in Task 2.
2. A role record written by 0.19.0 with `role: "principal-engineer"` resumed after the update: the restore note must come back, as `lead`. Test in Task 1.
3. A near-miss name (`engineer-alexa`, `engineer-al`, plain `engineer`) is not a teammate name. Test in Task 2.
4. A teammate in its own pane (the hook cannot know its name) reaching for the question dialog: the refusal must still name the right file for seat 1 and for the others. Test in Task 2.
5. An old plan line `Engineer: engineer-2` still staffs `engineer-2` with `impl-checklist-engineer-2.md`. Test in Task 2.

---

### Task 1: The role is `lead`

**Files:**
- Rename: `crew/skills/principal-engineer/` to `crew/skills/lead/` (`git mv`); its frontmatter `name: lead`
- Modify: every file under `crew/` and `README.md` that says "principal"
- Test: `crew/hooks/role-hook.test.js`

**Interfaces:**
- Produces: `ROLES = ['lead', 'engineer', 'qa']`; `readState()` returns `role: 'lead'` for a record that stores `principal-engineer`; `rosterIn()` returns `entries.lead` for a `principal-engineer:` line.

- [ ] **Step 1: Write the failing tests** (new section `// --- the lead role ---`, using the file's existing helpers)

  - `/crew:lead demo` stores `role: 'lead'` and returns `sessionTitle: 'demo-lead'`.
  - `/crew:principal-engineer demo` returns `''` and stores nothing.
  - A record file written by hand as `{ role: 'principal-engineer', task: 'demo', cwd, dir, mode: 'team' }`: `readState` gives `role === 'lead'` and `mode === 'team'`; `SessionStart` with `source: 'resume'` returns a note that includes `holds the lead role`.
  - Three-terminal task whose `sessions.md` has `principal-engineer: demo-principal-engineer [ab12cd34]`: an engineer's notice `[crew] task=demo from=engineer to=lead` addressed to `demo-principal-engineer [ab12cd34]` is allowed (`''`).
  - A notice with `to=principal-engineer` is denied and the reason includes `Roles: lead, engineer, qa`.

- [ ] **Step 2: Run them and see them fail**

Run: `node --test crew/hooks/role-hook.test.js 2>&1 | tail -15`
Expected: the five new tests fail; the 164 old ones pass.

- [ ] **Step 3: Rename**

  1. `git mv crew/skills/principal-engineer crew/skills/lead`.
  2. Replace in every file under `crew/` and in `README.md`, in this order: `principal-engineer` to `lead`; `Principal engineer` to `Lead`; `principal engineer` to `lead`; `Principal` to `Lead`; `principal` to `lead`.
  3. In `role-hook.js`: `readState` maps a stored `principal-engineer` to `lead` before the `ROLES` check; `rosterIn` accepts `lead` and `principal-engineer` at the line start and stores both under `lead`.
  4. Read every line that now says "lead" twice (`grep -n "lead.\{0,40\}lead" -r crew README.md`) and fix the ones that read double, such as "the lead, the team lead" and "the lead of task X and the lead of its agent team". `team-lead` stays wherever it is an address.
  5. Update the five new tests' neighbours: the replace also ran over the test file, so only assertions on reflowed phrases need a hand.

- [ ] **Step 4: Run the tests**

Run: `node --test crew/hooks/role-hook.test.js 2>&1 | tail -8`
Expected: 169 pass, 0 fail.

- [ ] **Step 5: Commit**

```bash
git add -A crew README.md
git commit -m "feat: the principal-engineer role is named lead"
```

### Task 2: Human names in the hook

**Files:**
- Modify: `crew/hooks/role-hook.js` (name table at lines 36-42, `staffed`, `teamBlock`, `standupNote`, `onSendMessage`, `crossTask`, `mateNotice`, `onAgent`, `onAskUser`, `onWrite`)
- Modify: `crew/hooks/continue.js` (`checklist`, `ENGINEER_LINE`, `engineerOf`, `stage`, `block`)
- Test: `crew/hooks/role-hook.test.js`

**Interfaces:**
- Produces, exported from `role-hook.js`:
  - `nameRole(name: string): 'engineer' | 'qa' | null`: the role of one of the seven seat names or the five old numbered names; `null` for anything else, plain `engineer` and `qa` included.
  - `fileKey(name: string): string`: `'engineer'` for `engineer-alex`, `'qa'` for `qa-quinn`, the name itself for every other name.
  - `staffed(dir: string): string[]`: always `engineer-alex` and `qa-quinn`, plus each valid name an `Engineer:` or `QA:` line of `plan.md` gives; order: seat engineers, old numbered engineers, seat QA, `qa-2`.
- `TEAMMATES` stays the role list `['engineer', 'qa']`. `TEAM_NAME` becomes `{ lead: 'team-lead', engineer: 'engineer-alex', qa: 'qa-quinn' }` and is what seat-1 checks use.

- [ ] **Step 1: Rewrite the tests of the "more than one engineer and QA" section and add the new ones**

  In that section and wherever a test spawns, addresses or names a teammate: `engineer` as a team name becomes `engineer-alex`, `qa` becomes `qa-quinn`, `engineer-2` becomes `engineer-ben`, `engineer-3` becomes `engineer-cara`, `qa-2` becomes `qa-tess`. Role values in headers (`from=engineer`) and in three-terminal tests do not change. New assertions:

  ```js
  assert.equal(nameRole('engineer-alex'), 'engineer');
  assert.equal(nameRole('qa-tess'), 'qa');
  assert.equal(nameRole('engineer-2'), 'engineer');
  for (const no of ['engineer', 'qa', 'engineer-al', 'engineer-alexa', 'qa-alex', 'engineer-6']) assert.equal(nameRole(no), null);
  assert.equal(fileKey('engineer-alex'), 'engineer');
  assert.equal(fileKey('qa-quinn'), 'qa');
  assert.equal(fileKey('engineer-ben'), 'engineer-ben');
  assert.equal(fileKey('engineer-2'), 'engineer-2');
  ```

  - `staffed`: no plan gives `['engineer-alex', 'qa-quinn']`; lines `Engineer: engineer-ben` and `QA: qa-tess` give `['engineer-alex', 'engineer-ben', 'qa-quinn', 'qa-tess']`; `Engineer: engineer` and `QA: qa` give the base pair; `Engineer: engineer-2` gives `['engineer-alex', 'engineer-2', 'qa-quinn']`; `QA: engineer-ben` adds nothing.
  - Team note: includes `name "engineer-alex", subagent_type "crew:engineer"`, `Name on the team: engineer-alex`, `Name on the team: qa-quinn` and `engineer-ben`; does not include `engineer-2`.
  - Spawn gate, start approved: `engineer-alex` with its name line passes; without the line it is denied and the reason includes `Name on the team: engineer-alex`; name `engineer` with `crew:engineer` is denied and the reason includes `engineer-alex`; `engineer-ben` with no plan line is denied (`plan.md names no engineer-ben`); with the plan line and the name line it passes; name `engineer-helper` with `subagent_type: 'general-purpose'` returns `''`.
  - Lead's notice `to=engineer`: addressed to `engineer-alex` passes; to `engineer` is denied; to `engineer-ben` not on the team is denied (`is not on the team`).
  - Question dialog: in-process `agent_type: 'engineer-alex'` is denied with `questions-engineer.md`; `engineer-ben` with `questions-engineer-ben.md`; a split-pane engineer (no name known) gets a reason that includes both `questions-engineer.md` and `engineer-alex`.
  - Standup on a team of `engineer-alex`, `engineer-ben`, `qa-quinn`: files `standup-engineer.md`, `standup-engineer-ben.md`, `standup-qa.md`; a team file without `qa-quinn` gives `qa-quinn: not spawned`.
  - Continue: a folder with `plan.md` (approved, no `Engineer:` line) and `impl-checklist.md` without `## Implementation done` gives the same stage text as on 0.19.0 and the note line `engineer-alex: not on the team.`; a plan with parts for `engineer-alex` and `engineer-ben` reads `impl-checklist.md` and `impl-checklist-engineer-ben.md`, and an unfinished `engineer-ben` gets `engineer-ben: not on the team, work open. Spawn it.`; an old plan with `Engineer: engineer-2` reads `impl-checklist-engineer-2.md`.

- [ ] **Step 2: Run them and see them fail**

Run: `node --test crew/hooks/role-hook.test.js 2>&1 | tail -15`
Expected: the renamed and new tests fail; nothing errors at load except the missing `fileKey` export.

- [ ] **Step 3: Implement**

  - One table: seat names per role, old numbered names per role, and `TEAM_ORDER` built from both. `nameRole` is a lookup in it.
  - `staffed`: the name pattern in the line regex becomes `[a-z]+(?:-[a-z0-9]+)?`; the base set is the two seat-1 names.
  - `teamBlock`: both ready-made requests carry the seat-1 name and the prompt line `Name on the team: <name>`; the closing line names the five other seats and says "only when plan.md names it". Trim wording until the size tests pass.
  - `onAgent`: drop the digit-shape refusal; the pairing refusal names the valid names for each type; the name line is required for every crew teammate; the plan check applies to every name but the two seat-1 names.
  - `onSendMessage`, `mateNotice`, `crossTask`, `onWrite`: where a message or check used the plain name, use `TEAM_NAME`.
  - `standupNote`, `onAskUser`: file names through `fileKey`. The split-pane text: ``questions-${mate}.md in the task folder (questions-<your name>.md unless you are ${TEAM_NAME[mate]})``.
  - `continue.js`: `checklist(name)` through `fileKey`; `ENGINEER_LINE` with the widened pattern; the default engineer is `engineer-alex`; in `block`, "numbered" wording becomes "another teammate".

- [ ] **Step 4: Run the tests**

Run: `node --test crew/hooks/role-hook.test.js 2>&1 | tail -8`
Expected: all pass, 0 fail.

- [ ] **Step 5: Commit**

```bash
git add crew/hooks
git commit -m "feat: teammates carry human names; the first pair keeps the plain files"
```

### Task 3: Rules, role texts, README, version

**Files:**
- Modify: `crew/RULES.md` (Team mode, and "More than one engineer or QA"), `crew/skills/crew/SKILL.md`, `crew/skills/lead/SKILL.md`, `crew/skills/engineer/SKILL.md`, `crew/skills/qa/SKILL.md`, `crew/skills/continue/SKILL.md`, `crew/skills/standup/SKILL.md`, `crew/agents/engineer.md`, `crew/agents/qa.md`, `README.md`, `crew/.claude-plugin/plugin.json`
- Modify: `docs/workflow-build-ledger.md`, `docs/superpowers/specs/2026-12-01-workflow-roles-design.md`
- Test: `crew/hooks/role-hook.test.js` (text tests)

**Interfaces:**
- Consumes: the names and file rule of Task 2.

- [ ] **Step 1: Write the failing text tests**

  - `RULES.md` includes `engineer-alex`, `qa-quinn`, `engineer-emma`, `qa-tess`, `impl-checklist-engineer-ben.md`, and the sentence `engineer-alex and qa-quinn keep the plain files`.
  - No file under `crew/` except `hooks/` and no `README.md` line matches `/engineer-[2-5]|qa-2|principal/i`.
  - `agents/engineer.md` and `agents/qa.md` include `Name on the team:`.
  - `plugin.json` version is `0.20.0` (update the existing version assertions).

- [ ] **Step 2: Run them and see them fail**

Run: `node --test crew/hooks/role-hook.test.js 2>&1 | tail -15`

- [ ] **Step 3: Edit the texts**

  - In "More than one engineer or QA": the names list becomes the seat table of the spec; the files table uses `engineer-ben` and `qa-tess` as examples and states the plain-file rule for seat 1; "a numbered teammate" becomes "another teammate" throughout; `qa-2` becomes `qa-tess`, `qa` as the one that runs becomes `qa-quinn`.
  - Team mode and the `/crew` skill: the team is `team-lead`, `engineer-alex`, `qa-quinn`; every spawn request carries the name line.
  - Agent texts: "your name is in the `Name on the team:` line; `engineer-alex` uses the plain files" (and the QA twin).
  - README: the section "More than one engineer and QA" and every example that addresses a teammate.
  - `plugin.json`: version `0.20.0`, description `Role commands for coordinating Claude Code sessions: lead, engineer, QA.`
  - Ledger: a 0.20.0 entry with the rulings of the spec. Roles design: one 0.20.0 bullet.

- [ ] **Step 4: Run the tests**

Run: `node --test crew/hooks/role-hook.test.js 2>&1 | tail -8`
Expected: all pass, 0 fail.

- [ ] **Step 5: Commit**

```bash
git add -A crew README.md docs
git commit -m "docs: rules and role texts use the human names; 0.20.0"
```

### Task 4: Seen live

**Files:**
- Modify: `docs/workflow-build-ledger.md` (the "seen live" lines of the 0.20.0 entry)

- [ ] **Step 1: Run one short team task** in private tmux (`tmux -L wfteam`), with a scratch `CREW_HOME` and a toy repo in the scratchpad, lead on sonnet, teammates spawned with `model: sonnet`, plugin loaded from this checkout. The task has two independent small parts, so that `engineer-ben` is planned.

- [ ] **Step 2: Check and record**

  - The team file and the pane labels show `engineer-alex`, `engineer-ben`, `qa-quinn`.
  - `engineer-alex` writes `impl-checklist.md`; `engineer-ben` writes `impl-checklist-engineer-ben.md`.
  - A notice reaches each name; QA ends with `Verdict: pass`.
  - In a second session: `/crew:continue <task>` takes the `lead` role and its note lists the three names.
  - In a third session: `/crew:lead <other task>` takes the role (three-terminal mode), and the session is titled `<other task>-lead`.

- [ ] **Step 3: Remove the scratch teams and records** (only those whose path contains the scratchpad) and commit the ledger lines.

```bash
git add docs/workflow-build-ledger.md
git commit -m "docs: human names and the lead role seen live"
```
