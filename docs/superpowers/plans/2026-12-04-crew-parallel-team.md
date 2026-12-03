# Crew Parallel Team Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A crew in team mode can have up to 5 engineers and 2 QA, sized by the principal in `plan.md`, with plan changes that name their engineer.

**Architecture:** The team is a fact in `plan.md` (`Engineer:` and `QA:` lines in `## Part` and `## Change` sections). The hook learns two things: which names are teammates (`nameRole`) and which names the plan staffs (`staffed`). Every guard that today compares against `engineer` or `qa` goes through those two. Each teammate keeps today's file form in files that carry its name; only `qa` runs tests and writes the one `qa-report.md`.

**Tech Stack:** Node.js (built-ins only, `node:test`), Markdown skills and agent definitions of a Claude Code plugin.

**Spec:** `docs/superpowers/specs/2026-12-03-crew-parallel-team-design.md`

## Global Constraints

- Names, exactly: `engineer`, `engineer-2`, `engineer-3`, `engineer-4`, `engineer-5`, `qa`, `qa-2`. Agent types stay `crew:engineer` and `crew:qa`.
- A plan with no parts behaves exactly as 0.18.0. The 144 existing tests pass with no edit other than the version string `0.18.0` → `0.19.0` (four tests).
- Team mode only. The three-terminal code paths (`sessions.md`, role commands) are not touched.
- Injected hook text stays under 10,000 characters; the restore note keeps its 9,800 guard, and the existing size tests (9,800; 9,500 with the PANES line) must pass.
- Notice headers keep roles (`from=engineer to=qa`); the address is the team name.
- New engineer after the start: the principal decides and tells the user; it does not ask first (user's decision, 2026-12-03).
- Only `qa` runs tests and writes `qa-report.md`. `qa-2` has no report file.
- No new dependency. No commit attribution lines. Nothing is pushed or merged without asking the user.
- Test session ids: the first 8 characters must be new; use the `99999991…` to `99999999…` range.

## Review Focus

1. A staffing line with trailing text (`Engineer: engineer-2 (new, engineer is busy)`) or a CRLF ending still staffs `engineer-2`; `Engineer: engineer-22` and `QA: engineer-2` staff nobody. → Task 2.
2. A numbered teammate that died stays in the team file: a second spawn under its name is refused with the stop-first advice, as for `engineer`. → Task 2.
3. The lead sends a notice to `engineer-2` after a resume, when no team file exists: refused, and the reason says to spawn it. → Task 3.
4. `/crew:continue` on a plan whose part names `engineer-2` while `impl-checklist-engineer-2.md` does not exist: the stage text says `no impl-checklist-engineer-2.md` and `engineer-2` counts as having open work. → Task 4.
5. An in-process agent named `engineer-2` inside a session whose record is not team mode is not a teammate: it gets no teammate rights. → Task 1.

---

### Task 1: Names, and the in-process numbered teammate

**Files:**
- Modify: `crew/hooks/role-hook.js` (`teamRole`, near line 58; `onAskUser`; exports)
- Test: `crew/hooks/role-hook.test.js` (append a section `// --- more than one engineer and QA`)

**Interfaces:**
- Produces: `nameRole(name: unknown): 'engineer' | 'qa' | null` — the role of one of the seven names, else `null`. Exported.
- Produces: `teamRole(input, state)` — unchanged signature; in-process it now returns `nameRole(input.agent_type)` when `state.mode === 'team'`.
- Produces: `mateName(input, state): string | null` — the teammate's name when the hook knows it (in-process), else `null`.

- [ ] **Step 1: Write the failing tests**

Test helpers for the whole section:

```js
const { nameRole, staffed } = require('./role-hook.js');
const mateInAs = (name) => ({ session_id: TP, agent_id: `a${name}-0123456789abcdef`, agent_type: name });
```

```js
test('nameRole knows the seven names and nothing else', () => {
  assert.deepEqual(['engineer', 'engineer-2', 'engineer-5', 'qa', 'qa-2'].map(nameRole), ['engineer', 'engineer', 'engineer', 'qa', 'qa']);
  for (const n of ['engineer-1', 'engineer-6', 'engineer-22', 'qa-3', 'qa-1', 'team-lead', 'Engineer', '', null, 7]) assert.equal(nameRole(n), null, String(n));
});

test('an in-process engineer-2 is an engineer, never the principal', () => {
  // the principal's write gate does not apply to it
  assert.equal(pre('Edit', mateInAs('engineer-2'), { file_path: path.join(trepo, 'src', 'a.js'), old_string: 'a', new_string: 'b' }), '');
  // the question dialog is blocked, and the reason names its own question file
  denied(pre('AskUserQuestion', mateInAs('engineer-2'), { questions: [] }), /questions-engineer-2\.md/);
  denied(pre('AskUserQuestion', mateInAs('qa-2'), { questions: [] }), /questions-qa-2\.md/);
  // it cannot spawn
  denied(pre('Agent', mateInAs('engineer-2'), { name: 'engineer-3', subagent_type: 'crew:engineer', prompt: 'x' }), /Only the principal spawns/);
});

test('an agent named engineer-2 outside a team is no teammate', () => {
  join('99999991-aaaa-4bbb-8ccc-000000000009', 'principal-engineer', 'solo');
  const who = { session_id: '99999991-aaaa-4bbb-8ccc-000000000009', agent_id: 'aengineer-2-0123456789abcdef', agent_type: 'engineer-2' };
  // three-terminal principal: its subagent is still held by the principal's write gate
  denied(handle({ hook_event_name: 'PreToolUse', tool_name: 'Edit', cwd: repo, tool_input: { file_path: path.join(repo, 'a.js'), old_string: 'a', new_string: 'b' }, ...who }, env), /only in the task folder/);
});
```

- [ ] **Step 2: Run them and see them fail**

Run: `node --test crew/hooks/role-hook.test.js 2>&1 | grep -E "^. (tests|pass|fail) |not ok"`
Expected: the three new tests fail (`nameRole is not a function`), 144 pass.

- [ ] **Step 3: Implement**

`nameRole` is one regular expression over the seven names. `teamRole`'s in-process branch uses it. `mateName` returns `input.agent_type` when `input.agent_id` is set and `teamRole` gave a role. `onAskUser` builds the file name from `mateName(...) || mate`. Export `nameRole`.

- [ ] **Step 4: Run all tests**

Expected: 147 pass, 0 fail.

- [ ] **Step 5: Commit**

`git commit -m "feat: an in-process numbered teammate is an engineer or QA, never the principal"`

---

### Task 2: Staffing from plan.md, and the spawn gate

**Files:**
- Modify: `crew/hooks/role-hook.js` (`teamBlock`, `onAgent`, exports)
- Test: `crew/hooks/role-hook.test.js`

**Interfaces:**
- Consumes: `nameRole`.
- Produces: `staffed(dir: string): string[]` — always `engineer` and `qa`, plus every numbered name that a line of `<dir>/plan.md` carries as `Engineer: <name>` (engineer names only) or `QA: <name>` (QA names only), at line start, the name followed by a non-word character or the line end. Order: `engineer`, `engineer-2` … `engineer-5`, `qa`, `qa-2`. Missing `plan.md`: `['engineer', 'qa']`. Exported.

- [ ] **Step 1: Write the failing tests**

Uses the existing `spawn(name, type, extra, who)` helper (prompt `'x'`), `teamFile(names)`, `tdir()`. Add:

```js
const planWith = (body) => fs.writeFileSync(path.join(tdir(), 'plan.md'), `${APPROVED}\n${body}`);
const spawnAs = (name, type, prompt = `Name on the team: ${name}\nrest`) => pre('Agent', lead, { name, subagent_type: type, prompt });
```

```js
test('staffed reads the Engineer: and QA: lines of plan.md', () => {
  planWith('## Part 1: a\nEngineer: engineer\nQA: qa\n## Part 2: b\nEngineer: engineer-2 (new, engineer is busy)\r\nQA: qa-2\n## Change 1 (user, 2026-12-04)\nEngineer: engineer-4\nQA: not needed (a run)\n');
  assert.deepEqual(staffed(tdir()), ['engineer', 'engineer-2', 'engineer-4', 'qa', 'qa-2']);
  planWith('Engineer: engineer-22\nQA: engineer-3\nEngineer: qa-2\n  Engineer: engineer-5\nengineer-2 does part 2\n');
  assert.deepEqual(staffed(tdir()), ['engineer', 'qa']);
  assert.deepEqual(staffed(path.join(tdir(), 'nowhere')), ['engineer', 'qa']);
});

test('the spawn gate takes a numbered teammate only when the plan names it', () => {
  teamFile([]);
  planWith('## Part 1: a\nEngineer: engineer\nQA: qa\n');
  denied(spawnAs('engineer-2', 'crew:engineer'), /plan\.md names no engineer-2/);
  planWith('## Part 1: a\nEngineer: engineer\nQA: qa\n## Part 2: b\nEngineer: engineer-2\nQA: qa-2\n');
  assert.equal(spawnAs('engineer-2', 'crew:engineer'), '');
  assert.equal(spawnAs('qa-2', 'crew:qa'), '');
  denied(spawnAs('engineer-2', 'crew:qa'), /pairs name "engineer-2"/);
  denied(spawnAs('engineer-2', 'crew:engineer', 'no name line'), /Name on the team: engineer-2/);
  denied(spawnAs('engineer-6', 'crew:engineer'), /at most 5 engineers and 2 QA/);
  denied(spawnAs('qa-3', 'crew:qa'), /at most 5 engineers and 2 QA/);
  // the plain names still need no name line
  assert.equal(spawn('engineer', 'crew:engineer'), '');
});

test('a numbered teammate already on the team is not spawned twice', () => {
  planWith('## Part 2: b\nEngineer: engineer-2\nQA: qa\n');
  teamFile(['engineer', 'engineer-2']);
  denied(spawnAs('engineer-2', 'crew:engineer'), /already on the team[\s\S]*TaskStop with task_id "engineer-2"/);
  teamFile([]);
});

test('the team note carries the rule for a numbered teammate and stays under the cap', () => {
  const note = ctx(tprompt('/crew tango')).additionalContext;
  assert.match(note, /engineer-2 to engineer-5, qa-2/);
  assert.match(note, /Name on the team: <name>/);
  assert.ok(note.length < 9800, `${note.length}`);
});
```

- [ ] **Step 2: Run them and see them fail**

Expected: four new tests fail; the earlier 147 pass.

- [ ] **Step 3: Implement**

`staffed` as specified. In `onAgent`: `byName` is `call.name` when `nameRole(call.name)`; a name of the shape `engineer-<digits>` or `qa-<digits>` outside the seven is refused with a reason containing `at most 5 engineers and 2 QA`; the pairing check compares `nameRole(call.name)` with the type's role; after the plan-mode check, a numbered name must be in `staffed(state.dir)` (reason contains `plan.md names no <name>` and says which line to write) and its prompt must contain the line `Name on the team: <name>`. In `teamBlock`, after the two requests, add exactly:

```
A numbered teammate (engineer-2 to engineer-5, qa-2) exists only when plan.md names it on an "Engineer:" or "QA:" line ("More than one engineer or QA", in the rules). Spawn it with the same request, its name in place of "engineer" or "qa" as the name, and this line added to the prompt: Name on the team: <name>
```

Export `staffed`.

- [ ] **Step 4: Run all tests**

Expected: 151 pass, 0 fail. If a size test fails, shorten the added sentence, not the tests.

- [ ] **Step 5: Commit**

`git commit -m "feat: the spawn gate takes up to five engineers and two QA, and only those the plan names"`

---

### Task 3: Notices and standup by name

**Files:**
- Modify: `crew/hooks/role-hook.js` (`onSendMessage` team branch, `mateNotice`, `crossTask`, `standupNote` team branch)
- Test: `crew/hooks/role-hook.test.js`

**Interfaces:**
- Consumes: `nameRole`, `teamMembers`, existing helpers `tsend(who, to, message)`, `tnotice(from, to, file, task)`.

- [ ] **Step 1: Write the failing tests**

```js
test('the lead addresses a numbered teammate by its name, when it is on the team', () => {
  teamFile(['engineer', 'engineer-2', 'qa']);
  assert.equal(tsend(lead, 'engineer-2', tnotice('principal-engineer', 'engineer')), '');
  denied(tsend(lead, 'qa-2', tnotice('principal-engineer', 'qa')), /qa-2 is not on the team[\s\S]*spawn/);
  denied(tsend(lead, 'engineer-2', tnotice('principal-engineer', 'qa')), /addressed as/);
  fs.rmSync(path.dirname(path.join(tenv.CLAUDE_CONFIG_DIR, 'teams', `session-${TP.slice(0, 8)}`, 'config.json')), { recursive: true, force: true });
  denied(tsend(lead, 'engineer-2', tnotice('principal-engineer', 'engineer')), /engineer-2 is not on the team[\s\S]*spawn/);
  assert.equal(tsend(lead, 'engineer', tnotice('principal-engineer', 'engineer')), '');
});

test('a teammate sends to team-lead or to a name of the other role', () => {
  for (const who of [mateSplit('engineer'), mateInAs('engineer-2')]) {
    assert.equal(tsend(who, 'qa-2', tnotice('engineer', 'qa')), '');
    assert.equal(tsend(who, 'team-lead', tnotice('engineer', 'principal-engineer')), '');
    denied(tsend(who, 'engineer-2', tnotice('engineer', 'engineer')), /not to yourself[\s\S]*team-lead/);
    denied(tsend(who, 'qa-3', tnotice('engineer', 'qa')), /addressed as/);
  }
  assert.equal(tsend(mateInAs('qa-2'), 'engineer-3', tnotice('qa', 'engineer')), '');
  // a plain message between teammates of one team is never another task's
  assert.equal(tsend(mateInAs('qa-2'), 'engineer-3', 'which file do you mean?'), '');
});

test('the standup asks every teammate on the team, each with its own file', () => {
  teamFile(['engineer', 'engineer-3', 'qa-2']);
  const note = ctx(tprompt('/crew:standup')).additionalContext;
  assert.match(note, /engineer-3: address "engineer-3"[\s\S]*to=engineer\nfile: .*standup-engineer-3\.md/);
  assert.match(note, /qa-2: address "qa-2"[\s\S]*to=qa\nfile: .*standup-qa-2\.md/);
  assert.match(note, /qa: not spawned/);
  assert.doesNotMatch(note, /engineer-2/);
  teamFile([]);
});
```

- [ ] **Step 2: Run them and see them fail**

- [ ] **Step 3: Implement**

Lead branch: the address must be a name whose `nameRole` is the header's `to=` role; a numbered name must also be in `teamMembers(...)`, else the reason says `<name> is not on the team` and to spawn it as the plan names it. `mateNotice`: the address is `team-lead` for the principal, otherwise any name whose role is the target role; the same-role refusal keeps its first sentence and adds that what crosses two engineers goes to `team-lead`. `crossTask`: a team's own names are `team-lead` and every name `nameRole` knows. `standupNote` (team): `engineer` and `qa` as today, plus one block per numbered member, in `staffed` order; the header's `to=` is the role, the file is `standup-<name>.md`.

- [ ] **Step 4: Run all tests** — Expected: 154 pass, 0 fail.

- [ ] **Step 5: Commit**

`git commit -m "feat: notices and the standup reach numbered teammates by name"`

---

### Task 4: `/crew:continue` with several engineers

**Files:**
- Modify: `crew/hooks/continue.js` (`stage`, `otherPrincipals`, `block`)
- Test: `crew/hooks/role-hook.test.js`

**Interfaces:**
- Consumes: `nameRole`, `staffed` from `role-hook.js`; test helpers `task(name, files)`, `rdir`, `rnote`, `APPROVED`.
- Produces: `stage(dir)` returns `{ approved, passed, text, busy }`; `busy: string[]` is the engineers with open work: an engineer that owns a part (an `Engineer:` line inside a `## Part` section; no parts at all: `engineer`) whose checklist lacks `## Implementation done`, and the engineer of every open change (its `Engineer:` line; none: `engineer`).

- [ ] **Step 1: Write the failing tests**

```js
const { stage } = require('./continue.js');
const PARTS = '## Part 1: a\nEngineer: engineer\nQA: qa\nFiles: a.js\n## Part 2: b\nEngineer: engineer-2\nQA: qa-2\nFiles: b.js\n';

test('stage reads every staffed engineer checklist', () => {
  task('par1', { 'plan.md': APPROVED + PARTS, 'impl-checklist.md': 'x\n## Review 1 by principal-engineer\nVerdict: approved\n## Implementation done\n' });
  const s = stage(rdir('par1'));
  assert.match(s.text, /impl-checklist approved, implementation done; no impl-checklist-engineer-2\.md/);
  assert.deepEqual(s.busy, ['engineer-2']);
  assert.equal(s.passed, false);
});

test('a change is looked up in its own engineer checklist, and a change-only engineer is never waited on for "Implementation done"', () => {
  task('par2', {
    'plan.md': `${APPROVED}## Change 1 (user, 2026-12-04)\nEngineer: engineer-3\nQA: qa\nwhat\n`,
    'impl-checklist.md': 'x\n## Review 1 by principal-engineer\nVerdict: approved\n## Implementation done\n',
    'impl-checklist-engineer-3.md': '## Change 1\n- [x] step\n## Review 1 by principal-engineer (Change 1)\nVerdict: approved\n',
    'qa-report.md': 'Verdict: pass\n',
  });
  let s = stage(rdir('par2'));
  assert.match(s.text, /change 1 open: steps approved/);
  assert.deepEqual(s.busy, ['engineer-3']);
  fs.appendFileSync(path.join(rdir('par2'), 'impl-checklist-engineer-3.md'), '## Change 1 done\nran\n');
  fs.appendFileSync(path.join(rdir('par2'), 'qa-report.md'), 'Change 1: pass\n');
  s = stage(rdir('par2'));
  assert.deepEqual(s.busy, []);
  assert.equal(s.passed, true);
});

