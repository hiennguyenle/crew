# Crew 1.8.1: Start and Close Gates Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** On Claude Code the plugin writes the start approval after the user picks "Start" in a question dialog, a task is not closed while a clean-up file is owed, and the README says what is true.

**Architecture:** A new small module `crew/hooks/start.js` holds the start question and its three checks; `role-hook.js` calls it from the three places it already handles (`AskUserQuestion` before, the lead's write of `plan.md`, and a new `PostToolUse` branch). The close is one more condition in `closedIn` (`continue.js`), which every reader of "closed" already goes through.

**Tech Stack:** Node.js built-ins only (`node:fs`, `node:path`, `node:test`, `node:assert`). No dependency is added.

**Spec:** `docs/superpowers/specs/2026-12-24-crew-gate-holes-design.md`

## Global Constraints

- No file under `crew/codex/` changes except a test fixture that closes a task by hand. The Codex edition reads the same `closedIn`; its own close guard already requires the clean-up (`codex/guards.js:113`).
- The start question is exactly `Start Crew task <task>?`. The approving labels are exactly `Start` and `Start (Recommended)`. The other option is `Not yet`.
- The approval line is exactly `Start: approved by the user`; the line it replaces is exactly `Start: not approved`.
- The clean-up counts for a `done.md` whose mtime is on or after `Date.UTC(2026, 11, 24)`.
- Version `1.8.1` in `crew/.claude-plugin/plugin.json` and `crew/.codex-plugin/plugin.json`.
- Whole suite, never a name-pattern subset of `role-hook.test.js` (its tests share state in file order): `node --test crew/hooks/*.test.js crew/codex/*.test.js`. It has 605 tests before this plan.
- Commits carry no attribution lines. Nothing is pushed in this plan.

## Review Focus

1. The user picks "Type something else" and types `Start tomorrow`: no approval is written. (Task 1, Step 1)
2. The lead's dialog has a start question for another task name, or without a `Start` option: it is refused before it opens, so a click of the user is never lost. (Task 1, Step 1)
3. A subagent of the lead (`agent_id` set) asks or answers a start question: nothing is written. (Task 1, Step 1)
4. `plan.md` loses its goal between the dialog opening and the answer: nothing is written and the note says why. (Task 1, Step 1)
5. A task closed before 2026-12-24 without clean-up files stays closed. (Task 2, Step 1)

---

### Task 1: The plugin writes the start approval

**Files:**
- Create: `crew/hooks/start.js`
- Modify: `crew/hooks/role-hook.js` (`onAskUser` near line 1772, `onWrite` near line 1884, the `PostToolUse` line of `handle` near line 2098, the refusal text near line 1711, the team note near line 725)
- Modify: `crew/hooks/hooks.json` (`PostToolUse` matcher)
- Modify: `crew/hooks/goal.js` (the last clause of the start refusal in `refusal`)
- Modify: `crew/skills/crew/SKILL.md` ("The start"), `crew/skills/lead/SKILL.md` (lines 84-87), `crew/RULES.md` (flow step 1, lines 147-152)
- Test: `crew/hooks/goal.test.js`, `crew/hooks/role-hook.test.js:1662`

**Interfaces:**
- Produces, all in `crew/hooks/start.js`:
  - `question(task: string): string` returns `'Start Crew task ' + task + '?'`.
  - `before(input, state): string` returns why the lead's dialog is refused, or `''`. `state` is the lead's record (`task`, `dir`, `unnamed`).
  - `after(input, state): string` writes the approval when the user picked it and returns the note for the lead; returns `''` when the dialog had no start question or the answer was not an approving label; returns a note starting `CREW START: not written` when the conditions no longer hold.
  - `ownWrite(before: string|null, after: string, task: string): string` returns why the lead's write of `plan.md` is refused, or `''`.
- Consumes: `goal.startRefusal(dir)`, `continue.read(dir, 'plan.md')`, and in `role-hook.js` the existing `deny(reason)`, `output(event, text)`, `readState`, `teamRole`, `written(call, before)`.

- [ ] **Step 1: Write the failing tests** in `crew/hooks/goal.test.js`. Replace the test `the start is not approved without a goal and a finish line; a task that runs already is not held` with the two below, and add the helpers after `lead`.

```js
const NOT = (plan) => plan.replace('approved by the user', 'not approved');
const Q = 'Start Crew task weather?';
const OPTS = [{ label: 'Start (Recommended)' }, { label: 'Not yet' }];
const ask = (l, questions, more = {}) => (l.send('PreToolUse', { tool_name: 'AskUserQuestion', tool_input: { questions }, ...more }).hookSpecificOutput || {}).permissionDecisionReason || '';
const answer = (l, answers, more = {}) =>
  (l.send('PostToolUse', { tool_name: 'AskUserQuestion', tool_input: { questions: Object.keys(answers).map((question) => ({ question, options: OPTS })) }, tool_response: { answers }, ...more }).hookSpecificOutput || {}).additionalContext || '';
const first = (l) => fs.readFileSync(path.join(l.dir, 'plan.md'), 'utf8').split('\n')[0];

test('the start: the plugin writes the approval after the user picks Start, and the lead cannot write it', () => {
  const l = lead(NOT(GOAL));
  const approve = { old_string: 'Start: not approved', new_string: 'Start: approved by the user' };
  assert.match(l.write('Edit', approve), /Start Crew task weather\?/);
  assert.match(l.write('Write', { content: GOAL }), /Start Crew task weather\?/);
  assert.equal(ask(l, [{ question: Q, options: OPTS }]), '');
  assert.equal(answer(l, { [Q]: 'Not yet' }), '');
  assert.equal(answer(l, { [Q]: 'Start tomorrow' }), '', 'typed text is no approval');
  assert.equal(answer(l, { [Q]: 'Start' }, { agent_id: 'a1', agent_type: 'general-purpose' }), '', 'a subagent approves nothing');
  assert.equal(first(l), 'Start: not approved');
  assert.match(answer(l, { 'Which model for the teammates?': 'Opus medium', [Q]: 'Start (Recommended)' }), /^CREW START: the user approved/);
  assert.equal(first(l), 'Start: approved by the user');
  assert.match(ask(l, [{ question: Q, options: OPTS }]), /approved already/);
  assert.equal(answer(l, { [Q]: 'Start' }), '', 'nothing to write twice');
  assert.equal(l.write('Edit', { old_string: '## Task\nx\n', new_string: '## Task\ny\n' }), '', 'an approved plan is edited as before');
  // A task that was approved before goals existed is not held.
  const old = lead(`${HEAD}\n## Task\nx\n`);
  assert.equal(old.write('Edit', { old_string: '## Task', new_string: '## Change 1 (user, 2026-12-23)\nx\n\n## Task' }), '');
});

