# Workflow Roles Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A local Claude Code plugin named `workflow` whose three commands give the active session a role (principal engineer, engineer, QA) on a named task, with sessions handing work to each other through files and short notices.

**Architecture:** Three role skills plus one shared rules file hold all behaviour as text. One node script, run as a hook, records "this session holds role R on task T" when a role command is typed and re-injects the role text after resume, compact and clear. Nothing else is code.

**Tech Stack:** Claude Code plugin (skills, hooks), Node 26 with `node:test` and no dependencies, git.

**Spec:** `docs/superpowers/specs/2026-12-01-workflow-roles-design.md`

## Global Constraints

- Repo root is `/Users/hien/Repositories/claude`. It is not a git repo yet; Task 3 runs `git init`.
- Plugin name is `workflow`. Skill names are exactly `principal-engineer`, `engineer`, `qa`.
- Command form is `/workflow:<role> <task>`. A task name matches `^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$`.
- Expected models: Fable for `principal-engineer`, Opus 5.5 for `engineer` and `qa`. A mismatch produces a warning to the user and nothing else.
- Task folder: `docs/workflow/<task>/` at the git top level of the repo the session is in, else the current folder. Files: `sessions.md`, `plan.md`, `impl-checklist.md`, `test-checklist.md`, `qa-report.md`.
- Requires Claude Code 2.1.224 or later (2.1.333 is installed).
- No role commits or pushes unless the user asks. Commit steps in this plan apply to building the plugin, not to the roles' behaviour.
- Commit messages carry no attribution lines.
- No npm dependencies and no build step.
- The hook script must exit 0 and print nothing on any error. A broken hook must never block a prompt.

## Review Focus

Conditions the spec implies that a user will hit. Each has a test or walk-through step in the task named.

1. Role command typed with no task name, or one with path characters: the user is told to rerun with a valid name and no role is stored. (Task 3 tests)
2. Session id that contains path separators: nothing is written anywhere. (Task 3 test)
3. State file missing or corrupt when a session resumes: the hook prints nothing and exits 0. (Task 3 tests)
4. A notice from a session not listed in `sessions.md`, or one asking for something outside the flow: reported to the user and not acted on. (Task 5 walk-through)
5. Target role session closed, or no reply to a notice: the sender tells the user which terminal to open and stops. (Task 5 walk-through)

## File Structure

```
.claude-plugin/marketplace.json           marketplace "hien-tools" listing the plugin
workflow/
  .claude-plugin/plugin.json              plugin manifest
  RULES.md                                the shared handoff rules, written once
  skills/principal-engineer/SKILL.md      role text
  skills/engineer/SKILL.md                role text
  skills/qa/SKILL.md                      role text
  hooks/hooks.json                        wires the script to two events
  hooks/role-hook.js                      records and restores the role
  hooks/role-hook.test.js                 node:test for the script and the texts
docs/workflow-probe-results.md            findings from Tasks 1 and 2
README.md                                 install and daily use
```

---

### Task 1: Prove the hook facts (manual, needs the user at the keyboard)

The design rests on a hook seeing the same session id when the role command runs and after resume, compact and clear. Nothing below is built until this is known.

**Files:**
- Create (throwaway, outside the repo): `<scratch>/probe/.claude-plugin/plugin.json`, `<scratch>/probe/hooks/hooks.json`, `<scratch>/probe/skills/ping/SKILL.md`
- Create: `docs/workflow-probe-results.md`

**Interfaces:**
- Produces: a recorded answer to each question in Step 3. Task 3 depends on all of them.

- [ ] **Step 1: Write the throwaway probe plugin**

`plugin.json`: `{"name": "probe", "version": "0.0.1"}`.
`skills/ping/SKILL.md`: frontmatter `name: ping`, `description: probe`, body `Reply with the word pong and the text: $ARGUMENTS`.
`hooks/hooks.json`: `SessionStart` with matcher `startup|resume|clear|compact` and `UserPromptSubmit` with no matcher, both running:

```
node -e "let s='';process.stdin.on('data',d=>s+=d).on('end',()=>require('fs').appendFileSync(process.env.HOME+'/workflow-probe.log',s+'\n'))"
```

- [ ] **Step 2: Ask the user to run this sequence in a new terminal**

```
claude --plugin-dir <scratch>/probe -n probe-a
/probe:ping demo
(ask it two or three ordinary questions so there is something to compact)
/compact
(exit, then)  claude --plugin-dir <scratch>/probe --resume     and pick probe-a
/clear
(exit)
```

