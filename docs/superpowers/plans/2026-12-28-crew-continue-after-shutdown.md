# Crew 2.2.0: The Crew Comes Back After The Host Went Down — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** After a host went down without warning, `/crew:continue` is never refused because of a process number that now belongs to another program, and the user is shown what to type, at a normal exit and at the next start.

**Architecture:** One function in `continue.js` decides whether a session record's process is really that session (alive, and not younger than the record); everything that asks "is that lead running" goes through it, the Codex store included. A small script of its own prints the line at `SessionEnd`. The line at the next start is one early branch in the role hook for `SessionStart` with source `startup`, which returns only a `systemMessage`.

**Tech Stack:** Node.js standard library, `node --test`, `ps -o pid= -o etime=` (`ps` is already used by `continue.js`). No new dependency.

**Spec:** `docs/superpowers/specs/2026-12-28-crew-continue-after-shutdown-design.md`

## Global Constraints

- The age rule can only turn a "running" into "not running", and only on evidence. When `ps` gives nothing readable for a number, or the record has no `startedAt`, the answer is as before: alive means running.
- The rule: running when `start of the process <= startedAt + 5 s`, the start being "now minus etime".
- A start time is evidence only when it is a time in milliseconds: `Number(startedAt) > 1e12`. `null`, `0`, `''`, text and a value in seconds are no evidence.
- No `ps` call where there is nothing to decide: none at a tool call, none at a prompt of a lead that runs in one process.
- The question "is that terminal closed?" (`ASK FIRST: another session holds the lead role`) stays whenever an old lead's record exists.
- Exit line, exactly: `Crew task <task> is not finished. To bring the crew back: claude --resume <session id>, then type /crew:continue`
- Start line, exactly, one per task: `Crew task <task> has no lead running. To bring the crew back: claude --resume <lead's session id>, then type /crew:continue. Or type /crew:continue <task> in this session.` At most three tasks; then `and <n> more: /crew:continue lists them`.
- `exit.js` never fails loudly: any error ends in exit code 0 with no output. It prints only through its error stream with exit code 2.
- The start hook says nothing to the model (`systemMessage` only) and stores nothing.
- `crew/RULES.md` stays under 50,000 characters (47,811 at the start).
- Version 2.2.0 in `crew/.claude-plugin/plugin.json` and `crew/.codex-plugin/plugin.json`.
- Suite: `node --test crew/hooks/*.test.js crew/codex/*.test.js` (666 passing at the start). Also `claude plugin validate crew` and `claude plugin validate .`.
- No attribution lines in commits. No push, pull request or merge without the user's go-ahead.

## Review Focus

Each line has its test in the task that owns the code.

1. A lead that ran for days (a long-lived process, a record renewed by `/clear`): the process is much older than its record and must read as running. (Task 1)
2. The same session id on two records, a stale one whose number went to another program and the real one: the session is running. (Task 1)
3. The exit hook meets a role record that is cut off or not JSON: silence and exit code 0. (Task 3)
4. The start hook meets role records without `dir`, with a `dir` that is no string, or not JSON: they are skipped and the line still names the task. (Task 4)
5. `etime` in all its forms: `mm:ss`, `hh:mm:ss`, `d-hh:mm:ss`, three-digit days, leading spaces. (Task 1)

## File Structure

- `crew/hooks/continue.js`: gains `runningOf` (the rule) and `lostLine` (the start line). `runningIds`, `running`, `takeover` use the rule.
- `crew/hooks/role-hook.js`: `twinNote` uses the rule and loses its own alive test; `handle` gets the `startup` branch.
- `crew/codex/store.js`: `live(pid, since)`.
- `crew/hooks/exit.js` (new): the `SessionEnd` script. `crew/hooks/exit.test.js` (new).
- `crew/hooks/hooks.json`: a `SessionEnd` entry, and `startup` in the `SessionStart` matcher.
- `crew/hooks/brief.js`: one more head line. `README.md`, `crew/RULES.md`: texts. Both `plugin.json`: version.

---

### Task 1: Who is running

**Files:**
- Modify: `crew/hooks/continue.js` (`runningIds` at 313-326, `takeover` at 380-405, exports at 544)
- Modify: `crew/hooks/role-hook.js` (`twinNote`, 495-545)
- Test: `crew/hooks/role-hook.test.js` (new tests after the 0.29.0 twin tests, which use `loner`, `procFile`, `twinTmp`, `lo`)