test('a plan with no parts reads exactly as before', () => {
  task('par3', { 'plan.md': APPROVED, 'impl-checklist.md': 'x\n' });
  assert.equal(stage(rdir('par3')).text, 'start approved; impl-checklist not reviewed; no test-checklist.md; no qa-report.md');
});

test('continue names every staffed teammate, and brings back only engineers with open work', () => {
  task('par4', {
    'plan.md': APPROVED + PARTS + '## Part 3: c\nEngineer: engineer-3\nQA: qa\nFiles: c.js\n',
    'impl-checklist-engineer-3.md': 'x\n## Review 1 by principal-engineer\nVerdict: approved\n## Implementation done\n',
  });
  const note = rnote('/crew:continue par4', '99999994-aaaa-4bbb-8ccc-000000000009');
  assert.match(note, /engineer: not on the team\./);
  assert.match(note, /engineer-2: not on the team, work open\. Spawn it/);
  assert.match(note, /engineer-3: not on the team, all its work done\. Do not spawn it until something comes back to it/);
  assert.match(note, /qa-2: not on the team\./);
  assert.ok(note.length < 10000, `${note.length}`);
});
```

Before step 2, check that the last test's exact stage text for `par3` matches what 0.18.0 prints (run `stage` on such a folder on `main`); if it differs, the test takes 0.18.0's text.

- [ ] **Step 2: Run them and see them fail**

- [ ] **Step 3: Implement**

`stage`: one text entry per part-owning engineer, in `staffed` order, worded as today with the file's base name (`impl-checklist`, `impl-checklist-engineer-2`); change markers and change reviews are searched in the concatenation of the staffed engineers' checklists; the QA lines are read as today. `block`: one line per name of `staffed(dir)`; plain names keep today's sentences; a numbered engineer not on the team gets `work open. Spawn it` or `all its work done. Do not spawn it until something comes back to it`, from `busy`; the closing sentence, only when a numbered name is staffed, adds that numbered teammates are spawned with the rule from the team note. `otherPrincipals` filters team names with `nameRole`.

- [ ] **Step 4: Run all tests** — Expected: 158 pass, 0 fail.

- [ ] **Step 5: Commit**

`git commit -m "feat: /crew:continue reads a task with several engineers and brings back those with open work"`

---

### Task 5: The texts, and 0.19.0

**Files:**
- Modify: `crew/RULES.md`, `crew/skills/crew/SKILL.md`, `crew/skills/principal-engineer/SKILL.md`, `crew/skills/engineer/SKILL.md`, `crew/skills/qa/SKILL.md`, `crew/skills/continue/SKILL.md`, `crew/agents/engineer.md`, `crew/agents/qa.md`, `README.md`, `crew/.claude-plugin/plugin.json`, `docs/workflow-build-ledger.md`, `docs/superpowers/specs/2026-12-01-workflow-roles-design.md`
- Test: `crew/hooks/role-hook.test.js`

- [ ] **Step 1: Write the failing text tests**

```js
test('the rules, the role texts and the agent definitions carry the parallel team', () => {
  const rules = readPlugin('RULES.md');
  const section = rules.slice(rules.indexOf('## More than one engineer or QA'));
  assert.ok(rules.includes('## More than one engineer or QA'));
  for (const phrase of ['`engineer-2`', '`qa-2`', '## Part <n>: <title>', 'Engineer: <name>', 'Files:', 'impl-checklist-engineer-<k>.md',
    'test-checklist-qa-2.md', 'Name on the team: <name>', 'at most 5', 'at rest', 'Only `qa` runs', 'Wait, or a new engineer', 'tells the user'])
    assert.ok(section.includes(phrase), phrase);
  assert.ok(!rules.includes('Changes are numbered from 1 and done in that order.'));
  assert.match(rules, /each engineer does its own changes in number order/i);
  assert.match(readPlugin('skills', 'principal-engineer', 'SKILL.md'), /More than one engineer or QA/);
  assert.match(readPlugin('skills', 'crew', 'SKILL.md'), /how many engineers can work at the same time/);
  for (const role of ['engineer', 'qa']) {
    assert.match(readPlugin('skills', role, 'SKILL.md'), /Name on the team/);
    assert.match(readPlugin('agents', `${role}.md`), /Name on the team/);
    assert.doesNotMatch(readPlugin('agents', `${role}.md`), /Three addresses and no others/);
  }
  assert.match(readPlugin('agents', 'qa.md'), /qa-2[\s\S]*runs nothing/);
  assert.equal(JSON.parse(readPlugin('.claude-plugin', 'plugin.json')).version, '0.19.0');
});
```

- [ ] **Step 2: Run it and see it fail**

- [ ] **Step 3: Write the texts**

`RULES.md`: a last section `## More than one engineer or QA` (team mode only; it wins over other sections for a task whose plan has parts) with these subsections, each taken from the spec's section of the same content: names; files per teammate; parts in `plan.md`; sizing the team; spawning (`Name on the team: <name>`); what differs in the flow (own files only, tell `team-lead`, `qa-2` writes and `qa` runs, at rest); plan changes (`Engineer:` and `QA:` lines); "Wait, or a new engineer" with its four rules and "the principal tells the user the decision and its reason, and the user can overrule it"; addresses. In "Plan changes" step 2, replace "Changes are numbered from 1 and done in that order." with "Changes are numbered from 1. Each engineer does its own changes in number order." In "Team mode", the address bullet says the three names are the whole team unless the plan has parts.