test('the start is not asked while it cannot be approved, or in a form the plugin cannot read', () => {
  const none = NOT(HEAD) + '\n## Task\nx\n';
  const l = lead(none);
  const start = [{ question: Q, options: OPTS }];
  assert.match(ask(l, start), /no "Goal:" line and no "## Done when" items/);
  l.put('plan.md', none.replace('\n## Task', 'Goal: x\n\n## Task'));
  assert.match(ask(l, start), /no "## Done when" items/);
  l.put('plan.md', NOT(GOAL));
  assert.equal(ask(l, start), '');
  assert.equal(ask(l, [{ question: 'Which model for the teammates?', options: [{ label: 'Opus' }] }]), '', 'another dialog is not held');
  assert.match(ask(l, [{ question: 'Start Crew task wether?', options: OPTS }]), /exactly "Start Crew task weather\?"/);
  assert.match(ask(l, [{ question: Q, options: [{ label: 'Go' }, { label: 'Not yet' }] }]), /"Start" and "Not yet"/);
  assert.equal(ask(l, start, { agent_id: 'a1', agent_type: 'general-purpose' }), '', 'a subagent is not the lead');
  // The plan loses its goal while the dialog is open: nothing is written, and the lead is told why.
  l.put('plan.md', none);
  assert.match(answer(l, { [Q]: 'Start' }), /^CREW START: not written[\s\S]*no "Goal:" line/);
  assert.equal(first(l), 'Start: not approved');
  fs.rmSync(path.join(l.dir, 'plan.md'));
  assert.match(ask(l, start), /plan\.md/);
});
```

In `crew/hooks/role-hook.test.js:1662` the matcher assert becomes:

```js
assert.ok(hooks.PostToolUse.some((h) => h.matcher === 'Agent|AskUserQuestion' && /role-hook\.js/.test(h.hooks[0].command)));
```

- [ ] **Step 2: Run the suite to see them fail**

Run: `cd /Users/hien/Repositories/claude-22 && node --test crew/hooks/*.test.js crew/codex/*.test.js 2>&1 | grep -E "^✖|^ℹ (tests|pass|fail)"`
Expected: `tests 606`, and at least 3 fail: the two new tests (the Edit that approves is still allowed, the dialog is not held) and the matcher assert. Tests after that assert in `role-hook.test.js` may fail with it, since they share state in file order.

- [ ] **Step 3: Create `crew/hooks/start.js`** with `question`, `before`, `after`, `ownWrite` as in Interfaces.

The conditions `before` checks, in this order, each with one refusal sentence that says what to do next: the dialog has a question matching `/^Start Crew task .+\?$/` that is not `question(state.task)`; the start question has no option labelled `Start` or `Start (Recommended)`, or none labelled `Not yet`; `state.unnamed`; `plan.md` cannot be read; its first line is `Start: approved by the user` ("approved already"); its first line is not `Start: not approved`; `goal.startRefusal(dir)`. `after` runs the last four again before it writes, and writes with `text.replace(/^Start: not approved/, 'Start: approved by the user')`. When the first line is the approval already, `after` returns `''`: there is nothing to write. For the other three it returns `CREW START: not written` and the reason. An answer approves only when it is a string equal to `Start` or `Start (Recommended)`. Both functions return `''` at once when `input.agent_id` is set.

The note of a written approval starts `CREW START: the user approved the start of task <task>, and the plugin wrote the first line of plan.md.` and goes on: leave plan mode if in it, then spawn with the requests of the team note; in three terminals, notify the engineer and QA.

`ownWrite` returns its refusal when the first line of `after` is the approval and the first line of `before` is not. The refusal names the question, the two options and that the plugin writes the line.

- [ ] **Step 4: Wire it into `role-hook.js`, `hooks.json` and `goal.js`**

- `onAskUser`: for the lead's own session (`state.role === 'lead'`, no teammate), return `deny(reason)` when `start.before(input, state)` gives a reason.
- `handle`: `PostToolUse` with `tool_name === 'AskUserQuestion'` goes to a new `onAnswered(input, env)`, which returns `output('PostToolUse', note)` when `start.after` gives a note for a session whose record says `role: 'lead'`; every other `PostToolUse` goes to `onSpawned` as before.
- `onWrite`, in the `plan.md` branch and before `goal.refusal`: `deny` with `start.ownWrite(before, written(call, before || ''), state.task)` when it gives a reason.
- `hooks.json`: the `PostToolUse` matcher becomes `Agent|AskUserQuestion`.
- The spawn guard's refusal near line 1711 and the team note near line 725 stop telling the lead to write the line: they name the question to ask.
- `goal.js`, `refusal`: the start refusal ends "then ask for the start." in place of "then write the approval."

- [ ] **Step 5: Change the three instruction texts**

`crew/skills/crew/SKILL.md` ("The start"), `crew/skills/lead/SKILL.md` and `crew/RULES.md` (flow step 1): the lead asks with `AskUserQuestion`, one question exactly `Start Crew task <task>?` with the options `Start` and `Not yet`; the plugin writes the approval when the user picks `Start`; the lead never writes that line; an answer in chat is no approval. The rest of each paragraph stays.

- [ ] **Step 6: Run the suite**

Run: `cd /Users/hien/Repositories/claude-22 && node --test crew/hooks/*.test.js crew/codex/*.test.js 2>&1 | grep -E "^✖|^ℹ (tests|pass|fail)"`
Expected: `tests 606`, `pass 606`, `fail 0`. A test that pinned an old instruction text fails here by name: change its assert to the new text.

- [ ] **Step 7: Commit**

```bash
cd /Users/hien/Repositories/claude-22 && git add crew docs && git commit -m "fix: the plugin writes the start approval, after the user picks Start"
```

---

### Task 2: A task is not closed while a clean-up file is owed

**Files:**
- Modify: `crew/hooks/continue.js` (`closedIn`, line 47; the group label near line 201)
- Modify: `crew/hooks/role-hook.js` (the close reminder near line 1838)
- Test: `crew/hooks/goal.test.js`; fixtures in `crew/hooks/handover.test.js`, `crew/hooks/office.test.js`, `crew/hooks/role-hook.test.js`

**Interfaces:**
- Consumes: `uncleaned(dir): string[]` in the same file.
- Produces: `stage(dir).closed` is `false` for a `done.md` of 2026-12-24 or later while `uncleaned(dir)` is not empty. No signature changes.

- [ ] **Step 1: Write the failing test** in `crew/hooks/goal.test.js`

```js
test('done.md does not close a task while a clean-up file is owed, however it was written; an older close stays', () => {
  const { stage, uncleaned } = require('./continue.js');
  const l = lead(GOAL.replace(/- \[ \]/g, '- [x]'));
  l.put('impl-checklist.md', '- [x] 1. a\n\n## Review 1 by lead\nVerdict: approved\n## Implementation done\n');
  l.put('test-checklist.md', '- [x] T1\n\n## Review 1 by lead\nVerdict: approved\n');
  l.put('qa-report.md', 'Verdict: pass\n');
  l.put('done.md', 'Done: now by the lead\n');
  assert.deepEqual(uncleaned(l.dir), ['engineer-alex', 'qa-quinn']);
  assert.equal(stage(l.dir).closed, false);
  assert.match(l.say('where are we'), /CREW CLOSE: [\s\S]*done\.md is there[\s\S]*clean-up/);
  // Closed before the rule: read as before.
  const old = new Date(Date.UTC(2026, 11, 23, 12));
  fs.utimesSync(path.join(l.dir, 'done.md'), old, old);
  for (const f of ['qa-report.md', 'plan.md']) fs.utimesSync(path.join(l.dir, f), new Date(old - 60000), new Date(old - 60000));
  assert.equal(stage(l.dir).closed, true);
  // From the release on: the files close it, with no new done.md.
  const now = new Date();
  fs.utimesSync(path.join(l.dir, 'done.md'), now, now);
  assert.equal(stage(l.dir).closed, false);
  l.put('cleanup-engineer.md', 'Cleaned: 2026-12-24 10:00 by engineer\n');
  l.put('cleanup-qa.md', 'Cleaned: 2026-12-24 10:01 by qa\n');
  assert.equal(stage(l.dir).closed, true);
});
```

- [ ] **Step 2: Run the suite to see it fail**

Run: `cd /Users/hien/Repositories/claude-22 && node --test crew/hooks/*.test.js crew/codex/*.test.js 2>&1 | grep -E "^✖|^ℹ (tests|pass|fail)"`
Expected: `tests 607`, `fail 1`: the new test, at `assert.equal(stage(l.dir).closed, false)`.

- [ ] **Step 3: Change `closedIn`** in `crew/hooks/continue.js`: a module constant `CLEANUP_SINCE = Date.UTC(2026, 11, 24)` and one more condition, `(done.mtimeMs < CLEANUP_SINCE || !uncleaned(dir).length)`. One `shortcut:` comment says the limit: a closed task copied without its file times is read as new.

- [ ] **Step 4: Say it where the lead and the user read it**

- The close reminder in `role-hook.js` (near line 1838): when `done.md` exists already, it says that `done.md` is there and does not close the task until the clean-up files are.
- The group label in `continue.js` near line 201 becomes `Passed by QA, not closed by the lead:` (a `done.md` may exist now).
- Where `stage(dir).text` says why a passed task with a `done.md` is not closed (today `("Done when" items open)`), it also says `(clean-up owed: <names>)`.

- [ ] **Step 5: Give the six hand-made closes their clean-up files**

These tests close a task by writing `done.md` beside checklists and no clean-up files, which a real close never does. Add `cleanup-engineer.md` and `cleanup-qa.md` (first line `Cleaned: <date> <time> by <role>`) to each fixture, written after its last work file:

- `goal.test.js`: `files written through the shell, past the check of the file tools, are held by what they say`
- `handover.test.js`: `what cannot change tool says why, and nothing moves`
- `office.test.js`: `scene: a closed task cheers, also when it is paused`
- `role-hook.test.js`: `1.6.1: in three terminals a joined role without a brief is converted too, and a closed task is left alone`
- `role-hook.test.js`: `0.41.0: a passed task is done only once the lead writes done.md after the latest QA report; until then every lead turn says so`
- `role-hook.test.js`: `0.48.0: /crew:new-task opens the next task in a lead session whose task is closed, and is refused otherwise`

- [ ] **Step 6: Run the suite**

Run: `cd /Users/hien/Repositories/claude-22 && node --test crew/hooks/*.test.js crew/codex/*.test.js 2>&1 | grep -E "^✖|^ℹ (tests|pass|fail)"`
Expected: `tests 607`, `pass 607`, `fail 0`.

- [ ] **Step 7: Commit**

```bash
cd /Users/hien/Repositories/claude-22 && git add crew && git commit -m "fix: done.md does not close a task while a clean-up file is owed"
```

---

### Task 3: The README, the key hints and version 1.8.1

**Files:**
- Modify: `README.md` (lines 277, 380, 390, 1003-1011, 1258, 1598-1640)
- Modify: `crew/hooks/role-hook.js` (the two notes near lines 744 and 750), `crew/hooks/doctor.js:118`
- Modify: `crew/.claude-plugin/plugin.json`, `crew/.codex-plugin/plugin.json`
- Test: `crew/hooks/goal.test.js` (new), and the version asserts in `crew/hooks/role-hook.test.js` (12), `crew/codex/hook.test.js` (3), `crew/hooks/office.test.js` (3)

**Interfaces:** none.

- [ ] **Step 1: Write the failing test** in `crew/hooks/goal.test.js`

```js
test('1.8.1: the README says who holds the start and the close, and the keys of Claude Code 2.1.358', () => {
  const root = path.join(__dirname, '..', '..');
  const readme = fs.readFileSync(path.join(root, 'README.md'), 'utf8');
  const flat = readme.replace(/\s+/g, ' ');
  assert.ok(!/Shift\+Down/.test(readme + fs.readFileSync(path.join(__dirname, 'role-hook.js'), 'utf8') + fs.readFileSync(path.join(__dirname, 'doctor.js'), 'utf8')));
  assert.match(flat, /press Down, then Up and Down to select one and Enter to open it/);
  assert.match(flat, /`Start Crew task <task>\?`/);
  assert.match(flat, /the plugin writes `Start: approved by the user`/);
  assert.match(flat, /does not close the task[^.]*clean-up/);
  assert.match(flat, /held by the roles' instructions/);
  assert.match(flat, /two teams at work in one repo/);
  assert.match(flat, /Typing `\/crew:status` is one turn of the lead/);
  for (const f of ['crew/.claude-plugin/plugin.json', 'crew/.codex-plugin/plugin.json']) assert.equal(JSON.parse(fs.readFileSync(path.join(root, f), 'utf8')).version, '1.8.1');
});
```

- [ ] **Step 2: Run the suite to see it fail**

Run: `cd /Users/hien/Repositories/claude-22 && node --test crew/hooks/*.test.js crew/codex/*.test.js 2>&1 | grep -E "^✖|^ℹ (tests|pass|fail)"`
Expected: `tests 608`, `fail 1`: the new test, at the `Shift+Down` assert.

- [ ] **Step 3: Change the texts**, each with the sentence the test names:

1. `README.md:277`, the two notes in `role-hook.js` and the line in `doctor.js`: teammates inside the lead's terminal are reached with "press Down, then Up and Down to select one and Enter to open it". The one assert in `role-hook.test.js` that pins `Shift+Down` takes the new words.
2. `README.md:380` (the flow table, step 2) and "What is enforced, and how": the lead asks `` `Start Crew task <task>?` `` and the plugin writes `` `Start: approved by the user` `` when you pick Start; the lead's shell could still write it. The "Only you approve the start" line leaves the roles' list.
3. `README.md:390`: after the list of gates, one sentence: the plugin holds the start and the close; the reviews and the ownership between them are held by the roles' instructions.
4. "What is enforced, and how", the `done.md` sentence: written through the shell, a `done.md` does not close the task while an item is open or a clean-up file is owed.
5. `README.md:1258`: with two teams at work in one repo, a teammate in its own pane is held by the pause of either task when exactly one is paused, and by neither when both are.
6. `README.md:1003-1011`: "Typing `/crew:status` is one turn of the lead"; the page and the block under the lead's turn cost none.

- [ ] **Step 4: Bump the version** to `1.8.1` in both `plugin.json` files and in every version assert the grep finds: `grep -n "1\.8\.0" crew/hooks/*.test.js crew/codex/*.test.js`. A test title that names `1.8.0` for a feature of that release keeps its title.

- [ ] **Step 5: Run the suite and both validations**

Run: `cd /Users/hien/Repositories/claude-22 && node --test crew/hooks/*.test.js crew/codex/*.test.js 2>&1 | grep -E "^✖|^ℹ (tests|pass|fail)"; claude plugin validate crew | tail -1; claude plugin validate . | tail -1`
Expected: `tests 608`, `pass 608`, `fail 0`, and "Validation passed" twice.

- [ ] **Step 6: Commit**

```bash
cd /Users/hien/Repositories/claude-22 && git add README.md crew && git commit -m "release: bump Crew to 1.8.1"
```

---

### Task 4: A live run with a real lead and the real picker

**Files:** none in the repo. A scratch repo and a private tmux server, as in the earlier live runs.

**Interfaces:** none.

- [ ] **Step 1: Start a scratch lead** on Claude Code with `--plugin-dir /Users/hien/Repositories/claude-22/crew`, on a pre-made task folder whose `plan.md` starts `Start: not approved` and has a goal, three "Done when" items and `Teammates: sonnet low`. Type `/crew:continue <task>` and answer the lead's ownership question.
Expected: the lead spawns nobody and opens a dialog with the question `Start Crew task <task>?` and the options `Start` and `Not yet`.

- [ ] **Step 2: Pick "Not yet", then ask it to ask again and pick "Start".**
Expected: after "Not yet" the first line is still `Start: not approved` and nobody is spawned. After "Start" the first line is `Start: approved by the user`, the lead's record shows the `CREW START` note, no `Edit` of the first line by the lead is in its record, and the engineer and QA are spawned.

- [ ] **Step 3: Let the team finish the task.**
Expected: both clean-up files are written before `done.md`, and `/crew:status` shows the task closed.

- [ ] **Step 4: The close by hand.** In a second scratch task folder at "passed", write `done.md` by hand with no clean-up files, and read `node -e "console.log(require('/Users/hien/Repositories/claude-22/crew/hooks/continue.js').stage('<dir>').closed)"`.
Expected: `false`; after both clean-up files are written by hand, `true`.

- [ ] **Step 5: Clean up the scratch run**: stop the tmux server by its name, and remove only what the before-and-after listings show as new.
