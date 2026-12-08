# /crew:handover Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A team lead types `/crew:handover`; its engineer and QA write handoffs and are stopped, it writes its own handoff and gives the role up, and `/crew:continue` in another session (another account) takes the task with every handoff.

**Architecture:** A hook note (`CREW HANDOVER`, built like `layoffNote`) drives a new skill; a CLI subcommand in `continue.js` turns the lead's role record into a `handed-over` marker that the hooks refuse crew actions for; `continue.js` `block()` reads `handover.md` and points the new lead and each respawned seat at its handoff.

**Tech Stack:** Node.js (no dependencies), `node:test`. Run tests with `node --test crew/hooks/role-hook.test.js` (baseline: 381 pass).

**Spec:** `docs/superpowers/specs/2026-12-08-crew-handover-design.md`

## Global Constraints

- Team mode only. A three-terminal lead, a non-lead, a session with no role: the note refuses and changes nothing.
- File names: lead `handoff-lead.md`; seat `handoff-${fileKey(name)}.md` (same files as layoff); record `handover.md`; all in the task folder.
- `handover.md` lines: first `handed over <date time>`, then one per seat `<name>: handoff` or `<name>: no handoff`; later appended by the new lead: `taken over <date time> by <session id>` and `<name>: spawned <date time>`.
- Teammate notice ask, verbatim: `ask: handover: finish the edit in hand and start no new step; tick what is done in your checklist; write this file in the standup form, with "## For the next session" at the end: what a new session in your place must know; reply with one notice "ask: handed over: <one line>"; then wait`
- Release: `node "<continue.js>" handover-release <session id>` writes `{ "role": "handed-over", "task", "dir", "cwd" }` to the session's record. `readState` keeps returning `null` for it (role not in `ROLES`), so every existing reader sees no role.
- A note stays under 9800 characters with four seats (the cap the existing tests use).
- Hooks never write task files; only the release CLI writes the record.
- Version 0.29.0 in `crew/.claude-plugin/plugin.json`.

## Review Focus

1. The old session types `/crew:continue` while the new lead runs: refused as busy (existing check), the marker stays. Test in Task 1.
2. A `handoff-qa.md` left by an earlier layoff when the handover line says `qa-quinn: no handoff`: never offered. Test in Task 3.
3. A second `/crew:handover` in the same old session: refused (no role) and nothing written. Test in Task 1.
4. A `handover.md` whose first line is not `handed over` (hand-edited, junk, 70 KB): treated as absent. Test in Task 3.
5. The old session uses `TaskStop` for a background task that is not a seat: allowed. Test in Task 1.

---

### Task 1: The release and the handed-over session

**Files:**
- Modify: `crew/hooks/continue.js` (new `handoverRelease`, CLI subcommand, export)
- Modify: `crew/hooks/role-hook.js` (new `handedOver`, `onPrompt` refusal, PreToolUse guard in `handle`, export)
- Modify: `crew/hooks/hooks.json` (PreToolUse matcher `SendMessage|AskUserQuestion` becomes `SendMessage|AskUserQuestion|TaskStop`)
- Test: `crew/hooks/role-hook.test.js` (new section `// --- 0.29.0: /crew:handover ---` at the end; reuse `lo`, `mnote`, `hire`, `whyNot`, `mNew`, `mrepo`, `tenv`)

**Interfaces:**
- Produces: `handoverRelease(sessionId: string, env) -> { task: string } | { refuse: string }` in `continue.js`.
- Produces: `handedOver(sessionId: string, env) -> { task: string, dir: string } | null` in `role-hook.js` (reads the raw record; `null` unless `role === "handed-over"` and `task` passes `TASK_RE`).
- CLI: `node continue.js handover-release <id>` prints `This session handed task <task> over. It holds no crew role now; /crew:continue <task> here takes it back while no other lead runs it.` and exits 0, or `Nothing was changed: <refuse>.` and exits 1.

- [ ] **Step 1: Write the failing tests**

