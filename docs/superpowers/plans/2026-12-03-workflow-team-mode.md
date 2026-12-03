# Workflow Team Mode Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** `/workflow <task>` makes one session the principal of an agent team that spawns the engineer and QA after the user approves the start.

**Architecture:** A branch in the existing hook (`workflow/hooks/role-hook.js`): a team command that stores `mode: 'team'` in the role record, a teammate identity taken from the hook input, a spawn gate on the `Agent` tool, and team-mode variants of the notice check, standup note and restore. Role texts stay single-sourced in `skills/<role>/SKILL.md`; two short agent definitions and one "Team mode" rules section carry the differences.

**Tech Stack:** Node (no dependencies), `node:test`, Claude Code plugin skills, hooks and agent definitions.

**Spec:** `docs/superpowers/specs/2026-12-03-workflow-team-mode-design.md`

## Global Constraints

- The three-terminal paths do not change. The 74 existing tests pass without edits to their assertions.
- Any unexpected error in the hook prints nothing and exits 0.
- Injected hook text stays under 10,000 characters.
- Run tests with `node --test workflow/hooks/role-hook.test.js` (a directory argument fails on Node 26).
- Teammate names are exactly `engineer` and `qa`; the principal's team name is `team-lead`; agent types are `workflow:engineer` and `workflow:qa`.
- Agent teams are on when `CLAUDE_CODE_EXPERIMENTAL_AGENT_TEAMS` is `1` in the hook's environment.
- The team file is `<CLAUDE_CONFIG_DIR or ~/.claude>/teams/session-<first 8 of the lead's session id>/config.json`, `members[].name`.
- No commit or push of the user's repo by any role; plugin version becomes `0.12.0`.
- New tests go after the cleanup tests, pass the flag as `{...env, CLAUDE_CODE_EXPERIMENTAL_AGENT_TEAMS: '1'}`, and use session ids whose first eight characters differ.
- A role text read from its file shows a literal `$ARGUMENTS`: the team note, both spawn prompts and the rules say it means the task, and that "Team mode" wins where the role text differs.

## Probed before the build (Claude Code 2.1.335, 2026-12-03)

- Lead killed (`kill -9`), then `claude --resume`: the team file lists the lead only; a respawn of `engineer` keeps the name `engineer`. The old teammate pane of a killed lead stays open and must be closed by hand.
- A teammate pane closed by hand stays listed in the team file. The lead clears it with `TaskStop {task_id: "engineer"}`; the next spawn is named `engineer` again.
- Plan mode reaches the hook as `permission_mode: "plan"`.
- A line typed in a teammate's pane fires `UserPromptSubmit` with the teammate's `agent_type`.
- In-process teams write the same team file (`members[].name`, `agentType`).

## Review Focus

- A teammate call that carries the principal's session id (in-process) must never be treated as the principal: question dialog, notices, restore.
- A second spawn of a listed `engineer` or `qa` must be refused. After a resume the team file lists the lead only, so the first respawn is allowed and the second refused.
- `/workflow:engineer x` and the other namespaced commands must not be parsed as the team command.
- A role command in a team principal's session must not silently drop `mode: 'team'`.
- With agent teams off, `/workflow <task>` must leave no role record and no task folder.

---

### Task 1: Team command, mode and crossings

**Files:** Modify `workflow/hooks/role-hook.js`; Test `workflow/hooks/role-hook.test.js`

**Interfaces:**
- Produces: `parseTeamCommand(prompt) -> { task: string|null } | null` (matches `/workflow <task>` and `/workflow:workflow <task>` only); role record field `mode: 'team'`; `readState` returns `mode` only when it is `'team'`; `teamNote(state) -> string` (the spawn requests, ready-made).

