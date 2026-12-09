# Crew doctor + migrate Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans.

**Goal:** `/crew:doctor` checks the machine and, in a lead, converts the lead's task, copying links as links. `/crew:migrate` is removed.

**Spec:** `docs/superpowers/specs/2026-12-09-crew-doctor-migrate-design.md`

## Global Constraints

- The pause, stop, convert and respawn steps, and `migrate.js --apply`, keep their behaviour.
- A task folder that is itself a link is still refused.
- The version goes to 0.34.0, and the pins move.
- No attribution lines in commits.

## Review Focus

- A relative link `captures -> ../../run2/captures` inside a nested folder must still resolve after the move.
- A link to a path that does not exist (`/dev/pts/23` on another machine): it is copied, not followed, and nothing throws.
- The doctor in a non-lead session or in a session with no role: machine checks only, with no task part and no conversion.
- Settings that are not valid JSON, together with an old task: the task part is still shown.
- A `PASSED` line appears only when nothing is left.

---

### Task 1: links are copied as links

**Files:** `crew/hooks/migrate.js` (`look`, `stage`, `verify`), plus tests.

- [ ] **Write the failing test** `0.34.0: a task with links converts; links keep their text`:
  - Build an old-home task with `change18/qa/S1/captures -> ../../run2/captures`, a real `change18/run2/captures/x.txt`, and an absolute link to a missing path.
  - Check that `migrate.look` does not refuse.
  - Run `apply`. In the new folder, `readlinkSync` gives the same text for both links, and the relative one resolves to `x.txt`.
- [ ] **Run it.** Expected: FAIL, because the link is refused.
- [ ] **Implement:**
  - `look()` no longer refuses on `links()`. Remove `links()` if nothing else uses it.
  - `cpSync` gets `verbatimSymlinks: true`.
  - In `verify`, a source link needs a copy that is a link with an equal `readlinkSync`.
  - Update the tests that expected the link refusal.
- [ ] **Run the suite and commit.**

### Task 2: the doctor takes over migrate

**Files:** `crew/hooks/doctor.js` (`note`), `crew/hooks/role-hook.js` (the migrate route, `migrateNote` and the doctor route, `COMMANDS`, `REMOVED`, the OLD PLACE line), `crew/skills/doctor/SKILL.md`. Delete `crew/skills/migrate/`. Also `RULES.md`, `README.md`, plugin.json, and tests.

**Interfaces:**
- `migrateNote(sessionId, argText, env)` becomes `taskPart(sessionId, env) -> {lines: string[], current: boolean} | null`. It is null when the session is not a lead. Its texts say `/crew:doctor` where they said `/crew:migrate`, and drop the "CREW MIGRATE" heads.
- `doctor.note(sessionId, env)` adds `taskPart` after the machine lines, then a closing `PASSED: the machine and task <t> are current.` (or `PASSED: this machine is current.` when there is no task part) only when no line is `TO SET UP` or `FOR THE USER` and the task is current. Otherwise it ends with `NOT PASSED: …`.

- [ ] **Write the failing tests:**
  - **The doctor in a lead with an old-name task:** the note holds the task part, the pause notices and the `migrate.js --session … --apply` command, with no PASSED.
  - **The doctor in a lead with a current task and good settings:** it ends with `PASSED: the machine and task … are current.`
  - **The doctor with no role:** no `Task` line.
  - **`/crew:migrate`:** no additionalContext. `/crew migrate` (with a space) gives the removed message, pointing to `/crew:doctor`.
  - **The files:** `skills/migrate` is gone. The README, RULES and hook texts never say `/crew:migrate`.
- [ ] **Run them.** Expected: FAIL.
- [ ] **Implement:**
  - **The doctor SKILL** merges both: show the checks; convert the task first (the migrate steps, moved in nearly as they are); then the settings fix; then "run /crew:doctor again until it says PASSED".
  - **Docs:** update RULES and the README.
  - **Tests:** rewrite the 0.24.0 migrate-note tests to go through `/crew:doctor`.
- [ ] **Run the suite and commit.**