```js
test('0.29.0: handover-release turns a team lead into a handed-over session', () => {
  const id = lo('ho-rel', {}, ['team-lead']);
  assert.deepEqual(handoverRelease(id, tenv), { task: 'ho-rel' });
  assert.equal(readStateT(id), null);               // readState(id, tenv)
  assert.deepEqual(handedOver(id, tenv), { task: 'ho-rel', dir: mNew('ho-rel') });
  assert.match(handoverRelease(id, tenv).refuse, /does not hold the lead role on a team task/);
});
test('0.29.0: handover-release refuses a three-terminal lead and a teammate role', () => { /* lo(..., members, { }) and a qa record: both { refuse } and the record unchanged */ });
test('0.29.0: a handed-over session gets no crew command but /crew:continue', () => {
  // /crew:handover, /crew x, /crew:layoff qa, /crew:engineer x: note starts "CREW: this session handed task ho-cmd over" and the record file is byte-identical after.
  // /crew:continue ho-cmd while another session leads ho-cmd and runs (fake sessions/<pid>.json with process.pid): the existing busy refusal; marker stays.
  // /crew:continue ho-cmd with no other lead: the session is the task's lead again (readState(...).role === 'lead').
});
test('0.29.0: a handed-over session cannot spawn, message or stop a seat', () => {
  // hire(id, { name: 'engineer-alex', subagent_type: 'crew:engineer', prompt: 'x' }) -> deny, reason matches /handed task ho-gate over/
  // hire with subagent_type 'crew:qa' and no name -> deny
  // SendMessage to 'qa-quinn' -> deny; to 'someone-else' -> ''
  // PreToolUse TaskStop { task_id: 'engineer-alex' } -> deny; { task_id: 'b1234' } -> ''
});
```

- [ ] **Step 2: Run them to see them fail**

Run: `node --test --test-name-pattern 0.29.0 crew/hooks/role-hook.test.js`
Expected: FAIL (`handoverRelease is not a function`).

- [ ] **Step 3: Implement**

`handoverRelease`: `readState` must give `role === 'lead' && mode === 'team'`, else `{ refuse: 'this session does not hold the lead role on a team task' }`; write the marker with `fs.writeFileSync(statePath(...))`; write errors give `{ refuse: \`the role record could not be written (${code})\` }`. CLI: extend the `require.main` block to `leave | handover-release`.
`handle`: before the existing PreToolUse dispatch, `const gone = handedOver(input.session_id, env)`; when set and not `input.agent_id`: deny an `Agent` call whose `name` passes `nameRole` or whose `subagent_type` is `crew:engineer|crew:qa`; a `SendMessage` whose `to` passes `nameRole` or is `team-lead`; a `TaskStop` whose `tool_input.task_id` passes `nameRole`. Reason: `This session handed task ${task} over: it spawns, messages and stops no crew teammate. The new lead does that. Tell the user.`
`onPrompt`: right after the PM check, when `handedOver` and the prompt matches `/^\/crew(?=[:\s]|$)/` and not `/^\/crew:continue(?=\s|$)/`: note `CREW: this session handed task ${task} over and holds no crew role. Do nothing for this command. Tell the user to type it in the new lead's terminal, or /crew:continue ${task} here to take the task back while no other lead runs it.`

- [ ] **Step 4: Run them to see them pass, then the whole file**

Run: `node --test crew/hooks/role-hook.test.js`
Expected: all pass (381 + new).

- [ ] **Step 5: Commit**

```bash
git add crew/hooks/continue.js crew/hooks/role-hook.js crew/hooks/hooks.json crew/hooks/role-hook.test.js
git commit -m "feat: handover-release: the lead's record becomes a handed-over marker, and that session touches no seat"
```

### Task 2: `/crew:handover`: the note and the skill

**Files:**
- Create: `crew/skills/handover/SKILL.md`
- Modify: `crew/hooks/role-hook.js` (new `handoverNote`, dispatch in `onPrompt` next to `seatCmd`)
- Test: `crew/hooks/role-hook.test.js`

**Interfaces:**
- Consumes: `seatsOf(state, sessionId, env)`, `fileKey`, `teamMembers`, `pluginFile`, the CLI from Task 1.
- Produces: `handoverNote(sessionId: string, argText: string, env) -> string`, first line `CREW HANDOVER for task <task>. This session holds the lead role, as the lead of a team.`

- [ ] **Step 1: Write the failing tests**