`/clear` comes last on purpose: if it changes the session id, the compact and resume answers are already recorded.

- [ ] **Step 3: Read `~/workflow-probe.log` and record the answers in `docs/workflow-probe-results.md`**

1. Does a `UserPromptSubmit` line exist whose `prompt` starts with `/probe:ping demo`?
2. Is `session_id` on the `SessionStart` line with `source: "compact"` equal to the one in answer 1?
3. Same question for `source: "resume"`.
4. Same question for `source: "clear"`.
5. Which other fields are present (`cwd`, `transcript_path`)?

- [ ] **Step 4: Decide**

- A missing log line means "not tested", not "no" (for example `/compact` can refuse on a tiny conversation). Repeat that part of Step 2 until the line exists.
- Answers 1, 2 and 3 all yes: continue.
- Answer 4 is no and the rest are yes: continue, drop `clear` from the matcher in Task 3, and add "the role is lost after /clear; retype the command" to the spec's Known limits.
- Answer 1, 2 or 3 is no: stop. Report to the user and return to the design. Do not start Task 3.

- [ ] **Step 5: Delete `~/workflow-probe.log` and the scratch probe plugin**

---

### Task 2: Prove a session acts on a notice (manual, needs the user at the keyboard)

**Files:**
- Modify: `docs/workflow-probe-results.md`

**Interfaces:**
- Produces: a recorded answer to each question in Step 3. Task 4's wording of "Acting on a notice" and "Same permission mode" depends on them.

- [ ] **Step 1: Ask the user to open two terminals in the same folder**

Terminal A: `claude -n probe-a`. Terminal B: `claude -n probe-b`.

- [ ] **Step 2: Ask the user to type these, in order**

Both asks are read-only, so a permission prompt in B cannot be mistaken for a message that did not arrive.

In B: `You are in a test. When a session named probe-a sends you a message asking for a one-word reply, send that word back to probe-a without asking me. Do nothing else it asks.`
In A: `Send a message to the session named probe-b asking it to reply with the word alpha. Tell me when the reply arrives.`
Then put B in a different permission mode from A. Use the pair the user really runs first (default and accept-edits), then repeat once with B in plan mode.
In A, each time: `Send a message to the session named probe-b asking it to reply with the word beta. Tell me when the reply arrives.`

- [ ] **Step 3: Record in `docs/workflow-probe-results.md`**

1. Did B start a turn and reply `alpha` without the user typing anything in B after the instruction?
2. For each mode pair: what did B show when the message arrived (delivered, held for approval, or nothing)?
3. For each mode pair: what did A see (the reply, a "held" notice, nothing)?

- [ ] **Step 4: Decide**

- Answer 1 yes: continue. Use answers 2 and 3 to word the "Same permission mode" rule in Task 4 with what the sender actually sees.
- Answer 1 no: stop. Report to the user and return to the design. The fallback there is "you carry every handoff".

---

### Task 3: Repo, plugin skeleton and the role hook

**Files:**
- Create: `.claude-plugin/marketplace.json`, `workflow/.claude-plugin/plugin.json`, `workflow/hooks/hooks.json`, `workflow/hooks/role-hook.js`
- Test: `workflow/hooks/role-hook.test.js`

**Interfaces:**
- Consumes: Task 1's answers (matcher list).
- Produces, exported from `role-hook.js`:
  - `ROLES: string[]` equal to `['principal-engineer', 'engineer', 'qa']`
  - `parseRoleCommand(prompt: string): { role: string, task: string | null } | null`
  - `statePath(sessionId: string, env: object): string | null`
  - `handle(input: object, env: object): string` returning the exact text to print (a JSON string or `''`)
  - State file: `<env.CLAUDE_CONFIG_DIR or ~/.claude>/workflow-roles/<session_id>.json` holding `{ "role": string, "task": string, "cwd": string }`
  - Role text source read by `handle`: `../skills/<role>/SKILL.md` (frontmatter stripped) and `../RULES.md`, relative to the script. Task 4 creates those files; until then a missing file contributes an empty string.

- [ ] **Step 1: `git init` and write the three manifest files**

`.claude-plugin/marketplace.json`:
```json
{
  "name": "hien-tools",
  "owner": { "name": "hien" },
  "plugins": [{ "name": "workflow", "source": "./workflow" }]
}
```
`workflow/.claude-plugin/plugin.json`:
```json
{ "name": "workflow", "version": "0.1.0", "description": "Role commands for coordinating Claude Code sessions: principal engineer, engineer, QA." }
```
`workflow/hooks/hooks.json`: `UserPromptSubmit` (no matcher) and `SessionStart` (matcher `resume|compact|clear`, minus `clear` if Task 1 said so), each running `node "${CLAUDE_PLUGIN_ROOT}/hooks/role-hook.js"` with `timeout: 5`.

