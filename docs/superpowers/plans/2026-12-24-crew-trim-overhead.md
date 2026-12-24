# Crew 1.9.0: trim the overhead — implementation plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** `/crew:status` costs no model call, every role reads about a third less of the rules, and the lead makes about three fewer calls on a small task.

**Architecture:** The prompt hook ends a `/crew:status` prompt itself and shows the status text. Five parts of `RULES.md` move, unchanged in wording, to `crew/rules/`; `RULES.md` keeps a stub per heading, and the plugin's own texts and the brief name the file when its moment or the task's state calls for it. Three sentences of the rules change so that the lead is not woken for nothing.

**Tech Stack:** Node (the plugin's hooks, `node --test`), Markdown texts, Claude Code 2.1.358 hooks.

**Spec:** `docs/superpowers/specs/2026-12-24-crew-trim-overhead-design.md`

## Global Constraints

- The flow does not change: both checklist reviews, the pass, the clean-up and the close stay, with their gates.
- The moved sections keep their wording. Only the heading's stub in `RULES.md` is new text.
- Codex keeps its own status path. Its texts get the new file names and nothing else.
- Size limits stay: a restored role text under 7,800 characters (about 220 left: no sentence is added to `skills/lead|engineer|qa/SKILL.md`), every restore note under 9,000, Claude Code cuts at 10,000.
- Run the whole suite, never a subset: `node --test crew/hooks/*.test.js crew/codex/*.test.js`. Also `claude plugin validate crew` and `claude plugin validate .`.
- One commit per task, no attribution lines. Nothing is pushed without the user's go-ahead. The main checkout is not touched.

## Review Focus

1. A role that never sees the moment's text: restored after a compaction, spawned again, or taken over by `/crew:continue` on a paused, onboarded or multi-part task. It must learn the file from its brief (Task 3, the brief test).
2. Permission: in manual mode a role may be asked before it reads `crew/rules/pause.md`, at exactly the pause. The README row tells the user to allow the plugin's folder, not one file (Task 3).
3. `/crew:status` in its odd places: typed while the lead works, with a title change pending, in a copied session, in a teammate's pane, and naming another task (Task 1 tests; mid-turn is live only, Task 4).
4. Codex texts that point at a moved section. They are edited and cannot be run here (Task 3).
5. The lead no longer hears "implementation done": a plan with parts, a change with `QA: not needed` (it still notifies the lead), and the lead's progress line in three terminals (Task 2).

---

### Task 1: The plugin answers `/crew:status`

**Files:**
- Modify: `crew/hooks/status.js` (new `shown`, exported), `crew/hooks/role-hook.js` (`onPrompt` status branch, `handle()`), `crew/skills/status/SKILL.md`, `README.md` (the sentence "Typing `/crew:status` is one turn of the lead" and the command's row)
- Test: `crew/hooks/role-hook.test.js`, `crew/hooks/goal.test.js` (the two existing status asserts)

**Interfaces:**
- Produces: `status.shown(sessionId, argText, env): string`, the text for the user. A lead with a plan gets: `Crew status: task <task> · <stage>`, the report page lines, `Progress:` with the goal block, one line per role and per open change (as `note` builds them), and last `Waiting: ...` (who waits for whom, the user first; `Waiting: nobody waits.` otherwise). A plan without a goal adds `No goal yet: tell the lead what the task is for.` The refused cases (no role, not the lead, another task named, folder gone, no `plan.md`) are one line each, starting `Crew status:`, written for the user.
- Produces: `answered(text): string` in `role-hook.js`: `JSON.stringify({ continue: false, stopReason: 'Answered by the Crew plugin, no model call.', systemMessage: text, suppressOutput: true })`; `isAnswer(reply): boolean`.
- `onPrompt(input, env, opts = {})`: the status branch returns `answered(status.shown(...))`, or the old `output('UserPromptSubmit', status.note(...))` when `opts.plain`.
- `handle()`: an answer is returned before the twin note and the retitle are handled, so the record keeps `retitle` for the next prompt. The copied-session path calls `onPrompt(input, env, { plain: true })`: its first prompt keeps the old note, because the takeover text must reach the model.

- [ ] **Step 1: Write the failing tests** in `role-hook.test.js`:

```js
test('1.9.0: /crew:status is answered by the plugin, with no model call', () => {
  // a lead with an approved plan and a goal, as the 0.33.0 status test builds it
  const out = JSON.parse(run({ hook_event_name: 'UserPromptSubmit', prompt: '/crew:status', session_id: id }, env));
  assert.equal(out.continue, false);
  assert.equal(out.stopReason, 'Answered by the Crew plugin, no model call.');
  assert.equal(out.hookSpecificOutput, undefined);
  assert.match(out.systemMessage, /^Crew status: task tango · /);
  assert.match(out.systemMessage, /^Progress:\nGoal /m);
  assert.match(out.systemMessage, /^Waiting: .+$/m);
  assert.doesNotMatch(out.systemMessage, /Report nothing|Files to read|Write no file/);
});
test('1.9.0: a status answer leaves a pending title change for the next prompt', () => { /* record has retitle: true; after /crew:status it still has; the next plain prompt returns sessionTitle */ });
test('1.9.0: in a copied session the first /crew:status keeps the note for the model', () => { /* hookSpecificOutput.additionalContext matches /CREW STATUS/ */ });
test('1.9.0: /crew:status without a role, as a teammate, and for another task', () => { /* one line starting "Crew status:"; the teammate's pane keeps its own one-line note */ });
test('1.9.0: the status skill is the fallback only', () => { /* SKILL.md: /The plugin answers this command itself/, /the plugin's hook did not run/; README: /costs no turn of the lead/ */ });
```

- [ ] **Step 2: Run the suite.** Expected: the five new tests fail (no `continue` key; the README sentence).
- [ ] **Step 3: Implement** `shown`, `answered`, `isAnswer`, the `onPrompt` branch and the two places in `handle()`. Rewrite the skill body to two cases: a `CREW STATUS` note stands above (give its report page, progress block and waiting lines unchanged), or nothing stands above (the hook did not run: say so, and that typing it again when the lead is idle answers it).
- [ ] **Step 4: Run the suite.** Expected: all pass, after the two older status asserts (`goal.test.js:420`, `:594`) are moved to the new text.
- [ ] **Step 5: Commit** `feat: the plugin answers /crew:status without a model call`.

### Task 2: Three small cuts in the lead's calls

**Files:**
- Modify: `crew/RULES.md` (flow steps 5 and 8, "Team mode"), `crew/skills/engineer/SKILL.md:70`, `crew/agents/engineer.md:49`, the Codex skill if it repeats step 5
- Test: `crew/hooks/goal.test.js`

- [ ] **Step 1: Write the failing test** `1.9.0: the lead is not woken for nothing`:

```js
assert.match(rules, /appends `## Implementation done` to `impl-checklist\.md` and notifies QA\. The lead has no step then/);
assert.doesNotMatch(rules + engineerSkill + engineerAgent, /notif(y|ies) (QA|`qa-quinn`) and (the lead|`team-lead`)\./);
assert.match(rules, /\*\*The lead's two tools\.\*\* .*loads both in one lookup, together with its first reads/);
assert.match(rules, /runs `git status --short` once more, with `date` in the same command/);
// A change still tells the lead: it reviews and closes it.
assert.match(rules, /notifies the lead, and QA when it is needed/);
```

- [ ] **Step 2: Run the suite.** Expected: the new test fails on its first assert.
- [ ] **Step 3: Edit the texts.** Step 5: "...and notifies QA. The lead has no step then: it reads the fact in the file when QA reports." Engineer skill and agent: notify QA only. "Team mode" gets the bullet `**The lead's two tools.**` (the message tool and the task-stop tool; when they are not loaded yet, the lead loads both in one lookup, together with its first reads, not in the middle of a review or the close). Step 8: the date in the same command. Read the multi-engineer section for a sentence that has an engineer tell the lead about `## Implementation done`, and change it the same way.
- [ ] **Step 4: Run the suite.** Expected: all pass; a test that pinned the old sentence is moved to the new one.
- [ ] **Step 5: Commit** `feat: three fewer wake-ups for the lead`.

### Task 3: On-demand rule files

**Files:**
- Create: `crew/rules/three-terminals.md` (Joining, Panes in three terminals), `crew/rules/standup.md` (Standup, Estimation), `crew/rules/pause.md` (Pause, plus the standup form it writes in), `crew/rules/onboard.md` (Onboard), `crew/rules/more-roles.md` (More than one engineer or QA)
- Modify: `crew/RULES.md` (a stub under each of the seven headings), `crew/hooks/role-hook.js` (the three-terminal role note, the pause text near `:1369`, `standupNote`, the onboard notes, the team note and spawn request of a plan with parts), `crew/hooks/pause.js`, `estimate.js`, `restart.js`, `teleport.js`, `handover.js`, `migrate.js`, `start.js` (where a note sends a role to one of the moved parts), `crew/hooks/brief.js`, `crew/codex/hook.js` and `crew/codex/skills/crew/SKILL.md` (the same pointers), `README.md` (the layout list near `:1710`, the permission row near `:921`)
- Test: `crew/hooks/role-hook.test.js`, `crew/hooks/brief.test.js`, `crew/hooks/goal.test.js`, `crew/codex/hook.test.js`

**Interfaces:**
- Produces: `rulesFile(name): string` in `role-hook.js`, exported: the absolute path of `crew/rules/<name>.md` for `three-terminals | standup | pause | onboard | more-roles`.
- Produces: in `brief.js`, `applies(dir): string[]`: the names the task's state calls for. `pause` while `paused.md` exists; `onboard` for an onboarded task (the predicate `start.js` already uses); `more-roles` when the plan has parts or names a teammate beyond the first pair; `three-terminals` when `sessions.md` exists. The brief's head gets one line, `Rules this task needs beyond RULES.md: <full paths>`, only when the list is not empty.
- A stub is the heading plus one to three lines: what the part is for, `read \`rules/<name>.md\`, in the folder of this file, when <moment>`, and the one rule that holds even unread (`pause`: a pause notice stops you; `standup`: a standup starts no step; `more-roles`: your name is the one in your spawn message).

- [ ] **Step 1: Write the failing tests:**

```js
test('1.9.0: five parts of the rules are read on demand', () => {
  for (const [name, headings] of Object.entries(ON_DEMAND)) {           // { pause: ['Pause'], standup: ['Standup', 'Estimation'], ... }
    const file = readPlugin('rules', `${name}.md`);
    for (const h of headings) {
      assert.match(file, new RegExp(`^## ${h}$`, 'm'));
      assert.match(section(readPlugin('RULES.md'), h), new RegExp(`rules/${name}\\.md`));   // the stub names its file
      assert.ok(section(readPlugin('RULES.md'), h).length < 600);
    }
  }
  assert.ok(readPlugin('RULES.md').length < 50000);
  assert.ok(readPlugin('rules', 'pause.md').includes(standupForm(readPlugin('rules', 'standup.md'))));  // a paused role needs one file
});
test('1.9.0: the text in front of a role at each moment names the rules file by its full path', () => {
  // the three-terminal role note, the pause text, the standup note, the estimation note, the onboard note, the spawn request of a plan with parts
});
test('1.9.0: the brief names the rule files that the task\'s state needs', () => {
  // paused.md -> pause.md; parts -> more-roles.md; onboarded -> onboard.md; sessions.md -> three-terminals.md; a plain team task -> no such line
});
```

- [ ] **Step 2: Run the suite.** Expected: the three new tests fail (no `crew/rules`).
- [ ] **Step 3: Move the sections,** with every existing test still reading `RULES.md` alone. Write the stubs.
- [ ] **Step 4: Run the suite and sort every failure.** Each one is a pinned phrase that moved. An always-on rule goes back into the stub. A rule of the moment keeps its place, and its test reads that one file. A `doesNotMatch` on `RULES.md` is extended to the five files.
- [ ] **Step 5: Add the pointers** (`rulesFile`, the notes listed under Files, `applies` and the brief's line, the Codex texts, the README). Grep the note builders and the Codex skill for the lowercase words too (`pause`, `standup`, `estimate`, `onboard`, `joined`), not only for quoted section names.
- [ ] **Step 6: Run the suite.** Expected: all pass.
- [ ] **Step 7: Commit** `feat: five parts of the rules are read on demand`.

### Task 4: Version 1.9.0, live checks and the recount

**Files:**
- Modify: `crew/.claude-plugin/plugin.json`, `crew/.codex-plugin/plugin.json` (`1.9.0`), the 21 version asserts in the tests

- [ ] **Step 1: Bump** both manifests and the asserts; run the suite and both validations. Commit `release: bump Crew to 1.9.0`.
- [ ] **Step 2: Live, the status** (a scratch lead on this branch's plugin). `/crew:status` when idle: the record has no assistant line for it, and the text is complete. Typed while the lead works: note what happens; if no prompt hook fires, the skill's fallback must be what the user gets. Then a normal prompt: the lead does not act on the earlier command. Also from a session without a role, and for a task without a goal. If the stop form misbehaves on any of these, `answered` switches to the design's fallback (`decision: 'block'`, with the status as the reason) and the checks are run again.
- [ ] **Step 3: Live, one team task with a pause and a standup** (teammates in panes): `/crew:standup`, then `/crew:pause`, then `/crew:continue`, then to the close. Expected in the records: each teammate reads `rules/standup.md` and `rules/pause.md` at its moment and answers in the right form; nobody reads `three-terminals.md`, `onboard.md` or `more-roles.md`. Then `/crew:continue` on a paused task in a new session: the newly spawned teammate's brief names `pause.md`.
- [ ] **Step 4: The recount,** on a plain run like the baseline (one-file task, panes, Sonnet low). Compare the fixed parts: a teammate's context after its first read (46,870 and 47,069 tokens on 1.8.1), the lead's growth from its rules read (28,220), and the absence of the three targeted calls (the tool lookup in the middle of a step, the date alone, the "implementation done" notice to the lead). Report the totals as measured, beside 53 calls and 3.7M tokens, also if the saving is smaller than estimated.
- [ ] **Step 5: Clean up** the scratch sessions' records by exact path, and ledger what was seen. A miss in Steps 2 to 4 is reported; a text is reworded once at most.