- [ ] Tests: the team command stores `{role: 'principal-engineer', mode: 'team'}`, names the session `<task>-principal-engineer`, creates the folder, and its note carries `Task folder:`, `Session id:` and both spawn requests with absolute paths of `RULES.md` and `skills/<role>/SKILL.md`; namespaced role commands are not the team command; no task or a bad task gets the no-task note; flag off stores nothing, creates nothing and says how to enable; a role command in a team session and the team command in a three-terminal session are refused and the record is unchanged; the same command again is accepted and keeps the mode.
- [ ] Run: fail. Implement. Run: pass.
- [ ] Commit.

### Task 2: Teammate identity, question block, restore guard

**Interfaces:**
- Produces: `teamRole(input, state) -> 'engineer'|'qa'|null` — `agent_type` `workflow:<role>`; or `agent_id` set, `agent_type` `<role>` and `state.mode === 'team'`.

- [ ] Tests: the question dialog is denied for a split-pane teammate (own session id, no record) and for an in-process teammate (the principal's session id plus `agent_id`), and allowed for the team principal itself; a `SessionStart` with `agent_id` or a teammate `agent_type` restores nothing even when the session id has a principal's record; a workflow command typed in a teammate's pane stores nothing and points at the principal's pane; cleanup offers no delete command to a teammate.
- [ ] Run: fail. Implement. Run: pass. Commit.

### Task 3: Spawn gate

**Files:** also `workflow/hooks/hooks.json` (a second `PreToolUse` entry with matcher `Agent`, so the existing matcher test stays as it is).

- [ ] Tests: in a team principal's session a spawn of `engineer`/`workflow:engineer` is denied before `Start: approved by the user`, in plan mode, when name and type do not pair up, and when the team file already lists that name; allowed otherwise, including when the team file does not exist; other `Agent` calls are untouched; a call that carries an `agent_id` (a teammate's or a subagent's own `Agent` call) and every session that is not a team principal are untouched. The refusal for a listed name says how to clear a dead one: `TaskStop` with `task_id` = the name, then spawn once.
- [ ] Run: fail. Implement. Run: pass. Commit.

### Task 4: Notices and standup in team mode

- [ ] Tests: principal notice to `engineer`/`qa` by name passes without `sessions.md`; wrong address, other task, wrong `from=`, file outside the folder are denied; teammate notice to `team-lead` or the other teammate passes; wrong `from=`, wrong address and a malformed header are denied; plain messages pass; the block on another task's sessions still holds for a team principal; the standup note for a team principal gives the two names, marks a role with no member in the team file "not spawned", and its notices pass the guard.
- [ ] Run: fail. Implement. Run: pass. Commit.

### Task 5: Restore for a team principal

- [ ] Tests: after `resume` and `compact` the note carries the principal's role text, the team block with both spawn requests, and the line about spawning only a missing role; under 9,500 characters with real-length ids.
- [ ] Run: fail. Implement. Run: pass. Commit.

### Task 6: Texts

**Files:** Create `workflow/skills/workflow/SKILL.md`, `workflow/agents/engineer.md`, `workflow/agents/qa.md`; Modify `workflow/RULES.md` (new section "Team mode"), `workflow/skills/standup/SKILL.md` (one paragraph for team mode).

- [ ] Text tests: the skill is named `workflow`, is not model-invocable and points at the note; both agent definitions have `model: opus`, the three addresses, the notice form and "never ask the user"; the rules have `## Team mode` with the addresses, no joining, respawn and the idle-wake line.
- [ ] Run: fail. Write. Run: pass. Commit.

### Task 7: README, version, records

- [ ] README: `/workflow <task>` first, requirements, coming back, the escape to three terminals; `plugin.json` version `0.12.0`; ledger and spec notes.
- [ ] Full test run. Commit.

### Task 8: Prove first (live)

- [ ] The seven items of the spec's "Prove first", driven through tmux; results into `docs/workflow-probe-results.md`.

### Task 9: Final review

- [ ] One fresh reviewer over the whole change with the Review Focus list; fix Critical and Important findings test-first; commit; ask about the push.