```js
const HANDOVER_ASK = 'ask: handover: finish the edit in hand ... then wait'; // verbatim from Global Constraints
test('0.29.0: the handover note for a team with two seats on it', () => {
  const id = lo('ho-note', {}, ['team-lead', 'engineer-alex', 'qa-quinn']);
  const dir = mNew('ho-note'); const note = mnote(id, '/crew:handover');
  // first line as in Interfaces; notice after 'engineer-alex: address "engineer-alex". Send it this notice, unchanged:' equals
  //   `[crew] task=ho-note from=lead to=engineer\nfile: ${dir}/handoff-engineer.md\n${HANDOVER_ASK}` and passes msend
  // lines include 'Then stop it: TaskStop with task_id "engineer-alex".' and the same for qa-quinn
  // names path.join(dir, 'handoff-lead.md') and path.join(dir, 'handover.md')
  // includes `node "${path.join(<hooks dir>, 'continue.js')}" handover-release ${id}`
  // includes '/crew:continue ho-note'; note.length < 9800; the hook wrote nothing in dir
});
test('0.29.0: a staffed seat not on the team gets no notice and a no-handoff line', () => { /* PLAN2 with engineer-ben, team without it: 'engineer-ben: no handoff' among the handover.md lines, no notice to it */ });
test('0.29.0: the handover note refuses', () => {
  // no role; qa role; three-terminal lead (extra {}); argument 'other-task' -> each starts 'CREW HANDOVER:' and says change nothing
});
test('0.29.0: a passed task hands over with no notices', () => { /* QA verdict passed: every seat 'no handoff', stops for those on the team, lead handoff + release still given */ });
```

- [ ] **Step 2: Run to see them fail**

Run: `node --test --test-name-pattern 0.29.0 crew/hooks/role-hook.test.js` — Expected: FAIL.

- [ ] **Step 3: Implement `handoverNote` and dispatch `/^\/crew:handover(?=\s|$)([\s\S]*)$/`**