`principal-engineer/SKILL.md`: one line under "What you do": a team task may have several engineers and a second QA; sizing and wait-or-spawn are in "More than one engineer or QA", in the rules. Nothing else is added there (size tests).

`crew/SKILL.md`: under "You start alone", while planning the principal estimates how many engineers can work at the same time and writes the parts into `plan.md`; under "The start", it spawns every name the parts carry; under "Addresses", the numbered names.

`engineer/SKILL.md`, `qa/SKILL.md`: a short section "On a team with several engineers or QA": your spawn message has a line `Name on the team: <name>`; your files carry that name; you change only your parts' files; (QA) `qa-2` writes cases and tests and runs nothing, `qa` runs everything when the tree is at rest.

`agents/engineer.md`, `agents/qa.md`: the "Three addresses" bullet becomes: `team-lead` is the principal; engineers are `engineer` to `engineer-5`, QA `qa` and `qa-2`; your own name is on the `Name on the team:` line of your spawn message (no such line: `engineer` or `qa`), and your files carry it; if you no longer know it, ask `team-lead`. Add the own-files and at-rest bullets.

`continue/SKILL.md`: the lines `work open` and `all its work done` in the note decide who is spawned.

`README.md`: a section "More than one engineer and QA" (what the principal does, the plan lines, the caps, what is and is not enforced, the cost), and the limits list. `plugin.json`: `0.19.0`. The four version assertions in the test file: `0.19.0`. Ledger entry and one spec bullet for 0.19.0.

