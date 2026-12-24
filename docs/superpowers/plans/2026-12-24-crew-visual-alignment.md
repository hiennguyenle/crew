# Crew 2.0.0: The Lead's Alignment Page Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** On a new team task the lead shows the user a page at each confirmation, the plugin holds the plan and the start until it has, and superpowers is installed with Crew.

**Architecture:** The lead runs the page server of the superpowers brainstorming skill with the task folder as its project folder, so pages land in `<task>/.superpowers/brainstorm/<id>/content/`. A new module `crew/hooks/pages.js` answers two questions from the files alone: was a page shown (or is there a reason for none), and is a page server of this task still running. `role-hook.js` and `start.js` ask the first before the plan and the start; `name.js`, `start.js`, `cleanup.js` and the close ask the second and stop the server. The "Requirements" section moves to `crew/rules/requirements.md`, read on demand like the five parts of 1.9.0.

**Tech Stack:** Node (no dependencies), `node:test`, Claude Code plugin manifests, the superpowers visual companion (7.0.2 read for this plan).

**Spec:** `docs/superpowers/specs/2026-12-24-crew-visual-alignment-design.md`

## Global Constraints

- Claude Code only. The Codex hook's plan guard (`crew/codex/guards.js`, `crew/codex/hook.js`) is not touched; a Codex lead works in text.
- The lead writes no product code and runs nothing of the product. The one thing it runs is the skill's page server.
- A page is a file `*.html` in `<task folder>/.superpowers/brainstorm/<any>/content/`. "No page" is the file `<task folder>/idle/no-page` holding at least one non-blank line.
- The gates apply only where they apply today: a lead of a team (`mode: 'team'`), a task that is not onboarded, and a machine where `hasBrainstorming(env)` is true.
- `hasBrainstorming(env)` and the "superpowers is not installed" path stay in the code in every case: the test suite and a lead started with `--plugin-dir` reach them. Task 1 decides only what the README says about that path.
- The page server runs with `SUPERPOWERS_DISABLE_TELEMETRY=1`, bound to `127.0.0.1`.
- The plugin stops a page server only after the check the skill's own stop script makes: the pid in `state/server.pid` must be a process whose command line holds `--brainstorm-server-id=<the id in state/server-instance-id>`.
- The plugin, not the lead, stops the server: when the task gets its name (the folder is renamed under the server otherwise), when the start is approved, when the task is closed and when it is cleaned up. "Closed" is read from the files at the end of the lead's turn, never from a write hook: a lead writes `done.md` through the shell.
- A new team task is marked when the plugin first tells its lead to work it out: the file `<task folder>/idle/aligning`. The start is held by that mark, so a task planned under an older Crew, which has none, is never held.
- Typing `/crew` is the user's yes to the page. The skill's guide says to offer the companion first, and to keep requirements and conceptual choices in the terminal: on a crew task neither holds, and the rules say so.
- `crew/RULES.md` stays under 50,000 characters; a stub stays under 750.
- Whole suite: `node --test crew/hooks/*.test.js crew/codex/*.test.js`. Validations: `claude plugin validate crew` and `claude plugin validate .`.
- No push, pull request or merge without the user's go-ahead. One download is allowed: superpowers, with its marketplace index, into a scratch settings folder (Task 1).
- Version strings change in Task 5 only.

## Review Focus

- The lead writes `plan.md` through the shell (`cat > plan.md`), which no write hook sees, with or without having invoked the skill: the start must still be held until the skill was invoked and a page or a reason exists. Test in Task 2.
- A task planned under 1.9.0 (it has `idle/brainstormed`, no page, no mark) meets 2.0.0 at its start: it must not be held. Test in Task 2.
- `idle/no-page` exists but is empty or blank: that is no reason. Test in Task 2.
- A stale `server.pid` now belongs to another program: it must never be signalled. Test in Task 3.
- The task is named while its page server runs: the server is stopped before the folder moves. Test in Task 3.

---

### Task 1: Superpowers comes with Crew

**Files:**
- Modify: `crew/.claude-plugin/plugin.json`
- Modify: `.claude-plugin/marketplace.json`
- Modify: `README.md` (the install and update part, and "Requirements through the brainstorming skill")
- Test: `crew/hooks/role-hook.test.js`

**Interfaces:**
- Produces: a fact for Task 4's README text, written to the ledger as `Task 1: seen: <what Claude Code does when superpowers is missing, and when it is disabled>`.

- [ ] **Step 1: Write the failing test** (append to `crew/hooks/role-hook.test.js`)

```js
test('2.0.0: superpowers is a declared dependency of Crew', () => {
  const manifest = JSON.parse(readPlugin('.claude-plugin', 'plugin.json'));
  assert.deepEqual(manifest.dependencies, ['superpowers@claude-plugins-official']);
  const market = JSON.parse(readPlugin('..', '.claude-plugin', 'marketplace.json'));
  assert.deepEqual(market.allowCrossMarketplaceDependenciesOn, ['claude-plugins-official']);
});
```