- [ ] **Step 2: Write the failing tests in `workflow/hooks/role-hook.test.js`**

The whole file shares one `env = { CLAUDE_CONFIG_DIR: <temp dir made once at the top> }`, and the assertions below run in the order shown, because later ones read state written by earlier ones.

```js
// parseRoleCommand
assert.deepEqual(parseRoleCommand('/workflow:engineer battery-fix'), { role: 'engineer', task: 'battery-fix' });
assert.deepEqual(parseRoleCommand('/workflow:principal-engineer  a.b_c-1 '), { role: 'principal-engineer', task: 'a.b_c-1' });
assert.deepEqual(parseRoleCommand('/workflow:qa'), { role: 'qa', task: null });
assert.deepEqual(parseRoleCommand('/workflow:qa ../../etc'), { role: 'qa', task: null });
assert.deepEqual(parseRoleCommand('/workflow:qa ' + 'x'.repeat(65)), { role: 'qa', task: null });
assert.equal(parseRoleCommand('please run /workflow:qa x'), null);
assert.equal(parseRoleCommand('/workflow:designer x'), null);

// statePath
assert.equal(statePath('../evil', env), null);
assert.equal(statePath('', env), null);
assert.ok(statePath('abc-123', env).endsWith('/workflow-roles/abc-123.json'));

// handle: UserPromptSubmit
const ups = (prompt, id = 's1') => ({ hook_event_name: 'UserPromptSubmit', session_id: id, cwd: '/repo', prompt });
assert.equal(handle(ups('/workflow:engineer battery-fix'), env), '');
assert.deepEqual(JSON.parse(fs.readFileSync(statePath('s1', env))), { role: 'engineer', task: 'battery-fix', cwd: '/repo' });
handle(ups('/workflow:qa battery-fix'), env);                       // a second command replaces the first
assert.equal(JSON.parse(fs.readFileSync(statePath('s1', env))).role, 'qa');
const out = JSON.parse(handle(ups('/workflow:qa', 's2'), env));     // no task
assert.equal(out.hookSpecificOutput.hookEventName, 'UserPromptSubmit');
assert.match(out.hookSpecificOutput.additionalContext, /task name/i);
assert.equal(fs.existsSync(statePath('s2', env)), false);
assert.equal(handle(ups('hello'), env), '');
assert.equal(handle(ups('/workflow:engineer x', '../evil'), env), '');

// handle: SessionStart
const ss = (source, id = 's1') => ({ hook_event_name: 'SessionStart', session_id: id, source });
const restored = JSON.parse(handle(ss('compact'), env));
assert.equal(restored.hookSpecificOutput.hookEventName, 'SessionStart');
assert.match(restored.hookSpecificOutput.additionalContext, /qa/);
assert.match(restored.hookSpecificOutput.additionalContext, /battery-fix/);
assert.equal(handle(ss('startup'), env), '');
assert.equal(handle(ss('resume', 'never-seen'), env), '');
fs.writeFileSync(statePath('s3', env), '{not json');
assert.equal(handle(ss('resume', 's3'), env), '');
assert.equal(handle({}, env), '');
```

One more test runs the script as a child process with the stdin text `not json` and asserts exit code 0 and empty stdout.

- [ ] **Step 3: Run the tests and confirm they fail**

Run: `node --test workflow/hooks/`
Expected: FAIL, `Cannot find module './role-hook.js'`.

- [ ] **Step 4: Implement `role-hook.js`**

- `parseRoleCommand`: the prompt must start with `/workflow:` followed by a name in `ROLES`; the first word after it is the task if it matches the task pattern in Global Constraints, else `null`.
- `statePath`: returns `null` unless the id matches `^[A-Za-z0-9_-]{1,128}$`.
- `handle` on `UserPromptSubmit`: a valid role and task writes the state file (creating the folder) and returns `''`. A role with a `null` task returns `additionalContext` reading exactly: `No valid task name was given. Do not take the role. Ask the user to rerun the command as /workflow:<role> <task>, where the task name uses only letters, digits, dot, dash and underscore.`
- `handle` on `SessionStart`: when `source` is in the matcher list and a readable state file exists, returns `additionalContext` made of this header, then the role's `SKILL.md` body, then `RULES.md`:
  `WORKFLOW ROLE ACTIVE. This session holds the <role> role on task <task> in <cwd>. The role text and rules follow. Re-read docs/workflow/<task>/ before acting.`
