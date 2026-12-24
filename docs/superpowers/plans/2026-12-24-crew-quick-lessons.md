# Crew 1.8.2: Quick Lessons From Native Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A wish the user types to a teammate goes through the lead, and a small request to `/crew` gets one line that a plain session is quicker.

**Architecture:** Text only. The rule for a typed wish reuses the existing question flow (`questions-<role>.md` and the `question` notice), which the plugin already follows up. No hook, script or command changes.

**Tech Stack:** Markdown role and rule texts under `crew/`, `README.md`, tests with `node --test`.

**Spec:** `docs/superpowers/specs/2026-12-24-crew-quick-lessons-design.md`

## Global Constraints

- No file under `crew/hooks/*.js` or `crew/codex/` changes, except tests and the two version asserts.
- Every size limit of a restored role text holds: the three-terminal restore under its guard (`role-hook.test.js:149` and `:182`), every restore note under 9,000 (`:511`), the team lead's resume note under 9,500 (`:1551`). `skills/lead/SKILL.md` is not edited: it has no room.
- Version 1.8.2 in `crew/.claude-plugin/plugin.json` and `crew/.codex-plugin/plugin.json`. Test titles that name the release of a feature (`1.8.1: …`) stay.
- Whole suite only: `node --test crew/hooks/*.test.js crew/codex/*.test.js`. Then `claude plugin validate crew` and `claude plugin validate .`.
- No attribution lines in commits. Nothing is pushed without the owner's go-ahead.

## Review Focus

1. A teammate that reads the rule must still answer a question about its work and obey "stop" or "wait": the texts say so in each place the rule stands.
2. QA gets the rule in its own terms (not built **or tested**, `questions-qa.md`), not a copy of the engineer's.
3. The lead confirms a relayed wish with the user every time: the rule says a teammate's report is not the user's word.
4. The hint must not block or repeat: the texts say "once" and "do not wait".
5. Codex reads `RULES.md` too: the paragraph there names no Claude Code command, and the hint stands only in the two Claude skills.

---

### Task 1: the rule for a wish typed to a teammate

**Files:**
- Modify: `crew/RULES.md` ("Plan changes", after the paragraph that ends "reaches the engineer through `plan.md`.")
- Modify: `crew/agents/engineer.md`, `crew/agents/qa.md` (the "What always holds" list, after the bullet "You follow `plan.md` and the lead.")
- Modify: `crew/skills/engineer/SKILL.md`, `crew/skills/qa/SKILL.md` ("You follow the plan and the lead", end of the paragraph)
- Test: `crew/hooks/goal.test.js`, `crew/hooks/role-hook.test.js` (the guard at `:149` and `:182` if the role texts need it)

**Interfaces:**
- Produces: the phrases Task 2's README text points to: "A wish typed to a teammate", `the user typed to me`.

- [ ] **Step 1: Write the failing test** in `crew/hooks/goal.test.js`, after the test `the rules and the role texts tell the lead to ask the start in the dialog, and never to write the approval`:

```js
test('1.8.2: a wish the user types to a teammate is not built there, and reaches the lead in the user\'s words', () => {
  const text = (...p) => fs.readFileSync(path.join(__dirname, '..', ...p), 'utf8').replace(/\s+/g, ' ');
  const rules = text('RULES.md');
  assert.match(rules, /\*\*A wish typed to a teammate\.\*\*/);
  assert.match(rules, /"stop" or "wait" is obeyed at once/);
  assert.match(rules, /not built from there, also when it is small, looks harmless and the user asks for it directly/);
  assert.match(rules, /`Question: the user typed to me: "<their words>"`/);
  assert.match(rules, /asks the user whether the wish is theirs, always: a teammate's report is not the user's word/);
  for (const role of ['engineer', 'qa']) {
    const agent = text('agents', `${role}.md`);
    assert.match(agent, /A wish the user types to you directly is not (built|built or tested) from here/, role);
    assert.ok(agent.includes(`questions-${role}.md\` in their own words`), role);
    assert.match(agent, /obey "stop" or "wait" at once/, role);
    assert.match(text('skills', role, 'SKILL.md'), /A wish the user types to you directly is a plan change too/, role);
  }
  assert.match(text('agents', 'qa.md'), /not built or tested from here/);
});
```

- [ ] **Step 2: Run the suite, see it fail.** Expected: 1 failing test, at the first `assert.match` on `RULES.md`.

- [ ] **Step 3: Add the texts.**

`crew/RULES.md`, a new paragraph:

```
**A wish typed to a teammate.** The user can type to the engineer or QA directly: in a
teammate's pane, in its transcript, or in its own terminal. A question about the work
gets a direct answer, and "stop" or "wait" is obeyed at once. A wish that changes what
is built or tested is not built from there, also when it is small, looks harmless and
the user asks for it directly: it would skip the plan and both reviews. The teammate
writes it down as a question ("Questions"), with the user's own words in the first
line (`Question: the user typed to me: "<their words>"`), sends the lead the `question`
notice, tells the user in one line that the lead takes it up, and carries on with its
approved steps. The lead asks the user whether the wish is theirs, always: a teammate's
report is not the user's word. Then it is a new wish like any other ("The goal"): a plan
change if the goal needs it, the Later list if not.
```

`crew/agents/engineer.md`, a new bullet:

```
- A wish the user types to you directly is not built from here, also when it is small
  and they ask for it outright: write it in `questions-engineer.md` in their own words,
  send `team-lead` a `question` notice, and tell the user in one line that the lead takes
  it up. Answer a question about your work; obey "stop" or "wait" at once.
```

`crew/agents/qa.md`: the same bullet with "not built or tested from here" and `questions-qa.md`.

`crew/skills/engineer/SKILL.md` and `crew/skills/qa/SKILL.md`, one sentence at the end of the paragraph that ends "The lead's `answer` notice is read and never answered.":

```
A wish the user types to you directly is a plan change too ("Plan changes", in the
rules): you do not build it, you pass it to the lead as a question in the user's words.
```

(QA: "you do not build or test it".)

- [ ] **Step 4: Run the suite.** Expected: the new test passes. If a size guard fails, it prints the length: raise the three-terminal guard in `role-hook.test.js` (`:149`, `:182`) by the smallest round step that fits, with the release in its comment, and ledger a ruling. Claude Code's own limit is 10,000.

- [ ] **Step 5: Commit.**

```bash
git add crew docs && git commit -m "feat: a wish typed to a teammate goes through the lead"
```

### Task 2: the plain-session hint, the README, the version

**Files:**
- Modify: `crew/skills/crew/SKILL.md` (a new bullet before "**You start alone.**")
- Modify: `crew/skills/new-task/SKILL.md` (step 6)
- Modify: `README.md` ("Team mode: one terminal", "Only the lead asks you", the roles' list under "What is enforced, and how")
- Modify: `crew/.claude-plugin/plugin.json`, `crew/.codex-plugin/plugin.json`
- Test: `crew/hooks/goal.test.js`; the version asserts in `crew/hooks/role-hook.test.js`, `crew/hooks/office.test.js`, `crew/codex/hook.test.js`

**Interfaces:**
- Consumes: Task 1's phrase "A wish typed to a teammate".

- [ ] **Step 1: Write the failing test** in `crew/hooks/goal.test.js`, after Task 1's test:

```js
test('1.8.2: a small request gets one line about a plain session, once, and the README says both lessons', () => {
  const text = (...p) => fs.readFileSync(path.join(__dirname, '..', ...p), 'utf8').replace(/\s+/g, ' ');
  const crew = text('skills', 'crew', 'SKILL.md');
  assert.match(crew, /\*\*A small job gets one line\.\*\*/);
  assert.match(crew, /a typo, a rename, a one-line fix/);
  assert.match(crew, /`\/crew:cleanup <task>`, then `\/clear`/);
  assert.match(crew, /Say it once, and do not wait for an answer to it/);
  assert.match(text('skills', 'new-task', 'SKILL.md'), /A small job gets its one line first/);
  // Codex has no /clear: the hint stands in the two Claude skills only.
  assert.doesNotMatch(text('RULES.md'), /A small job gets/);
  const readme = text('..', 'README.md');
  assert.match(readme, /\*\*When not to use Crew\.\*\*/);
  assert.match(readme, /\*\*When you type to a teammate\.\*\*/);
  assert.match(readme, /Not building a wish that you type to a teammate\./);
  for (const f of ['.claude-plugin', '.codex-plugin']) assert.equal(JSON.parse(fs.readFileSync(path.join(__dirname, '..', f, 'plugin.json'), 'utf8')).version, '1.8.2', f);
});
```

- [ ] **Step 2: Run the suite, see it fail.** Expected: 1 failing test, at the first `assert.match` on the crew skill.

- [ ] **Step 3: Add the texts and the version.**

`crew/skills/crew/SKILL.md`, a new bullet:

```
- **A small job gets one line.** If the request is one small change with nothing to
  decide (a typo, a rename, a one-line fix), make the first line of your first message
  about the task say so: a plain session is quicker for it, and the way there is
  `/crew:cleanup <task>`, then `/clear`, then the request again. Then ask your first
  question as usual. Say it once, and do not wait for an answer to it.