- [ ] **Step 2: Run it**

Run: `node --test --test-name-pattern "2.0.0: superpowers is a declared" crew/hooks/role-hook.test.js`
Expected: FAIL, `undefined` is not `['superpowers@claude-plugins-official']`.

- [ ] **Step 3: Add the two fields.** `"dependencies": ["superpowers@claude-plugins-official"]` in `crew/.claude-plugin/plugin.json`, and `"allowCrossMarketplaceDependenciesOn": ["claude-plugins-official"]` at the top level of `.claude-plugin/marketplace.json`. No version range.

- [ ] **Step 4: Run the test and both validations**

Expected: PASS, and `✔ Validation passed` twice. If a validation rejects a field, stop and read the plugins reference before going on (`https://code.claude.com/docs/en/plugins-reference`); a field name spelled otherwise there is a ruling.

- [ ] **Step 5: Crew still loads from a folder.** Every live check of Task 5 starts a lead with `--plugin-dir`. Start one such scratch lead in a private tmux server in the scratch repo, with `--plugin-dir /Users/hien/Repositories/claude-25/crew`, and type `/crew:status`. Expected: the plugin's own answer, `Crew status: this session holds no crew role, so it has no task.` Stop the server and remove the run's records by exact path. If Crew does not load this way, stop here: how the live checks can run is then a question for the user.

- [ ] **Step 6: The scratch check.** In a new folder under the session's scratchpad, never in `~/.claude`:

```bash
export CLAUDE_CONFIG_DIR=<scratchpad>/dep20/cfg
claude plugin marketplace add /Users/hien/Repositories/claude-25
claude plugin install crew@hien-tools
claude plugin list
claude plugin disable superpowers@claude-plugins-official
claude plugin list
```

Expected: after the install, the list shows `crew` and `superpowers`, both enabled. Write to the ledger what each command printed in one line each, and what the last list says about `crew`. If the install says the marketplace `claude-plugins-official` is unknown, add it (`claude plugin marketplace add anthropics/claude-plugins-official`), install again, and record that a user needs that marketplace. If the commands cannot run without a login in a scratch folder, record that as a ruling and take the behaviour from the documentation. Afterwards remove `<scratchpad>/dep20` by its literal path.

- [ ] **Step 7: README.** Under the install commands, say that installing or updating Crew installs superpowers with it, that Crew does not load while superpowers is disabled (with the line Claude Code shows, as seen in Step 6), and how to enable it again. Keep the sentence about a machine without superpowers only if Step 6 showed a user can still get there.

- [ ] **Step 8: Commit**

```bash
git add crew/.claude-plugin/plugin.json .claude-plugin/marketplace.json README.md crew/hooks/role-hook.test.js
git commit -m "feat: superpowers is installed with Crew"
```

---

### Task 2: The plan and the start wait for a page

**Files:**
- Create: `crew/hooks/pages.js`
- Modify: `crew/hooks/role-hook.js` (`requirementsLine` near line 780, its two callers near 973 and 1070, `onWrite` near 1922)
- Modify: `crew/hooks/start.js` (`held`, line 24)
- Test: `crew/hooks/pages.test.js` (new), `crew/hooks/role-hook.test.js`

**Interfaces:**
- Produces, in `crew/hooks/pages.js`:
  - `pagesIn(dir: string): string[]`: full paths of the page files of the task folder `dir`, oldest first.
  - `noPageFile(dir: string): string`: `<dir>/idle/no-page`.
  - `shown(dir: string): boolean`: a page exists, or the no-page file holds a non-blank line.
  - `markPlanMode(dir: string): void`: writes the no-page file with the line `plan mode: Claude Code lets a lead in plan mode run nothing, so no page could be shown` unless `shown(dir)`.
- Changes: `requirementsLine(state, env, input = {})` takes the hook input for `input.permission_mode`, and writes the mark `<dir>/idle/aligning` (empty) whenever it returns the line for a machine with superpowers.
- Changes: `brainstormedIn(dir: string): boolean` is exported from `role-hook.js` for `start.js`.

- [ ] **Step 1: Write the failing unit test** (`crew/hooks/pages.test.js`, starting with `require('./test-tmp.js')` like the other test files)

```js
test('a page is an html file in the content folder of a brainstorm session of the task', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'crew-pages-'));
  assert.deepEqual(pagesIn(dir), []);
  assert.equal(shown(dir), false);
  const content = path.join(dir, '.superpowers', 'brainstorm', '12-34', 'content');
  fs.mkdirSync(content, { recursive: true });
  fs.writeFileSync(path.join(content, 'notes.txt'), 'x');
  assert.equal(shown(dir), false);
  fs.writeFileSync(path.join(content, 'ways.html'), '<h2>x</h2>');
  assert.deepEqual(pagesIn(dir), [path.join(content, 'ways.html')]);
  assert.equal(shown(dir), true);
});

test('a no-page file counts only with a reason in it', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'crew-pages-'));
  fs.mkdirSync(path.join(dir, 'idle'));
  fs.writeFileSync(noPageFile(dir), ' \n');
  assert.equal(shown(dir), false);
  fs.writeFileSync(noPageFile(dir), 'the user asked for no page\n');
  assert.equal(shown(dir), true);
});

test('plan mode is written as the reason once, and never over a reason that is there', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'crew-pages-'));
  markPlanMode(dir);
  assert.match(fs.readFileSync(noPageFile(dir), 'utf8'), /^plan mode: /);
  fs.writeFileSync(noPageFile(dir), 'the user asked for no page\n');
  markPlanMode(dir);
  assert.equal(fs.readFileSync(noPageFile(dir), 'utf8'), 'the user asked for no page\n');
});
```