- [ ] **Step 4: Run all tests** — Expected: 159 pass, 0 fail (size tests included).

- [ ] **Step 5: Commit**

`git commit -m "feat: a crew can have up to five engineers and two QA (0.19.0)"`

---

### Task 6: Live check

**Files:** none in the repo, except the ledger entry with what was seen.

- [ ] **Step 1:** In the private tmux server (`-L wfteam`, scratch `CREW_HOME`, toy repo, lead on sonnet, `--plugin-dir crew`), start `/crew duo` and ask for two independent functions in two new files with tests. Expected in `plan.md`: two `## Part` sections with `Engineer: engineer` and `Engineer: engineer-2`, one QA; the principal tells the split when asking for the start.
- [ ] **Step 2:** Approve the start. Expected: three teammates spawn (`engineer`, `engineer-2`, `qa`), `impl-checklist.md` and `impl-checklist-engineer-2.md` appear, each engineer touches only its file, `qa` runs after both carry `## Implementation done`, `qa-report.md` says `Verdict: pass`.
- [ ] **Step 3:** While one engineer is still open, ask the principal for a third, independent function. Expected: it says who takes it and why, records `## Change 1` with an `Engineer:` line, and spawns a new engineer only if the plan names it.
- [ ] **Step 4:** Remove the probe's teams and role records (only those whose path contains the scratchpad); write what was seen, and what was not, into the ledger; commit.