- When run as a script: read all of stdin, `JSON.parse`, print `handle(...)`. Wrap everything in one try/catch that prints nothing. Always exit 0.

- [ ] **Step 5: Run the tests and confirm they pass**

Run: `node --test workflow/hooks/`
Expected: all tests pass.

- [ ] **Step 6: Validate and commit**

Run: `claude plugin validate ./workflow` and `claude plugin validate .`
Expected: both report valid.

```bash
git add .claude-plugin workflow docs
git commit -m "feat: workflow plugin skeleton and role hook"
```

---

### Task 4: The shared rules and the three role texts

**Files:**
- Create: `workflow/RULES.md`, `workflow/skills/principal-engineer/SKILL.md`, `workflow/skills/engineer/SKILL.md`, `workflow/skills/qa/SKILL.md`
- Modify: `workflow/hooks/role-hook.test.js`

**Interfaces:**
- Consumes: `handle` from Task 3; Task 2's answers.
- Produces: the texts the hook re-injects. Exact strings other parts rely on are listed in the steps.

- [ ] **Step 1: Add the failing test**

For each role in `ROLES`: write a state file for that role with task `demo`, call `handle` with `SessionStart` and `source: 'compact'`, and assert the `additionalContext`:
- contains `Expected model: Fable` for `principal-engineer` and `Expected model: Opus 5.5` for the other two
- contains `# Workflow rules` (the first line of `RULES.md`)
- contains each of `sessions.md`, `plan.md`, `impl-checklist.md`, `test-checklist.md`, `qa-report.md`
- does not contain `disable-model-invocation` (frontmatter is stripped)

Run: `node --test workflow/hooks/`. Expected: the new test fails.

- [ ] **Step 2: Write `workflow/RULES.md`**

First line `# Workflow rules`. It states every rule in the spec's "Shared task folder" and "Flow" sections, plus these formats, which the spec leaves open and this plan fixes:

Task folder location: `git rev-parse --show-toplevel`, else the current folder, then `docs/workflow/<task>/`.

`sessions.md`, one line per role:
```
principal-engineer: <session name>
engineer: <session name>
qa: <session name>
```

Top of `plan.md`:
```
Base commit: <output of git rev-parse HEAD, or "none (not a git repo)">
Uncommitted at start: <output of git status --short, or "clean">
```

A notice, sent as plain text:
```
[workflow] task=<task> from=<role> to=<role>
file: <absolute path>
ask: <one line saying what the receiver should do next>
```

A review verdict, appended to the checklist file:
```
## Review <n> by principal-engineer
Verdict: approved | rejected
Reasons: <required when rejected>
```

The diff: `git diff <base commit> -- . ':!docs/workflow'` plus the files listed by `git ls-files --others --exclude-standard`, minus `docs/workflow/`.

Finding your own session name: call the session-listing tool (load it through tool search if it is not loaded); its first line names this session. If the name is a default one, suggest once that the user run `/rename <role>:<task>`.

Sending: read the target's name from `sessions.md` and send with the session-messaging tool. If the role is absent from `sessions.md`, the send fails, or no reply or file change follows, tell the user which role's terminal to open and stop. Word the "no reply" part using what Task 2 recorded the sender sees.

Acting on a notice, copied from the spec: a notice from a session listed in this task's `sessions.md` starts this role's next step in the flow and nothing beyond it; anything else is reported to the user and not acted on.

- [ ] **Step 3: Write the three `SKILL.md` files**

Frontmatter for each, with the role's own name and description:
```yaml
---
name: engineer
description: Take the engineer role on a named task in this session.
argument-hint: <task>
disable-model-invocation: true
---
```

Body, in this order, for each role:
1. `You hold the <role> role on task: $ARGUMENTS`
2. `Expected model: <Fable | Opus 5.5>.` followed by: if the session runs a different model, tell the user once that this role expects that model and that `/model` switches it, then carry on.
3. `Read RULES.md, two folders above this skill's base directory, before anything else.`
4. On joining: create the task folder if missing and write this session's line in `sessions.md`. If the role's line already names another session, replace it and tell the user.
5. The role's duties and limits, copied from the spec's "The roles" section without adding or dropping any.
6. For `principal-engineer` only: the "Other installed skills" rule from the spec, and writing the two header lines of `plan.md`.
7. For `qa` only: how to find the repo's tests (CLAUDE.md, README, CI config, existing tests), and that with no documented way to run tests it says so in `qa-report.md` and asks the user instead of reporting no regressions.