- [ ] **Step 2: Run it.** `node --test crew/hooks/pages.test.js`. Expected: FAIL, cannot find module `./pages.js`.

- [ ] **Step 3: Implement the four functions in `crew/hooks/pages.js`.** Every read is wrapped: a folder that cannot be read has no pages. `markPlanMode` creates `idle/` when it is missing.

- [ ] **Step 4: Run it.** Expected: PASS, 3 tests.

- [ ] **Step 5: Write the failing hook tests** (append to `crew/hooks/role-hook.test.js`; the machine with superpowers is set up as in the `0.50.0` test above it)

```js
test('2.0.0: plan.md of a new team task waits for a page, or for a line that says why there is none', () => {
  const withSkill = { ...tenv, CLAUDE_CONFIG_DIR: fs.mkdtempSync(path.join(os.tmpdir(), 'crew-pg-')) };
  fs.mkdirSync(path.join(withSkill.CLAUDE_CONFIG_DIR, 'plugins'), { recursive: true });
  fs.writeFileSync(path.join(withSkill.CLAUDE_CONFIG_DIR, 'plugins', 'installed_plugins.json'), JSON.stringify({ plugins: { 'superpowers@claude-plugins-official': [{ scope: 'user' }] } }));
  const said = (out) => (out ? JSON.parse(out).hookSpecificOutput : {});
  const lead = (id, task, extra = {}) => {
    const on = (hook, more) => handle({ hook_event_name: hook, session_id: id, cwd: trepo, ...extra, ...more }, withSkill);
    const note = said(on('UserPromptSubmit', { prompt: `/crew ${task}` })).additionalContext;
    const dir = JSON.parse(fs.readFileSync(statePath(id, withSkill))).dir;
    const write = () => said(on('PreToolUse', { tool_name: 'Write', tool_input: { file_path: path.join(dir, 'plan.md'), content: 'Start: not approved\n' } })).permissionDecisionReason || '';
    return { on, note, dir, write };
  };
  const a = lead('20202020-aaaa-4bbb-8ccc-000000000001', 'pg20');
  // The note keeps its opening words and names the rules, the layout and the no-page file by their full paths.
  assert.match(a.note, /REQUIREMENTS: before you say anything else about the task, invoke the skill superpowers:brainstorming with the Skill tool/);
  for (const p of [plugin('rules', 'requirements.md'), plugin('pages', 'align.html'), path.join(a.dir, 'idle', 'no-page')]) assert.ok(a.note.includes(p), p);
  assert.ok(fs.existsSync(path.join(a.dir, 'idle', 'aligning')), 'the new task is marked');
  a.on('PreToolUse', { tool_name: 'Skill', tool_input: { skill: 'superpowers:brainstorming' } });
  assert.match(a.write(), /waits for a page/);
  assert.ok(a.write().includes(path.join(a.dir, 'idle', 'no-page')));
  fs.writeFileSync(path.join(a.dir, 'idle', 'no-page'), ' \n');
  assert.match(a.write(), /waits for a page/);
  fs.writeFileSync(path.join(a.dir, 'idle', 'no-page'), 'the user asked for no page\n');
  assert.equal(a.write(), '');
  fs.rmSync(path.join(a.dir, 'idle', 'no-page'));
  const content = path.join(a.dir, '.superpowers', 'brainstorm', '12-34', 'content');
  fs.mkdirSync(content, { recursive: true });
  assert.match(a.write(), /waits for a page/);
  fs.writeFileSync(path.join(content, 'design.html'), '<h2>x</h2>');
  assert.equal(a.write(), '');
  // Plan mode: the plugin writes the reason itself, and the note says that there is no page.
  const b = lead('20202020-aaaa-4bbb-8ccc-000000000002', 'pg21', { permission_mode: 'plan' });
  assert.match(b.note, /This session is in plan mode/);
  assert.match(fs.readFileSync(path.join(b.dir, 'idle', 'no-page'), 'utf8'), /^plan mode: /);
  b.on('PreToolUse', { tool_name: 'Skill', tool_input: { skill: 'superpowers:brainstorming' } });
  assert.equal(b.write(), '');
  // A machine without superpowers has neither gate.
  const C = '20202020-aaaa-4bbb-8ccc-000000000003';
  ctx(tprompt('/crew pg22', C));
  assert.equal(pre('Write', { session_id: C }, { file_path: path.join(stateOf(C).dir, 'plan.md'), content: 'x' }), '');
});

test('2.0.0: the start is held too, for a plan that reached the folder past the write hook', () => {
  const id = '20202020-aaaa-4bbb-8ccc-000000000004';
  lead19('pg23', id, GOAL19.replace('Start: approved by the user', 'Start: not approved'));
  const dir = rdir('pg23');
  const ask = () => {
    const out = handle({ hook_event_name: 'PreToolUse', session_id: id, cwd: rrepo, tool_name: 'AskUserQuestion', tool_input: { questions: [{ question: 'Start Crew task pg23?', options: [{ label: 'Start' }, { label: 'Not yet' }] }] } }, tenv);
    return (out && JSON.parse(out).hookSpecificOutput.permissionDecisionReason) || '';
  };
  fs.mkdirSync(path.join(dir, 'idle'), { recursive: true });
  // A task planned under an older Crew has the skill's mark and no other: nothing new is asked of it.
  fs.writeFileSync(path.join(dir, 'idle', 'brainstormed'), '');
  assert.equal(ask(), '');
  fs.rmSync(path.join(dir, 'idle', 'brainstormed'));
  // A new task carries the plugin's mark from its first note. Its plan came through the shell, and the skill was never invoked.
  fs.writeFileSync(path.join(dir, 'idle', 'aligning'), '');
  assert.match(ask(), /The start is not asked yet: task pg23 was not worked out through the skill superpowers:brainstorming/);
  fs.writeFileSync(path.join(dir, 'idle', 'brainstormed'), '');
  assert.match(ask(), /The start is not asked yet: no page was shown for task pg23/);
  assert.ok(ask().includes(path.join(dir, 'idle', 'no-page')));
  fs.writeFileSync(path.join(dir, 'idle', 'no-page'), 'planned before Crew 2.0.0\n');
  assert.equal(ask(), '');
});
```