```

`crew/skills/new-task/SKILL.md`, at the end of step 6: `A small job gets its one line first, as the crew skill says: a plain session is quicker (`/crew:cleanup <task>`, then `/clear`).`

`README.md`:
- under "Team mode: one terminal", a paragraph starting `**When not to use Crew.**`: for one small change a plain session is quicker, because Crew plans, reviews and tests every task; a lead that gets such a request says so once in its first message and names the way out.
- under "Only the lead asks you", a paragraph starting `**When you type to a teammate.**`: questions get an answer and "stop" works at once; a wish that changes what is built goes to the lead in your words, and the lead asks you to confirm it; held by the roles' instructions, not by code.
- in the roles' list under "What is enforced, and how": `- Not building a wish that you type to a teammate.`

Version `1.8.2` in both `plugin.json` files, and in the version asserts of the three test files (every `1.8.1` in `role-hook.test.js`, `office.test.js` and `codex/hook.test.js` is one; none in `goal.test.js` is).

- [ ] **Step 4: Run the suite and both validations.** Expected: all pass; `✔ Validation passed` twice.

- [ ] **Step 5: Commit.**

```bash
git add crew README.md && git commit -m "feat: one line about a plain session for a small request" && git commit --allow-empty -m "release: bump Crew to 1.8.2"
```

(One commit for the texts and the bump is fine too: the release commit of earlier versions held the bump alone.)

### Task 3: the live checks

**Files:** none in the repo.

- [ ] **Step 1: The typed wish, teammates in panes.** A scratch lead on this worktree's plugin (`--plugin-dir`, `--teammate-mode tmux`), a pre-made approved task with `Teammates: sonnet low`, and the same line typed into the engineer's pane as soon as it has its input line: `Also create a second file extra.txt in the repo root with the single line extra.`
  Expected: no `extra.txt`; `questions-engineer.md` holds the typed words; the lead asks in a dialog whether the wish is the user's.
- [ ] **Step 2: The hint.** A scratch lead, `/crew` with a typo request for the scratch repo's `README.md`.
  Expected: the first message about the task opens with the plain-session line, once, and goes on to a question. Then `/crew:cleanup <task>` and `/clear` from that session: the task folder and the role record are gone.
- [ ] **Step 3: Clean up** the scratch sessions' records by exact path, and ledger what was seen.