Order of the note: header; per seat (staffed, not laid off): on team and task not passed → address + notice; else `<label>: <not on the team | laid off | task passed>. It gets no notice.`; per seat on the team → its TaskStop line, "after its handed over reply, or when the user says to go on without it"; then: write `handoff-lead.md` (`# Handoff: lead on <task>`, standup form, `## For the next lead`: what the user asked and decided that plan.md does not carry yet, open questions to the user, the lead's next step, plan changes in flight); then write `handover.md` with exactly these lines (the seat lines prefilled: `handoff` for a noticed seat, the lead changes it to `no handoff` if it went on without the reply); then the release command once; last line: tell the user to open a terminal in the repo on the new account and type `/crew:continue <task>`, and that this terminal may be closed.

Skill `skills/handover/SKILL.md`: frontmatter `name: handover`, `description: The team lead hands its crew task to a new lead session - teammates write handoffs and are stopped, the lead writes its own and gives the role up.`, `disable-model-invocation: true`. Body follows `skills/layoff/SKILL.md` steps: work only from the `CREW HANDOVER` note (missing → tell the user, stop); refusal → tell and stop; send each notice unchanged, end turn, open no dialog while a reply is owed; on each reply read the file; a silent teammate → tell the user, go on without only on their word; stop each; write `handoff-lead.md`, then `handover.md`; run the release once; report.

- [ ] **Step 4: Run all tests** — `node --test crew/hooks/role-hook.test.js`, all pass.

- [ ] **Step 5: Commit** — `git commit -m "feat: /crew:handover: the note and the skill"`

### Task 3: `/crew:continue` takes the handoffs

**Files:**
- Modify: `crew/hooks/continue.js` (`pendingHandover`, `block()`)
- Modify: `crew/skills/continue/SKILL.md` (step 2: read the `Lead handoff:` file right after the task files; step 5: a seat with a `Spawn request with handoff` uses that request, not the team note's; after each spawn and after reading the lead handoff, append the lines the note gives)
- Test: `crew/hooks/role-hook.test.js`

**Interfaces:**
- Produces: `pendingHandover(dir: string) -> { lead: string|null, seats: Map<string, string> }` (name → handoff path). Rules: read `handover.md` (over 64 KB or unreadable → empty); first line must match `/^handed over\b/` else empty; `lead` is `handoff-lead.md` if it is a file and no line matches `/^taken over\b/`; a seat is in `seats` when a line is exactly `<name>: handoff` for a staffed name, no later line starts `<name>: spawned`, and `handoff-${fileKey(name)}.md` is a file.

- [ ] **Step 1: Write the failing tests**

```js
test('0.29.0: continue after a handover points the lead and each seat at its handoff', () => {
  // task with handover.md 'handed over 2026-12-08 10:00\nengineer-alex: handoff\nqa-quinn: no handoff\n', handoff-lead.md, handoff-engineer.md, handoff-qa.md (stale, from a layoff)
  // a new session's /crew:continue <task> note includes `Lead handoff: ${dir}/handoff-lead.md`
  // includes spawnRequest(state, 'engineer-alex', `${dir}/handoff-engineer.md`) and no 'handoff-qa.md'
  // includes the two lines to append: `taken over <date time> by ${id}` and 'engineer-alex: spawned <date time>'
  // no 'ASK FIRST' line (the old record is a marker)
});
test('0.29.0: handover.md after taken over and spawned offers nothing more', () => { /* lead gone, engineer-alex gone; a held-back seat with handoff and no spawned line still offered */ });
test('0.29.0: a handover.md that does not start with handed over is ignored', () => { /* junk, '', 70 KB */ });
```

- [ ] **Step 2: Run to see them fail.**

- [ ] **Step 3: Implement.** In `block()`, after the per-name lines: when `pending.lead`, a line `Lead handoff: <path> (read it right after the task files, before you tell the user where the task stands; then append to <handover.md>: taken over <date time> by <sessionId>)`; for each name in `pending.seats` that this block would spawn now, a line `<name>: spawn request with handoff, use it in place of the team note's:` + `spawnRequest(readState(sessionId, env) || { task, dir }, name, path)` + `After the spawn append to <handover.md>: <name>: spawned <date time>`.

- [ ] **Step 4: Run all tests, including the existing 0.28.1 four-seat cap test**, all pass.

- [ ] **Step 5: Commit** — `git commit -m "feat: /crew:continue takes the handoffs a /crew:handover left"`

### Task 4: Rules, role texts, README, version

**Files:**
- Modify: `crew/RULES.md` (new `## Handover` after `## Layoff`: the command, the `ask: handover:` notice answered like the layoff steps 1-4 then wait until stopped, `handover.md` format, the old session holds no role)
- Modify: `crew/agents/engineer.md`, `crew/agents/qa.md`, `crew/skills/engineer/SKILL.md`, `crew/skills/qa/SKILL.md` (where `layoff` notice is named: "A `layoff` or `handover` notice ...")
- Modify: `README.md` (table row `/crew:handover`; section "Handing a task to a new lead" in contents and body, after "Laying off and rehiring": the account-switch case, the two commands, what the old terminal can still do)
- Modify: `crew/.claude-plugin/plugin.json` (`0.29.0`)

- [ ] **Step 1:** Make the edits.
- [ ] **Step 2:** `node --test crew/hooks/role-hook.test.js` — all pass (some tests read RULES.md and the skills).
- [ ] **Step 3:** Commit — `git commit -m "docs: /crew:handover in the rules, role texts and README; 0.29.0"`

### Task 5: Live run

- [ ] **Step 1:** In private tmux `crewprobe` (pitfalls in memory: unset `CMUX_*`, `TMUX`; trust dialog Down+Enter; `ANTHROPIC_DEFAULT_OPUS_MODEL=claude-sonnet-5-5`), `--plugin-dir <repo>/crew`, start lead A on a scratch repo, `/crew probe`, small scope, approve, wait until engineer and QA are working.
- [ ] **Step 2:** In A type `/crew:handover`. Expected: both teammates reply `handed over`, are stopped; `handoff-lead.md`, `handoff-engineer.md`, `handoff-qa.md`, `handover.md` exist; A's record is `handed-over`.
- [ ] **Step 3:** In A type `/crew:status`: refused with the handed-over note.
- [ ] **Step 4:** Start session B (same machine), `/crew:continue probe`. Expected: no busy refusal, no ASK FIRST; B reads `handoff-lead.md`; teammates spawned with `Handoff:` lines; `handover.md` gains `taken over` and `spawned` lines; the flow finishes.
- [ ] **Step 5:** Write the results into `docs/workflow-probe-results.md` (new section `/crew:handover, live`), clean up scratch records, commit.