- [ ] **Step 6: Run them.** `node --test --test-name-pattern "2.0.0" crew/hooks/role-hook.test.js`. Expected: FAIL in both new tests (the note names no path; the write is not refused).

- [ ] **Step 7: Implement.**
  - `requirementsLine(state, env, input = {})`: the line keeps its first words. After them it says: read `rulesFile('requirements')` first; at each confirmation the user gets a page, laid out as `pluginFile('pages', 'align.html')`, together with the question dialog; the plugin refuses `plan.md` until the skill was invoked and a page was shown, or `pages.noPageFile(dir)` says in one line why there is none. When `input.permission_mode === 'plan'` it calls `pages.markPlanMode(state.dir)` and says instead of the page sentence: `This session is in plan mode, where you can run nothing: no page for this task, work it out in text. The plugin wrote <no-page file>.` Both callers pass `input`.
  - `onWrite`: after the brainstorming refusal, for the same file and `plansAnew(state) && hasBrainstorming(env) && !pages.shown(state.dir)`: deny with `plan.md of task <task> waits for a page: the user sees each confirmation on a page (<rules file>), and none was shown for this task. Show the design on a page and ask for its approval again, then write plan.md. Only if the user wants no page, cannot open one where they sit, or this session was in plan mode: write <no-page file> with one line saying why, then write plan.md.`
  - `start.js` `held(state)`: after the check of the first line, only when `<dir>/idle/aligning` exists. Not `brainstormedIn(state.dir)`: `{ no: 'task <task> was not worked out through the skill superpowers:brainstorming (<rules file>). Invoke it with the Skill tool, work the task out with the user through it, then ask for the start.' }`. Else not `pages.shown(state.dir)`: `{ no: 'no page was shown for task <task>, and <no-page file> does not say why. Show the design on a page and ask for its approval (<rules file>), or write that file with one line of reason.' }`.

- [ ] **Step 8: Run the whole suite.** The `0.50.0` test now needs a page where it expects the plan to pass after the skill was invoked: give it one (a file in a `content` folder for the first lead, a no-page line for the second) and change nothing else in it. Expected: every test passes.

- [ ] **Step 9: Commit**

```bash
git add crew/hooks/pages.js crew/hooks/pages.test.js crew/hooks/role-hook.js crew/hooks/start.js crew/hooks/role-hook.test.js
git commit -m "feat: the plan and the start wait for a page"
```

---

### Task 3: The plugin stops the task's page server