**Interfaces:**
- Produces: `runningOf(records, deps = {}) → records[]` in `continue.js`, exported. `records`: objects with `pid` and an optional `startedAt` in ms. Returns the ones whose process is alive and not younger than `startedAt + 5000`; a record whose `startedAt` is no evidence (Global Constraints) is returned when alive. `deps.ps(pids: number[]) → string` is the text of `ps -o pid= -o etime= -p <pids>` (two `-o`, so that Linux reads two columns). Default: one `spawnSync('ps', …)` with `LC_ALL=C` and a 2 s timeout, its standard output read whatever the exit status (one number that is gone makes `ps` exit with 1), `''` on an error. It is called only when at least one record is alive and has a start time that is evidence; `deps.now() → ms` (default `Date.now`); `deps.alive(pid) → boolean` (default the module's `alive`).
- Produces: `runningIds(env, deps = {})` and `running(sessionId, env, deps = {})`, same results as before plus the rule.

- [ ] **Step 1: Write the failing tests**

```js
test('2.2.0: a session record counts as running only when its process is not younger than the record', () => {
  const now = Date.UTC(2026, 11, 28, 12, 0, 0);
  const rec = (pid, startedAt) => ({ pid, sessionId: `s${pid}`, startedAt });
  const run = (records, text) => cont().runningOf(records, { ps: () => text, now: () => now, alive: () => true }).map((r) => r.pid);
  // The process is ten minutes old and its record nine: the real one.
  assert.deepEqual(run([rec(700, now - 9 * 60e3)], '  700 10:00\n'), [700]);
  // The record is two days old and the process ten minutes: another program took the number.
  assert.deepEqual(run([rec(700, now - 2 * 864e5)], '  700 10:00\n'), []);
  // Days and hours, and the 5 s of slack on both sides.
  assert.deepEqual(run([rec(701, now - 864e5)], '701 1-00:00:03\n'), [701]);
  assert.deepEqual(run([rec(701, now - 864e5 - 6000)], '701 1-00:00:00\n'), []);
  assert.deepEqual(run([rec(702, now - 3600e3)], '702 01:00:04\n'), [702]);
  // A lead that ran for days: the process is far older than its record. Three-digit days.
  assert.deepEqual(run([rec(707, now - 6 * 864e5)], '707 20-00:53:58\n'), [707]);
  assert.deepEqual(run([rec(708, now - 864e5)], '708 123-04:05:06\n'), [708]);
  // A start time kept as text counts as its number.
  assert.deepEqual(run([rec(709, String(now - 2 * 864e5))], '709 10:00\n'), []);
  // No answer for a number, a line that cannot be read, no start time: as before, alive means running.
  assert.deepEqual(run([rec(703, now - 2 * 864e5)], ''), [703]);
  assert.deepEqual(run([rec(703, now - 2 * 864e5)], '703 soon\n'), [703]);
  assert.deepEqual(run([rec(704, undefined), rec(705, 'x')], '704 00:01\n705 00:01\n'), [704, 705]);
  // No evidence either: nothing, zero, empty text, a time in seconds (it would read as 1970).
  const none = [rec(710, null), rec(711, 0), rec(712, ''), rec(713, Math.floor(now / 1000))];
  assert.deepEqual(run(none, none.map((r) => `${r.pid} 00:01`).join('\n')), [710, 711, 712, 713]);
  // A dead process is never running, and ps is not asked about it.
  const asked = () => { throw new Error('ps was asked'); };
  assert.deepEqual(cont().runningOf([rec(706, now)], { ps: asked, now: () => now, alive: () => false }), []);
  // Nor where no start time is evidence, nor for no records at all.
  assert.deepEqual(cont().runningOf([rec(714, 1000)], { ps: asked, now: () => now, alive: () => true }).map((r) => r.pid), [714]);
  assert.deepEqual(cont().runningOf([], { ps: asked }), []);
});

test('2.2.0: a lead record whose process number went to another program does not hold the task', () => {
  const a = led('reboot-a');
  const me = mid();
  const other = loner();
  const gone = [procFile(other, a.other, Date.now() - 2 * 864e5)];
  try {
    assert.equal(cont().running(a.other, tenv), false);
    const note = a.type(me, '/crew:continue reboot-a').additionalContext;
    assert.match(note, /CREW CONTINUE for task reboot-a\./);
    assert.match(note, /ASK FIRST: another session holds the lead role on this task/);
    assert.doesNotMatch(note, /running now/);
    // A bare continue in a third session does not send the user to a terminal that is not there.
    assert.doesNotMatch(a.type(mid(), '/crew:continue').additionalContext, /running now/);
    // The same id on a second record, the real one: the session is running.
    gone.push(procFile(process.pid, a.other, Date.now()));
    assert.equal(cont().running(a.other, tenv), true);
  } finally {
    gone.forEach((f) => f());
    process.kill(other, 'SIGKILL');
  }
});

test('2.2.0: a stale record with a live number is no second process of a resumed lead, and takeover leaves it alone', () => {
  const id = lo('tw-reboot', {}, ['team-lead', 'engineer-alex', 'qa-quinn']);
  const other = loner();
  const me = 4242425;
  const gone = [procFile(other, id, Date.now() - 2 * 864e5), procFile(me, id, Date.now())];
  try {
    const note = handle({ hook_event_name: 'UserPromptSubmit', session_id: id, cwd: mrepo, prompt: 'where are we?' }, tenv, { pid: me, tmp: twinTmp() });
    assert.doesNotMatch(note, /TWIN/);
    // A lead in one process: there is nothing to decide, so ps is not asked at its prompts.
    const single = lo('tw-single', {}, ['team-lead', 'qa-quinn']);
    gone.push(procFile(process.pid, single, Date.now()));
    const asked = () => { throw new Error('ps was asked'); };
    const plain = handle({ hook_event_name: 'UserPromptSubmit', session_id: single, cwd: mrepo, prompt: 'x' }, tenv, { pid: process.pid, tmp: twinTmp(), ps: asked });
    assert.match(plain, /CREW: you are the lead of task tw-single\./);
    assert.match(cont().takeover(id, other, tenv, { exec: () => {} }).refuse, /is not a process of this session that runs now/);
    assert.equal(alive(other), true, 'the other program was not stopped');
  } finally {
    gone.forEach((f) => f());
    process.kill(other, 'SIGKILL');
  }
});
```

- [ ] **Step 2: Run them to see them fail**

Run: `node --test --test-name-pattern='2\.2\.0' crew/hooks/role-hook.test.js 2>&1 | tail -30`
Expected: three failures: `runningOf is not a function`; `running` is `true` where `false` is expected; the note matches `/TWIN/`.

- [ ] **Step 3: Implement `runningOf(records, deps = {})` in `crew/hooks/continue.js`, and use it**

One `ps` call for all records that are alive and carry a finite `Number(startedAt)`; a line is read with `/^\s*(\d+)\s+(?:(\d+)-)?(?:(\d+):)?(\d+):(\d+)\s*$/`. `runningIds` collects the readable records with a numeric pid and returns the `Set` of the session ids of `runningOf(them, deps)`. In `takeover`, the refusal `is not a process of this session that runs now` also covers a record of this session with that pid that `runningOf` drops. In `twinNote`, `older` is looked for among `runningOf(<the records of other processes>, deps)` (`handle`'s `deps` are passed on, so a test can give `ps`); its own `alive` goes. With one process the list is empty and `ps` is not asked. Export `runningOf`.

`carryRole` (`role-hook.js:397`) reaches `running` only for a copy or fork that has no role record yet, so no tool call of a session with a role runs `ps`. Check this by reading it once more after the change.

The older twin tests plant `startedAt` 1000 and 2000 (5581-5666). Those are no evidence, so they read as before and stay as they are.

- [ ] **Step 4: Run the tests**

Run: `node --test crew/hooks/role-hook.test.js 2>&1 | tail -8`
Expected: `fail 0`.

- [ ] **Step 5: Commit**

```bash
git add crew/hooks/continue.js crew/hooks/role-hook.js crew/hooks/role-hook.test.js
git commit -m "fix: a session is running only when its process is not younger than its record"
```

---

### Task 2: The Codex owner and lock

**Files:**
- Modify: `crew/codex/store.js` (`live` at 42-49; its calls at 133, 171 and in `locked`)
- Test: `crew/codex/hook.test.js` (beside `a live owner in a different process blocks same-id resume`, line 333)

**Interfaces:**
- Consumes: `runningOf(records, deps)` from `../hooks/continue` (Task 1).
- Produces: `live(pid, since)` in `store.js`. With a `since` that is evidence (ms), the age rule comes first: `false` when `runningOf([{ pid, startedAt: since }])` is empty, before `process.kill` is tried. Otherwise, and without `since`, as before (a number of another user still throws `EPERM`, as today).

- [ ] **Step 1: Write the failing tests**

```js
test('2.2.0: an owner whose process number went to another program does not block a new lead', (t) => {
  const { start, dir, prompt } = fixture(t);
  start();
  const file = path.join(dir, '.owner.json');
  const data = JSON.parse(fs.readFileSync(file));
  const other = spawn(process.execPath, ['-e', 'setInterval(() => {}, 1000)'], { stdio: 'ignore' });
  t.after(() => other.kill('SIGKILL'));
  data.pid = other.pid;
  fs.writeFileSync(file, JSON.stringify(data));
  // The record was last written an hour before that program started.
  const hourAgo = new Date(Date.now() - 3600e3);
  fs.utimesSync(file, hourAgo, hourAgo);
  assert.doesNotMatch(String(prompt('$crew continue example', { session_id: 'after-reboot' })), /Another lead may still be active/);
  // Written just now, the same number does block: it could be the owner.
  fs.writeFileSync(file, JSON.stringify(data));
  assert.match(String(prompt('$crew continue example', { session_id: 'second' })), /Another lead may still be active/);
});
```

`spawn` comes from `node:child_process` (the file imports only `execFileSync` today).

```js
test('2.2.0: live() with a time: a younger process is not the one on record', (t) => {
  const { live } = require('./store');
  const other = spawn(process.execPath, ['-e', 'setInterval(() => {}, 1000)'], { stdio: 'ignore' });
  t.after(() => other.kill('SIGKILL'));
  assert.equal(live(other.pid), true, 'without a time, as before');
  assert.equal(live(other.pid, Date.now()), true, 'on record after the process started');
  assert.equal(live(other.pid, Date.now() - 3600e3), false, 'on record an hour before the process started');
  assert.equal(live(other.pid, NaN), true, 'a time that cannot be read, as before');
  // After a restart the number can belong to another user: the age is looked at before the signal is tried.
  const kill = process.kill;
  process.kill = () => {
    throw Object.assign(new Error('not permitted'), { code: 'EPERM' });
  };
  try {
    assert.equal(live(other.pid, Date.now() - 3600e3), false);
  } finally {
    process.kill = kill;
  }
});
```

```js
test('2.2.0: a lock whose holder number went to another program is taken over', (t) => {
  const { start, prompt, cwd } = fixture(t);
  start();
  const other = spawn(process.execPath, ['-e', 'setInterval(() => {}, 1000)'], { stdio: 'ignore' });
  t.after(() => other.kill('SIGKILL'));
  const lock = path.join(path.dirname(cwd), 'profile', 'crew', '.lock');
  fs.writeFileSync(lock, String(other.pid));
  const hourAgo = new Date(Date.now() - 3600e3);
  fs.utimesSync(lock, hourAgo, hourAgo);
  assert.doesNotMatch(String(prompt('where are we?')), /Crew is busy/);
  assert.equal(fs.existsSync(lock), false);
});
```

- [ ] **Step 2: Run them to see them fail**

Run: `node --test --test-name-pattern='2\.2\.0' crew/codex/hook.test.js 2>&1 | tail -20`
Expected: three failures: the owner test on `Another lead may still be active`; `live(pid, an hour ago)` is `true`; the lock test on `Crew is busy` (or throws it) after about 1.5 s.

- [ ] **Step 3: Implement `live(pid, since)` and pass the file's last write at the three calls**

`since` is `fs.statSync(<file>).mtimeMs` of `.owner.json` (133, 171) and of the lock file. `../hooks/continue` is required late, inside `live`: the hooks folder loads this file too (`handover.js:27`, `status.js:322`), and a name taken apart at load time can be `undefined` in one load order. `hook.js:461` (a transfer in flight) is not part of the spec and stays.

- [ ] **Step 4: Run the tests**

Run: `node --test crew/codex/*.test.js 2>&1 | tail -8`
Expected: `fail 0`.

- [ ] **Step 5: Commit**

```bash
git add crew/codex/store.js crew/codex/hook.test.js
git commit -m "fix: a Codex owner or lock whose process number went to another program is not live"
```

---

### Task 3: The line at exit

**Files:**
- Create: `crew/hooks/exit.js`, `crew/hooks/exit.test.js`
- Modify: `crew/hooks/hooks.json` (new `SessionEnd` entry)

**Interfaces:**
- Consumes: `readState`, `statePath` from `./role-hook.js`; `stage` from `./continue.js`.
- Produces: `exitLine(input, env) → string` in `exit.js`, exported: the line, or `''`. Run as a script it reads the hook input from stdin; with a line it writes `<line>\n` to stderr and exits with 2, otherwise exits with 0 and writes nothing.

- [ ] **Step 1: Write the failing tests** in `crew/hooks/exit.test.js`

Helpers as in `mates.test.js`: a temporary `CLAUDE_CONFIG_DIR`, a git repo with `.crew/t1/plan.md` (start approved), a lead record `{ role: 'lead', task: 't1', cwd: repo, dir, mode: 'team' }` under a session id, and `run(input)` that spawns `node exit.js` with the input on stdin.

```js
test('a lead whose task is not finished sees how to bring the crew back', () => {
  const r = run({ hook_event_name: 'SessionEnd', session_id: id, cwd: repo, reason: 'prompt_input_exit' });
  assert.equal(r.status, 2);
  assert.equal(r.stderr, `Crew task t1 is not finished. To bring the crew back: claude --resume ${id}, then type /crew:continue\n`);
  assert.equal(r.stdout, '');
  for (const reason of ['other', 'logout']) assert.equal(run({ hook_event_name: 'SessionEnd', session_id: id, cwd: repo, reason }).status, 2);
  // Before the start is approved the task is not finished either.
  fs.writeFileSync(path.join(dir, 'plan.md'), 'Start: not approved\n');
  assert.equal(run({ hook_event_name: 'SessionEnd', session_id: id, cwd: repo, reason: 'other' }).status, 2);
});

test('everyone else leaves in silence', () => {
  const silent = (input, why) => {
    const r = run({ hook_event_name: 'SessionEnd', session_id: id, cwd: repo, reason: 'prompt_input_exit', ...input });
    assert.deepEqual([r.status, r.stderr, r.stdout], [0, '', ''], why);
  };
  silent({ reason: 'clear' }, '/clear');
  silent({ reason: 'resume' }, 'a switch to another session');
  silent({ agent_id: 'a1' }, 'a teammate inside the lead');
  silent({ agent_type: 'crew:engineer' }, 'a teammate in a pane');
  silent({ session_id: 'no-record-at-all' }, 'no role');
  // One by one on the record: an engineer in three terminals, a lead without a team, a task let go.
  for (const rec of [{ role: 'engineer' }, { mode: undefined }, { role: 'restarted' }, { role: 'migrated' }, { role: 'moved', to: 'x' }]) {
    withRecord(rec, () => silent({}, JSON.stringify(rec)));
  }
  withFile(`${record}.next`, '{}', () => silent({}, 'a restart is under way'));
  withFile(record, '{"role":"lead","task":"t1","dir":', () => silent({}, 'a record that was cut off'));
  withFile(path.join(dir, 'teleported.md'), 'Teleported to hostb 2026-12-28 10:00\n', () => silent({}, 'teleported'));
  closed(dir, () => silent({}, 'closed by the lead'));
  fs.rmSync(dir, { recursive: true });
  silent({}, 'the task folder is gone');
});

test('input that is no JSON ends in silence', () => {
  const r = spawnSync(process.execPath, [EXIT_JS], { input: 'not json', encoding: 'utf8', env });
  assert.deepEqual([r.status, r.stderr, r.stdout], [0, '', '']);
});

test('the plugin runs it when a session ends', () => {
  const hooks = require('./hooks.json').hooks;
  assert.equal(hooks.SessionEnd.length, 1);
  assert.equal(hooks.SessionEnd[0].hooks[0].command, 'node "${CLAUDE_PLUGIN_ROOT}/hooks/exit.js"');
});
```

`withRecord`, `withFile` and `closed` set a state, run the callback and put the first state back. `closed` writes what a closed task holds (as `role-hook.test.js` does with `PASSED` at 2782 and the files at 4305: both checklists with every box ticked and approved, `qa-report.md` with `Verdict: pass`, `cleanup-engineer.md`, `cleanup-qa.md`, then `done.md` starting `Done: `) and asserts `stage(dir).closed === true` before it runs the callback.

- [ ] **Step 2: Run them to see them fail**

Run: `node --test crew/hooks/exit.test.js 2>&1 | tail -20`
Expected: all fail, `Cannot find module` for `exit.js` and no `SessionEnd` in `hooks.json`.

- [ ] **Step 3: Implement `exitLine(input, env)` and the script in `crew/hooks/exit.js`, and add the `SessionEnd` entry**

The conditions of the spec, part 2, in this order: reason, teammate (`agent_id`, or `agent_type` matching `/^crew:/`), record (`readState` says lead of a team), `<record>.next`, folder, `stage(dir)` neither `closed` nor `teleported`. The whole script sits in one `try`; the `catch` exits with 0. `hooks.json`: `"SessionEnd": [{ "hooks": [{ "type": "command", "command": "node \"${CLAUDE_PLUGIN_ROOT}/hooks/exit.js\"", "timeout": 30 }] }]`.

- [ ] **Step 4: Run the tests**

Run: `node --test crew/hooks/exit.test.js crew/hooks/role-hook.test.js 2>&1 | tail -8`
Expected: `fail 0`. A test of `role-hook.test.js` that lists the events of `hooks.json` is updated to hold `SessionEnd` if it fails.

- [ ] **Step 5: Commit**

```bash
git add crew/hooks/exit.js crew/hooks/exit.test.js crew/hooks/hooks.json crew/hooks/role-hook.test.js
git commit -m "feat: a lead with an unfinished task sees at exit how to bring the crew back"
```

---

### Task 4: The line at the next start

**Files:**
- Modify: `crew/hooks/continue.js` (new `lostLine`, exported), `crew/hooks/role-hook.js` (`handle`, 2108), `crew/hooks/hooks.json` (the `SessionStart` matcher becomes `startup|resume|compact|fork`)
- Test: `crew/hooks/role-hook.test.js` (after the tests of Task 1; the pin of the matcher at 5462 changes)

**Interfaces:**
- Consumes: `tasksOf`, `runningIds`, `sessionRecord` in `continue.js`; `statePath` from `./role-hook.js`.
- Produces: `lostLine(input, env, deps = {}) → string` in `continue.js`: the lines joined with `\n`, or `''`. `handle` returns `JSON.stringify({ systemMessage: <text> })` or `''` for `SessionStart` with `source: 'startup'`, before anything else in it runs.

- [ ] **Step 1: Write the failing tests**

```js
test('2.2.0: a new session is shown how to bring back a task with no lead running', () => {
  const a = led('lost-a');
  const me = mid();
  const start = (extra = {}, cwd = a.repo) => handle({ hook_event_name: 'SessionStart', source: 'startup', session_id: me, cwd, ...extra }, tenv);
  const line = (task, lead) => `Crew task ${task} has no lead running. To bring the crew back: claude --resume ${lead}, then type /crew:continue. Or type /crew:continue ${task} in this session.`;
  assert.deepEqual(JSON.parse(start()), { systemMessage: line('lost-a', a.other) });
  assert.equal(fs.existsSync(statePath(me, tenv)), false, 'nothing is stored');
  // Silent: a teammate, a scripted session, a repo without tasks, a lead that runs.
  assert.equal(start({ agent_id: 'x1' }), '');
  assert.equal(start({ agent_type: 'crew:qa' }), '');
  const bare = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'crew-bare-')));
  git(bare, 'init', '-q');
  assert.equal(start({}, bare), '');
  const sessions = path.join(env.CLAUDE_CONFIG_DIR, 'sessions');
  fs.mkdirSync(sessions, { recursive: true });
  fs.writeFileSync(path.join(sessions, '4242426.json'), JSON.stringify({ pid: 4242426, sessionId: me, entrypoint: 'sdk-cli' }));
  assert.equal(start(), '');
  fs.rmSync(path.join(sessions, '4242426.json'));
  assert.equal(handle({ hook_event_name: 'SessionStart', source: 'startup', session_id: me, cwd: a.repo }, { ...tenv, CLAUDE_CODE_ENTRYPOINT: 'sdk-cli' }), '');
  runs(a.other);
  assert.equal(start(), '');
  fs.rmSync(path.join(sessions, `${process.pid}.json`));
  // The newest lead on record is the one named. Records that cannot be read are skipped.
  const newer = mid();
  fs.writeFileSync(statePath(newer, tenv), JSON.stringify({ role: 'lead', task: 'lost-a', cwd: a.repo, dir: a.dir, mode: 'team' }));
  const later = new Date(Date.now() + 5000);
  fs.utimesSync(statePath(newer, tenv), later, later);
  for (const [n, text] of [['junk1', 'not json'], ['junk2', '{"role":"lead","mode":"team"}'], ['junk3', '{"role":"lead","mode":"team","dir":7}']]) {
    fs.writeFileSync(statePath(`${n}-${newer}`, tenv), text);
  }
  assert.deepEqual(JSON.parse(start()), { systemMessage: line('lost-a', newer) });
  // The user resumed the older lead after another session had taken the task: a lead runs, nothing to bring back.
  runs(a.other);
  assert.equal(start(), '');
  fs.rmSync(path.join(sessions, `${process.pid}.json`));
  // A folder that is no git repo.
  assert.equal(start({}, fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'crew-nogit-')))), '');
  // A task in three terminals, a teleported one and a closed one are not named; of four, three are.
  put(path.join(a.repo, '.crew', 'lost-3t'), { 'plan.md': APPROVED });
  fs.writeFileSync(statePath(mid(), tenv), JSON.stringify({ role: 'lead', task: 'lost-3t', cwd: a.repo, dir: path.join(a.repo, '.crew', 'lost-3t') }));
  for (const name of ['lost-b', 'lost-c', 'lost-d', 'lost-tp']) {
    const dir = put(path.join(a.repo, '.crew', name), { 'plan.md': APPROVED, ...(name === 'lost-tp' ? { 'teleported.md': 'Teleported to hostb 2026-12-28 10:00\n' } : {}) });
    fs.writeFileSync(statePath(`${name}-${newer}`, tenv), JSON.stringify({ role: 'lead', task: name, cwd: a.repo, dir, mode: 'team' }));
  }
  // A task whose lead let it go later (migrated, restarted, moved to a copy) is not named with the lead before it.
  const moved = put(path.join(a.repo, '.crew', 'lost-moved'), { 'plan.md': APPROVED });
  fs.writeFileSync(statePath(`was-${newer}`, tenv), JSON.stringify({ role: 'lead', task: 'lost-moved', cwd: a.repo, dir: moved, mode: 'team' }));
  fs.writeFileSync(statePath(`then-${newer}`, tenv), JSON.stringify({ role: 'migrated', task: 'lost-moved', cwd: a.repo, dir: moved, mode: 'team' }));
  fs.utimesSync(statePath(`then-${newer}`, tenv), later, later);
  const said = JSON.parse(start()).systemMessage.split('\n');
  assert.deepEqual(said.map((l) => (/^Crew task (\S+) has no lead running\./.exec(l) || [])[1]), ['lost-a', 'lost-b', 'lost-c', undefined]);
  assert.equal(said[3], 'and 1 more: /crew:continue lists them');
});

test('2.2.0: the plugin runs the hook at a new session too', () => {
  const hooks = JSON.parse(readPlugin('hooks', 'hooks.json')).hooks;
  assert.equal(hooks.SessionStart.length, 1);
  assert.equal(hooks.SessionStart[0].matcher, 'startup|resume|compact|fork');
});
```

The first test also gets a closed task `lost-done` with a lead record: `{ 'plan.md': APPROVED, ...PASSED, 'cleanup-engineer.md': 'Cleaned: 2026-12-28 09:58 by engineer\n', 'cleanup-qa.md': 'Cleaned: 2026-12-28 09:59 by qa\n', 'done.md': 'Done: 2026-12-28 10:00 by the lead\n' }`. It is not named, and the count stays `and 1 more`. The older pin at 5462 (`'resume|compact|fork'`) takes the new matcher.

- [ ] **Step 2: Run them to see them fail**

Run: `node --test --test-name-pattern='2\.2\.0: (a new session|the plugin runs)' crew/hooks/role-hook.test.js 2>&1 | tail -20`
Expected: both fail: `start()` returns `''` (the hook does nothing for `startup`), and the matcher is still `resume|compact|fork`.

- [ ] **Step 3: Implement `lostLine(input, env, deps = {})`, the branch in `handle`, and the new matcher**

`lostLine`: silent for `agent_id`, for an `agent_type` matching `/^crew:/`, and for a scripted session: `env.CLAUDE_CODE_ENTRYPOINT` is set and not `cli`, or `sessionRecord(input.session_id, env)` has an `entrypoint` string other than `cli` (the test `carryRole` uses at `role-hook.js:405`). Tasks: `tasksOf(cwd, env)` that are neither `closed` nor `teleported`. Leads: the role records are read once, raw; records without a string `dir` are skipped; they are grouped by the real path of `dir`. A task is named when the newest record of its folder, whatever its role, is a team lead's (`role` is `lead`, `mode` is `team`), and `runningIds(env, deps)` holds no team lead of that folder, older ones included. The line carries the newest one's session id. `tasksOf` sorts by name within the unfinished tasks, and the first three are named. No `readState` here: it calls git for old records.

- [ ] **Step 4: Run the tests**

Run: `node --test crew/hooks/role-hook.test.js 2>&1 | tail -8`
Expected: `fail 0`.

- [ ] **Step 5: Commit**

```bash
git add crew/hooks/continue.js crew/hooks/role-hook.js crew/hooks/hooks.json crew/hooks/role-hook.test.js
git commit -m "feat: the next start shows how to bring back a task with no lead running"
```

---

### Task 5: Work in hand, the texts, version 2.2.0

**Files:**
- Modify: `crew/hooks/brief.js` (`head`, 134-140), `README.md`, `crew/RULES.md` ("After the lead's terminal was closed", line 712), `crew/.claude-plugin/plugin.json`, `crew/.codex-plugin/plugin.json`
- Test: `crew/hooks/brief.test.js`, `crew/hooks/role-hook.test.js` (new text test; version pins), `crew/hooks/goal.test.js:602`, `crew/hooks/office.test.js:453-454`, `crew/codex/hook.test.js:401`

**Interfaces:**
- Produces: the brief of an engineer or QA whose own checklist exists holds the line `- Work may be in hand: the last session can have been cut off. Before your first open step, look at what is already on disk for it (git status), and keep what is there and right.`

- [ ] **Step 1: Write the failing tests**

In `brief.test.js`:

```js
test('2.2.0: a teammate that joins work in hand is told to look at the disk first', () => {
  const line = '- Work may be in hand: the last session can have been cut off. Before your first open step, look at what is already on disk for it (git status), and keep what is there and right.';
  const dir = folder({ 'plan.md': PLAN });
  for (const who of ['lead', 'engineer', 'qa']) assert.ok(!build(dir, who).includes(line), who);
  fs.writeFileSync(path.join(dir, 'impl-checklist.md'), '- [x] 1. first step\n- [ ] 2. second step\n');
  assert.ok(build(dir, 'engineer').includes(line));
  assert.ok(!build(dir, 'qa').includes(line), 'the QA has no checklist yet');
  fs.writeFileSync(path.join(dir, 'test-checklist.md'), '- [ ] T1 boots\n');
  assert.ok(build(dir, 'qa').includes(line));
  assert.ok(!build(dir, 'lead').includes(line));
});
```

In `role-hook.test.js`:

```js
test('2.2.0: the texts say how the crew comes back after the host went down', () => {
  const readme = fs.readFileSync(path.join(__dirname, '..', '..', 'README.md'), 'utf8');
  const rules = readPlugin('RULES.md');
  for (const phrase of [
    'After the host went down',
    'Crew task <task> is not finished. To bring the crew back: claude --resume <session id>, then type /crew:continue',
    'has no lead running',
    '`SessionEnd hook [...] failed:`',
    'started after the session',
    'Codex leads and tasks run in three terminals get neither line',
    'files that a power cut damaged',
  ]) assert.ok(readme.includes(phrase), `README: ${phrase}`);
  assert.match(rules, /After the lead's terminal was closed[\s\S]{0,900}after the host went down/);
  assert.ok(rules.length < 50000, `RULES.md: ${rules.length} characters`);
  for (const manifest of ['.claude-plugin', '.codex-plugin']) assert.equal(JSON.parse(readPlugin(manifest, 'plugin.json')).version, '2.2.0');
});
```

- [ ] **Step 2: Run them to see them fail**

Run: `node --test --test-name-pattern='2\.2\.0: (the texts|a teammate that joins)' crew/hooks/role-hook.test.js crew/hooks/brief.test.js 2>&1 | tail -20`
Expected: the brief test fails at its first `build(dir, 'engineer').includes(line)`; the text test fails at `README: After the host went down`.

- [ ] **Step 3: Add the brief line, write the texts, set the version**

The brief line goes into `head` in `brief.js` for a role whose own checklist the brief already finds. README: a part "After the host went down" in the section on `/crew:continue`: the two ways back (resume the old lead and type `/crew:continue`, or `/crew:continue <task>` in a new session, which asks first); the two lines as they show, and that Claude Code puts `` `SessionEnd hook [...] failed:` `` in front of the first; that a process which started after the session's record is not read as that session; the limits (Codex leads and tasks run in three terminals get neither line; files that a power cut damaged are not repaired; a git lock file is the user's to remove). RULES: one clause in the bullet at 712. Version `2.2.0` in both manifests; every assertion that pins `'2.1.0'` as the version becomes `'2.2.0'` (test titles and comments that say 2.1.0 stay).

- [ ] **Step 4: Run the whole suite and both validations**

Run: `node --test crew/hooks/*.test.js crew/codex/*.test.js 2>&1 | tail -8 && claude plugin validate crew && claude plugin validate .`
Expected: `fail 0`, and `Validation passed` twice.

- [ ] **Step 5: Commit**

```bash
git add crew/hooks/brief.js crew/hooks/brief.test.js README.md crew/RULES.md crew/.claude-plugin/plugin.json crew/.codex-plugin/plugin.json crew/hooks/role-hook.test.js crew/hooks/goal.test.js crew/hooks/office.test.js crew/codex/hook.test.js
git commit -m "release: bump Crew to 2.2.0"
```

---

### Task 6: The checks by hand

**Files:**
- Modify: `docs/superpowers/specs/2026-12-28-crew-continue-after-shutdown-design.md` (a part "As built" at the end)

No product code. Each step ends with what was seen, written into "As built".

- [ ] **Step 1: Time both hooks against a long history**

A scratch `CLAUDE_CONFIG_DIR` with 1,000 role records (300 of them without `dir`) and 300 session files, and a scratch repo with 30 task folders. Run `exit.js` and the start hook by hand five times each. The start hook runs at every start of every session, so time it also in a repo without `.crew` and in a folder that is no git repo.
Expected: `exit.js` under 0.3 s, the start hook under 0.3 s in all three places. Over that: find the cause before going on.

- [ ] **Step 2: The killed team, with a planted record**

In the scratch repo and a private tmux server, as in the design's run: a small approved task, a lead with pane teammates, `kill -9` on all three in the middle of the build. Plant `<config>/sessions/<pid of a sleep>.json` with the lead's session id and `startedAt` two days back. Start a new scratch session.
Expected: its first screen shows `SessionStart:startup says: Crew task <task> has no lead running. …`; `/crew:continue <task>` takes the task and asks whether the old terminal is closed. Before that, with three more approved task folders and a lead record for each: the four-line message reads well on the first screen (the probe of the design was one line).

- [ ] **Step 3: The resumed lead, and the exit**

Give the new session's role back (`continue.js leave`), resume the killed lead with the planted record still on file, type `/crew:continue`, wait for both teammates. Start one more scratch session in the repo and close it. Then `/exit` in the lead and "Exit and stop tasks".
Expected: no `TWIN` note in the lead's transcript; both teammates spawned; the extra session shows no start line for that task (the resumed lead's process is older than its renewed record, so it reads as running); after the exit the terminal shows `SessionEnd hook [...] failed: Crew task <task> is not finished. …` and Claude Code's own resume line; no teammate's pane shows the Crew line; the exit status of `claude` is the same as that of a scratch session where `exit.js` is silent. If the Crew line is hard to read behind Claude Code's label, try a leading line break in the text: when Claude Code keeps it, `exit.js` and its test take that form (test first).

- [ ] **Step 4: A start while the lead runs**

With a lead of that task running in one tmux server, start a second scratch session in the repo.
Expected: no start line. Then, with a second unfinished task in the repo that has no lead: the teammates' panes of the running lead show no start line either, and the output of `claude -p "say ok"` in that repo holds no `Crew task`.

- [ ] **Step 5: Clean up and write "As built"**

Remove every leftover of the scratch runs by exact path (the listing of the settings folder before and after must be equal; the planted record and the sleep are mine). Append "As built" to the spec: what each step showed, and what could not be checked (a real restart, Linux). The final report gives the user the commands for a builder: the suite, the planted-record check of Step 2 by hand calls of the hook, and one line that prints a resumed session's `startedAt` beside its process's start (the rule rests on the record never being older than its process, seen on Claude Code 2.1.358 on macOS only).

```bash
git add docs/superpowers/specs/2026-12-28-crew-continue-after-shutdown-design.md
git commit -m "docs: as built, the live checks of 2.2.0"
```