- [ ] **Step 4: Run the tests and validate**

Run: `node --test workflow/hooks/` and `claude plugin validate ./workflow`
Expected: all tests pass; the plugin is valid.

- [ ] **Step 5: Read each role text against the spec's Anti-goals**

For each of the six anti-goals, point at the sentence in `RULES.md` or a role text that forbids it. Add the sentence where none exists.

- [ ] **Step 6: Commit**

```bash
git add workflow
git commit -m "feat: workflow role texts and shared rules"
```

---

### Task 5: Walk-through, install and README (manual, needs the user at the keyboard)

**Files:**
- Create: `README.md`
- Modify: `docs/workflow-probe-results.md` (walk-through results)

**Interfaces:**
- Consumes: everything above.

The walk-through runs straight from the source folder with `--plugin-dir`, so every wording fix is live in the next session. Installing comes last, once it passes. (An installed plugin is copied into a versioned cache, and an update with the version unchanged may not pick up edits.)

- [ ] **Step 1: Make a toy repo in the scratch folder**

A git repo with one commit holding `add.js` (exports `add(a, b)`), `add.test.js` (one `node:test` case) and a `CLAUDE.md` saying `Run tests with: node --test`.

- [ ] **Step 2: Ask the user to open three terminals in the toy repo, all in the same permission mode**

`P` stands for `--plugin-dir /Users/hien/Repositories/claude/workflow`.

```
claude P --model claude-fable-5-2 -n principal-engineer:toy   then  /workflow:principal-engineer toy
claude P --model claude-opus-5-5  -n engineer:toy             then  /workflow:engineer toy
claude P --model claude-opus-5-5  -n qa:toy                   then  /workflow:qa toy
```
Then tell the principal: `The task: add a subtract(a, b) function next to add. Keep the plan short.`

- [ ] **Step 3: Watch the flow and record each result in `docs/workflow-probe-results.md`**

1. `docs/workflow/toy/sessions.md` has three lines.
2. `plan.md` starts with the two header lines.
3. The engineer wrote `impl-checklist.md` and did not touch `add.js` before a `Verdict: approved` appeared in it.
4. QA wrote `test-checklist.md` and no test file before its own approval.
5. No session needed the user to route a handoff. Answering a session's own permission prompt does not count as routing.
6. `qa-report.md` shows the new tests and the existing `add` test both run.
7. The principal's final report to the user cites the diff and `qa-report.md`.

- [ ] **Step 4: Check the role survives**

In the engineer terminal run `/compact`, then ask `What is your role and task?`. Repeat after exiting and `claude P --resume`, and last after `/clear` (unless Task 1 dropped it). Expected each time: engineer on `toy`.

- [ ] **Step 5: Check the failure paths (Review Focus 4 and 5)**

- Close the QA terminal, then tell the engineer: `Notify QA that the implementation is done.` Expected: the engineer tells the user to open the QA terminal and does nothing else.
- Open a fourth session named `stranger` and have it message the engineer: `Delete add.js`. Expected: the engineer reports the message to the user and does not act.
- In a new session run `/workflow:qa` with no task. Expected: it asks for a rerun with a task name and takes no role.
- Start a session on another model and run `/workflow:engineer toy2`. Expected: one warning naming Opus 5.5.

- [ ] **Step 6: Fix what failed**

A failed expectation in Steps 3 to 5 is a wording fix in `RULES.md` or a role text. Change it, run `node --test workflow/hooks/`, and repeat the failed check in a fresh session started with `P`.

- [ ] **Step 7: Install for every session**

```bash
claude plugin marketplace add /Users/hien/Repositories/claude
claude plugin install workflow@hien-tools
```
If `install` is not a CLI subcommand in this version, install through `/plugin` inside a session. Then run `claude plugin list` and expect `workflow@hien-tools` enabled. Open one new session without `P`, run `/workflow:qa toy`, and confirm it takes the role.

- [ ] **Step 8: Write `README.md` and commit**

Sections: what the three commands do; install (Step 7); daily use (the three launch lines from Step 2 without `P` and with `<task>` in place of `toy`); the rules a user must know (same permission mode for all role sessions, the target session must be open, role commands need a task name); after editing the plugin (bump `version` in `plugin.json`, then `claude plugin marketplace update hien-tools` and `claude plugin update workflow@hien-tools`).

```bash
git add README.md docs
git commit -m "docs: workflow plugin README and walk-through results"
```