**Files:**
- Modify: `crew/hooks/pages.js`
- Modify: `crew/hooks/name.js` (before `fs.renameSync(dir, to)`, line 36)
- Modify: `crew/hooks/start.js` (`after`, where the approval is written)
- Modify: `crew/hooks/cleanup.js` (`remove`, before the folder is removed)
- Modify: `crew/hooks/role-hook.js` (`onStop`, line 2040: the end of the lead's turn)
- Test: `crew/hooks/pages.test.js`

**Interfaces:**
- Consumes: `pagesIn`, `shown` from Task 2 (unchanged).
- Produces: `stopServers(dir: string, opts?: { commandOf?: (pid: number) => string }): number`: stops every page server of the task folder and returns how many it stopped. It never throws. `commandOf` defaults to `ps -ww -p <pid> -o command=`.

- [ ] **Step 1: Write the failing tests** (append to `crew/hooks/pages.test.js`)

```js
const { spawn } = require('node:child_process');
const { once } = require('node:events');
const crypto = require('node:crypto');
// A stand-in for the skill's server: a process whose command line carries the instance id, and its two state files.
const server = (dir, { withId = true } = {}) => {
  const id = crypto.randomBytes(16).toString('hex');
  const state = path.join(dir, '.superpowers', 'brainstorm', `1-${id.slice(0, 6)}`, 'state');
  fs.mkdirSync(state, { recursive: true });
  const child = spawn(process.execPath, ['-e', 'setTimeout(() => {}, 60000)', '--', ...(withId ? [`--brainstorm-server-id=${id}`] : [])], { stdio: 'ignore' });
  fs.writeFileSync(path.join(state, 'server.pid'), String(child.pid));
  fs.writeFileSync(path.join(state, 'server-instance-id'), id);
  return { child, state };
};
const alive = (pid) => { try { process.kill(pid, 0); return true; } catch { return false; } };

test('the page server of a task is stopped, and its state says so', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'crew-pages-'));
  const { child, state } = server(dir);
  const gone = once(child, 'exit');
  assert.equal(stopServers(dir), 1);
  await gone;
  assert.ok(!fs.existsSync(path.join(state, 'server.pid')));
  assert.match(fs.readFileSync(path.join(state, 'server-stopped'), 'utf8'), /"reason":"crew"/);
  assert.equal(stopServers(dir), 0);
});

test('a pid that is not this task\'s page server is never signalled', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'crew-pages-'));
  const { child, state } = server(dir, { withId: false });
  try {
    assert.equal(stopServers(dir), 0);
    assert.ok(alive(child.pid));
    assert.ok(!fs.existsSync(path.join(state, 'server.pid')), 'the stale pid file is taken away');
    // A pid file that holds no number, and an id that is no id, are left alone too.
    fs.writeFileSync(path.join(state, 'server.pid'), '1; rm -rf /');
    assert.equal(stopServers(dir), 0);
  } finally {
    child.kill();
  }
});

test('the server is stopped when the task is named, started, closed and cleaned up', async () => {
  const { statePath, taskDir, handle } = require('./role-hook.js');
  const root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'crew-pages-')));
  const env = { CLAUDE_CONFIG_DIR: path.join(root, 'cfg'), CREW_HOME: path.join(root, 'home'), CLAUDE_CODE_EXPERIMENTAL_AGENT_TEAMS: '1' };
  const repo = path.join(root, 'repo');
  fs.mkdirSync(repo);
  require('node:child_process').execFileSync('git', ['init', '-q', repo]);
  const plan = 'Start: not approved\nBase commit: none\nUncommitted at start: clean\nGoal: The watch shows the time.\n\n## Done when\n- [ ] 1. It shows the time.\n\n## Task\nx\n';
  const make = (id, task, extra = {}) => {
    const dir = taskDir(repo, task, env);
    fs.mkdirSync(path.join(dir, 'idle'), { recursive: true });
    fs.writeFileSync(path.join(dir, 'plan.md'), plan);
    fs.mkdirSync(path.dirname(statePath(id, env)), { recursive: true });
    fs.writeFileSync(statePath(id, env), JSON.stringify({ role: 'lead', task, mode: 'team', cwd: repo, dir, ...extra }));
    return dir;
  };
  // Named: the folder moves, so the server goes first.
  const N = '30303030-aaaa-4bbb-8ccc-000000000001';
  const working = make(N, 'task-1234', { unnamed: true });
  fs.writeFileSync(path.join(working, 'idle', 'unnamed'), '');
  const one = server(working);
  let gone = once(one.child, 'exit');
  assert.equal(require('./name.js').rename(working, N, 'clock', env).task, 'clock');
  await gone;
  // Started: the user picked Start.
  const S = '30303030-aaaa-4bbb-8ccc-000000000002';
  const started = make(S, 'tick');
  const two = server(started);
  gone = once(two.child, 'exit');
  const q = 'Start Crew task tick?';
  const state = JSON.parse(fs.readFileSync(statePath(S, env), 'utf8'));
  assert.match(require('./start.js').after({ tool_input: { questions: [{ question: q }] }, tool_response: { answers: { [q]: 'Start' } } }, state), /^CREW START: the user approved/);
  await gone;
  // Closed: the files say so, whoever wrote done.md and however. Seen at the end of the lead's turn.
  for (const [file, text] of Object.entries({ 'impl-checklist.md': '- [x] 1. a\n\n## Review 1 by lead\nVerdict: approved\n\n## Implementation done\n', 'test-checklist.md': '- [x] T1\n\n## Review 1 by lead\nVerdict: approved\n', 'qa-report.md': 'Verdict: pass\n', 'done.md': 'Done: 2026-12-24 10:00 by the lead\n' })) fs.writeFileSync(path.join(started, file), text);
  fs.writeFileSync(path.join(started, 'plan.md'), fs.readFileSync(path.join(started, 'plan.md'), 'utf8').replace('- [ ] 1.', '- [x] 1.'));
  const late = server(started);
  gone = once(late.child, 'exit');
  handle({ hook_event_name: 'Stop', session_id: S, cwd: repo }, env);
  await gone;
  // Cleaned up: the folder goes, and no server is left behind it.
  const three = server(started);
  gone = once(three.child, 'exit');
  require('./cleanup.js').remove(repo, 'tick', env);
  await gone;
  assert.ok(!fs.existsSync(started));
});
```

- [ ] **Step 2: Run them.** `node --test crew/hooks/pages.test.js`. Expected: FAIL, `stopServers is not a function`.

- [ ] **Step 3: Implement `stopServers`.** For each folder in `<dir>/.superpowers/brainstorm/` with a `state/server.pid`: the pid must match `/^\d{1,10}$/` and the id `/^[A-Za-z0-9_-]{32,64}$/`, else the two files are removed and nothing is signalled. The command line of the pid must contain ` --brainstorm-server-id=<id>` followed by a space or the end; then `process.kill(pid, 'SIGTERM')`, remove `server.pid`, `server-instance-id`, `server-info`, and write `server-stopped` as `{"reason":"crew","timestamp":<seconds>}`. A pid that fails the check is stale: remove the two files, write `server-stopped` with reason `stale_pid`, signal nothing. Where `ps` cannot be run, nothing is stopped; add `// shortcut: no ps (Windows) means no stop here, the server's own idle timeout ends it; upgrade if Crew ever runs there`.

- [ ] **Step 4: Call it** in `name.js` (only when the folder really moves, before the rename), in `start.js` `after` (after the approval is written), in `cleanup.js` `remove` (before the folder is removed) and in `role-hook.js` `onStop`, when the status it already computes says the task is done. Each call is wrapped so that a failure changes nothing else.

- [ ] **Step 5: Run `crew/hooks/pages.test.js`, then the whole suite.** Expected: every test passes, and `ps -ax | grep brainstorm-server-id` shows no process left by the tests.

- [ ] **Step 6: Commit**

```bash
git add crew/hooks/pages.js crew/hooks/pages.test.js crew/hooks/name.js crew/hooks/start.js crew/hooks/cleanup.js crew/hooks/role-hook.js
git commit -m "feat: the plugin stops the task's page server"
```

---

### Task 4: The rules, the layout and the texts

**Files:**
- Create: `crew/rules/requirements.md`
- Create: `crew/pages/align.html`
- Modify: `crew/RULES.md` (the `## Requirements` section becomes a stub)
- Modify: `crew/hooks/brief.js` (`applies`, line 107)
- Modify: `crew/skills/crew/SKILL.md` (lines 33 to 36), `crew/skills/new-task/SKILL.md` (line 29), `crew/skills/lead/SKILL.md` (line 110, only if its size guard in the tests allows a clause)
- Modify: `README.md` ("Requirements through the brainstorming skill")
- Test: `crew/hooks/role-hook.test.js`, `crew/hooks/brief.test.js`

**Interfaces:**
- Consumes: the paths Task 2's note names (`rules/requirements.md`, `pages/align.html`), and Task 1's ledger line for the README.

- [ ] **Step 1: Write the failing tests** (append to `crew/hooks/role-hook.test.js`; add `requirements: ['Requirements']` to `ON_DEMAND` so the 1.9.0 test of the stubs covers the new file)

```js
test('2.0.0: the requirements rules are read on demand and say how the page works', () => {
  const rules = readPlugin('RULES.md');
  const part = readPlugin('rules', 'requirements.md').replace(/\s+/g, ' ');
  // What moved keeps its words, and is no longer in RULES.md.
  for (const phrase of ['**The design is `plan.md`**', '**The design approval is not the start.**', "**The skill's next step is not taken.**"]) {
    assert.ok(part.includes(phrase), phrase);
    assert.ok(!rules.includes(phrase), `RULES.md still holds: ${phrase}`);
  }
  assert.doesNotMatch(part, /no mockup server/);
  // The page rules, each by the sentence a lead acts on.
  for (const re of [
    /You build and run nothing of the product/,
    /The one thing you run is the skill's page server/,
    /Typing `\/crew` is the user's yes to the page: you make no offer and wait for no answer/,
    /also where the skill's guide would keep a question in the terminal/,
    /what you understood, the ways to do it, and the design/,
    /The answer counts in the question dialog/,
    /the question itself says that a page is open and gives its address/,
    /Nothing on the page can be clicked/,
    /`idle\/no-page`/,
    /SUPERPOWERS_DISABLE_TELEMETRY=1/,
    /with the task folder as `--project-dir`/,
    /never `--host 0\.0\.0\.0`/,
    /You do not stop the page server: the plugin does/,
    /On Codex there is no page/,
  ]) assert.match(part, re);
  // No hook text still sends the lead to a section that moved.
  assert.doesNotMatch(fs.readFileSync(path.join(__dirname, 'role-hook.js'), 'utf8'), /"Requirements"(, in the (crew )?rules| describes)/);
  // What holds unread stays in the stub.
  const stub = stubOf(rules, 'Requirements').replace(/\s+/g, ' ');
  assert.match(stub, /before it writes `plan\.md`/);
  assert.match(stub, /You build and run nothing of the product/);
  // The layout: three labelled parts in order, a fragment for the skill's server, nothing to click.
  const page = readPlugin('pages', 'align.html');
  assert.doesNotMatch(page, /<!DOCTYPE|<html|onclick|data-choice|<script/i);
  const at = (label) => page.indexOf(`<div class="label">${label}`);
  assert.ok(at('The problem') > -1 && at('The problem') < at('The options and what differs') && at('The options and what differs') < at('My suggestion'));
  // The skills that start a new task say that a page is shown; the README says what the user sees.
  for (const skill of ['crew', 'new-task']) assert.match(readPlugin('skills', skill, 'SKILL.md').replace(/\s+/g, ' '), /a page at each confirmation/, skill);
  const readme = readPlugin('..', 'README.md').replace(/\s+/g, ' ');
  for (const re of [/### The alignment page/, /you answer in the terminal/, /pages need a lead started outside plan mode/, /ssh -L/, /On Codex the lead works the requirements out in text/]) assert.match(readme, re);
});
```

And in `crew/hooks/brief.test.js`, beside the 1.9.0 test of the rules line:

```js
test("2.0.0: the lead's brief names the requirements rules while the task has no plan", () => {
  assert.deepEqual(named(folder({}), 'lead'), [rule('requirements')]);
  assert.deepEqual(named(folder({}), 'engineer'), []);
  assert.deepEqual(named(folder({ 'plan.md': PLAN }), 'lead'), []);
});
```

(`named`, `folder`, `rule` and `PLAN` are the helpers of the 1.9.0 test there.)

And beside it, for the folder list of every role's brief:

```js
test('2.0.0: the brief does not list the folder of the pages', () => {
  const dir = folder({ 'plan.md': PLAN });
  fs.mkdirSync(path.join(dir, '.superpowers', 'brainstorm', '12-34', 'content'), { recursive: true });
  fs.writeFileSync(path.join(dir, '.superpowers', 'brainstorm', '12-34', 'content', 'design.html'), '<h2>x</h2>');
  fs.mkdirSync(path.join(dir, 'evidence'));
  const text = build(dir, 'engineer');
  assert.doesNotMatch(text, /\.superpowers/);
  assert.match(text, /- evidence\//);
});
```

- [ ] **Step 2: Run them.** Expected: FAIL, `rules/requirements.md` does not exist.

- [ ] **Step 3: Write `crew/rules/requirements.md`.** It opens like the other five (`# Crew rules: requirements`, the line that `RULES.md`, one folder up, holds the rest and is read first). The moved section follows, its words unchanged except the bullet on building, which becomes: the lead builds and runs nothing of the product; the one thing it runs is the skill's page server, and the one thing it writes outside the task's text files is a page. Then a section `## The page`, covering parts 2 to 6 of the spec in the lead's terms:
  - where the skill's guide and crew differ, crew wins: typing `/crew` is the user's yes to the page, so the lead makes no offer and waits for no answer before it starts the server; and each confirmation gets a page, also where the guide would keep a question in the terminal;
  - when: the three confirmations, one page when nothing is open, clarifying questions in the terminal, a plan change only when it goes through the skill;
  - how: read the skill's own guide (`visual-companion.md` beside the skill) and start its server as that guide says, with the task folder as `--project-dir`, with `SUPERPOWERS_DISABLE_TELEMETRY=1` in front and `--open`; never `--host 0.0.0.0`;
  - what: copy the layout from `pages/align.html` beside this folder, a new file name for every page; which parts each of the three pages fills; a page explains and is no prototype;
  - the answer: one turn, page first, then the dialog; the question itself says that a page is open and gives its address; the options carry the same names; nothing on the page can be clicked;
  - no page: the four reasons, the one line in `idle/no-page`, and that the plugin writes it for plan mode;
  - a remote machine: the address and the `ssh -L` line beside it;
  - the end: the lead does not stop the page server, the plugin does (named, started, closed, cleaned up);
  - Codex: no page there.

- [ ] **Step 4: Replace the section in `crew/RULES.md` with its stub**, in the form of the other stubs: when to read the file (a lead of a team, before it works a new task out), and what holds unread (the brainstorming skill comes before `plan.md`; the design is `plan.md`; the lead builds and runs nothing of the product; the approval is not the start; no planning or executing skill).

- [ ] **Step 5: Write `crew/pages/align.html`.** A fragment: an `<h2>` and a `subtitle` line, then three `<div class="section">` blocks, each opening with `<div class="label">`: `The problem`, `The options and what differs`, `My suggestion`. Each block holds a short HTML comment saying what goes in it and which of the frame's classes fit (`split`, `cards`, `mockup`, `pros-cons`, a plain table). No script, no `onclick`, no `data-choice`.

- [ ] **Step 6: `brief.js` and the hook's own texts.** `applies(dir, who)` takes the role the brief is for and adds `'requirements'`, first in the list, when `who === 'lead'` and the folder has no `plan.md`. Its one caller passes `who`. `outside(dir)` leaves out a folder whose name starts with a dot, as it does for such a file. In `role-hook.js`, the brainstorming refusal and the note for a session without superpowers name `rulesFile('requirements')` where they said `"Requirements", in the rules`.

- [ ] **Step 7: The skills and the README.** One clause in `skills/crew/SKILL.md` and `skills/new-task/SKILL.md` where they name the brainstorming skill: the user gets a page at each confirmation. In the README, keep the section's heading (its anchor is linked) and add `### The alignment page` under it: what the user sees and when (the first page opens without a question: typing `/crew` asks for it), that they answer in the terminal, "no page" and how to ask for it, plan mode, a builder (`ssh -L`), that the pages make no request outside the machine, where the pages are kept and when they go, and that on Codex the lead works the requirements out in text. Correct the bullet "The lead builds and runs nothing while planning".

- [ ] **Step 8: Run the whole suite and both validations.** Expected: every test passes; `RULES.md` is under 50,000 characters. A test of an older release that read a moved sentence from `RULES.md` reads it from `rulePart('requirements')` now, as the 1.9.0 split did for its five parts.

- [ ] **Step 9: Commit**

```bash
git add crew/rules/requirements.md crew/pages/align.html crew/RULES.md crew/hooks/brief.js crew/hooks/brief.test.js crew/skills README.md crew/hooks/role-hook.test.js
git commit -m "feat: the page rules, the layout, and the requirements read on demand"
```

---

### Task 5: The release and the live checks

**Files:**
- Modify: `crew/.claude-plugin/plugin.json`, `crew/.codex-plugin/plugin.json`, and the tests that pin the version (as commit `c76ab3b` did for 1.9.0)
- Modify: `docs/superpowers/specs/2026-12-24-crew-visual-alignment-design.md` (a section "As built")

- [ ] **Step 1: Bump the version to 2.0.0** in both manifests and in the tests that pin it. Run the whole suite and both validations. Expected: all pass. Commit `release: bump Crew to 2.0.0`.

- [ ] **Step 2: Live, on Claude Code, a new task from a request.** A scratch lead in a private tmux server with `--plugin-dir /Users/hien/Repositories/claude-25/crew` in the scratch repo, started as the earlier live runs were. Put a folder with an `open` script that only logs its arguments first in the server's `PATH`, so that no browser tab opens on the user's screen. Type `/crew <a small request with one real choice in it>` and answer the lead's dialogs. Expected, each seen in the lead's record or on disk:
  - the lead reads `rules/requirements.md` and invokes the brainstorming skill;
  - each confirmation has a page file in `<task>/.superpowers/brainstorm/*/content/` written before its dialog, the dialog's question names the page's address, and its options are complete without the page;
  - the page server's command line carries `SUPERPOWERS_DISABLE_TELEMETRY=1` in its environment (`ps eww`), and a page fetched with `curl` holds no `primeradiant.com` image;
  - after the task is named and the start approved, no process with `--brainstorm-server-id` of this task runs;
  - `/crew:cleanup <task>` leaves neither the folder nor a server.

- [ ] **Step 3: Live, the plan held back.** With the live lead's session id from Step 2's record of a second scratch task, before any page exists: call the hook by hand for a write of `plan.md` (`echo '<PreToolUse json>' | node crew/hooks/role-hook.js`). Expected: the refusal of Task 2. This is a probe of the installed hook against a real session record, not a second implementation.

- [ ] **Step 4: Live, no page.** A second scratch task where the first answer to the lead is "no page, please". Expected: `idle/no-page` holds one line, no server is started, the confirmations come as text and dialogs, and `plan.md` is accepted.

- [ ] **Step 5: Live, plan mode.** A scratch lead started with `--permission-mode plan`, `/crew <request>`. Expected: the note says there is no page, and `idle/no-page` starts with `plan mode:`. Its ExitPlanMode dialog is not answered; the lead is stopped there.

- [ ] **Step 6: Clean up the scratch runs** by exact paths, with the before and after listing the earlier runs used, and check that no `brainstorm-server-id` process is left.

- [ ] **Step 7: Write "As built"** into the spec: what differs from it and why (the plugin stops the server, also at the naming; plan mode's line is written by the plugin; the start is held as well as the plan; the fallback stays in the code), what Task 1 saw, what the live runs showed, and what the pages cost the lead in tokens (counted from its record with the count script of the 1.9.0 measurement). Commit `docs: Crew 2.0.0 as built`.
