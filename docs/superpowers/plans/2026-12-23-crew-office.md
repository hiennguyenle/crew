# The Crew Office (`/crew:visualize`) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** `/crew:visualize` gives a link to a live pixel-art office of the task, drawn from the task files and the sessions' records, at Crew 1.8.0.

**Architecture:** The page server that serves the dashboard (`report.js` `serve()`) gets two routes, `/office` and `/office/data`. A new module `office.js` turns the board's data, the status rows and the sessions' activities into a "scene" in which the server has already decided every pose and every card's place. A new browser file `office.client.js` only draws scenes and animates the difference between two of them.

**Tech Stack:** Node built-ins, `node:test`, plain browser JavaScript, inline SVG, CSS. No dependency, no build step.

**Spec:** `docs/superpowers/specs/2026-12-23-crew-office-design.md` (mockups beside it in `2026-12-23-crew-office-mockups/`). Read it first: the pose tables, the card-place rules, the room and the sprite data are there and are not repeated here.

## Global Constraints

- Node built-ins only; no dependency, no build step, no image files, no fonts, no request to another host.
- The office is served only with a key: bound to 127.0.0.1, every request carries `?k=<key>`.
- The page polls every 4 seconds (`4000`), like the dashboard.
- Every text from a scene reaches the page through `textContent`, never as HTML. JSON inlined in a page has `<` as `\u003c` and U+2028/U+2029 escaped, as `report()` does.
- The feature writes no file in the task folder except the server's own `idle/report.json`, sends no notice, costs no model turn.
- `crew/hooks/dashboard.client.js` is not edited; `/data` keeps its shape.
- One `/office/data` answer takes at most 300 ms on a 10 MB task folder with four teammates (Task 8 measures it).
- Version 1.8.0 in `crew/.claude-plugin/plugin.json`, `crew/.codex-plugin/plugin.json`, and the `1.7.0` asserts of `crew/hooks/role-hook.test.js` and `crew/codex/hook.test.js`.
- Commit messages carry no attribution lines. Nothing is pushed without the user's go-ahead.
- New tests live in `crew/hooks/office.test.js`, which starts with `require('./test-tmp.js');` and builds its lead the way `crew/hooks/goal.test.js`'s `lead()` and `teamOf()` do (copy those two helpers; they are not exported).

## Review Focus

1. **A burst after a sleeping tab**: twenty cards changed place between two scenes. Expected: they are placed at once, not flown one by one for a minute. (Task 6: more than 5 card events come back with `instant: true`.)
2. **A teammate the last scene did not have** (the plan staffed `engineer-3` mid-task), or one that left. Expected: drawn at its place with no event and no error. (Task 6.)
3. **The largest team: five engineers and two QA** (`SEATS` in `role-hook.js`). Expected: three rows of desks, nothing overlapping, the scene taller, seven places at the coffee corner. (Task 7: `layout()` test.)
4. **The task folder removed while the page is open** (`/crew:cleanup`). Expected: `/office/data` answers 500, the page shows its "lost its server" bar, nothing crashes. (Task 4: server test.)
5. **A session record with half-written or foreign lines, or a `SendMessage` with no `to` or a non-string `summary`.** Expected: that record is skipped, the rest still read. (Task 1.)

---

### Task 1: Messages, a pending question and the newest time, from a session record

**Files:**
- Modify: `crew/hooks/activity.js` (`activity()`, about lines 45-98)
- Test: `crew/hooks/office.test.js` (new)

**Interfaces:**
- Produces: `activity(file, names, now)` returns, besides `job`, `last`, `said`, `waits`:
  - `notices: Array<{ id: string, to: string, text: string, at: number }>`, oldest first
  - `asking: boolean`
  - `at: number` (ms of the newest record with a `timestamp`; 0 when none)

- [ ] **Step 1: Write the failing tests**

Records are JSON lines. Helpers for the test file:

```js
const T0 = Date.parse('2026-12-23T08:00:00Z');
const at = (s) => new Date(T0 + s * 1000).toISOString();
const use = (s, id, name, input) => JSON.stringify({ type: 'assistant', timestamp: at(s), message: { content: [{ type: 'tool_use', id, name, input }] } });
const result = (s, id, more = {}) => JSON.stringify({ type: 'user', timestamp: at(s), message: { content: [{ type: 'tool_result', tool_use_id: id, ...more }] } });
const record = (lines) => { const f = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'crew-office-')), 's.jsonl'); fs.writeFileSync(f, lines.join('\n') + '\n'); return f; };
const NAMES = ['engineer-alex', 'qa-quinn', 'lead', 'user'];
```

```js
test('activity: notices are the SendMessage calls, once each, with the text a person would read', () => {
  const long = 'x'.repeat(80);
  const f = record([
    use(1, 'a1', 'SendMessage', { to: 'team-lead', summary: 'Change 12 steps ready for review', message: '[crew] task=t from=engineer to=lead\nfile: /x\nask: review' }),
    // The same call again on a record without a time: skipped.
    JSON.stringify({ type: 'assistant', message: { content: [{ type: 'tool_use', id: 'a1', name: 'SendMessage', input: { to: 'team-lead', summary: 'again' } }] } }),
    result(2, 'a1'),
    use(3, 'a2', 'SendMessage', { to: 'qa-quinn', message: '[crew] task=t from=engineer to=qa\nfile: /x\nask: run the suite' }),
    use(4, 'a3', 'SendMessage', { to: 'qa-quinn', message: 'first line\nsecond' }),
    use(5, 'a4', 'SendMessage', { to: 'qa-quinn', summary: long }),
    use(6, 'a5', 'SendMessage', { to: 'qa-quinn', summary: 'refused' }),
    result(7, 'a5', { is_error: true }),
    use(8, 'a6', 'SendMessage', { summary: 'no receiver' }),
    use(9, 'a7', 'SendMessage', { to: 'qa-quinn', summary: 7 }),
    '{half a line',
  ]);
  const a = activity(f, NAMES, T0 + 60_000);
  assert.deepEqual(a.notices.map((n) => [n.id, n.to, n.text]), [
    ['a1', 'lead', 'Change 12 steps ready for review'],
    ['a2', 'qa-quinn', 'run the suite'],
    ['a3', 'qa-quinn', 'first line'],
    ['a4', 'qa-quinn', `${'x'.repeat(59)}…`],
  ]);
  assert.equal(a.notices[0].at, T0 + 1000);
  assert.equal(a.at, T0 + 9000);
});

test('activity: asking is a last AskUserQuestion without its result', () => {
  const ask = use(1, 'q1', 'AskUserQuestion', { questions: [] });
  assert.equal(activity(record([ask]), NAMES, T0).asking, true);
  assert.equal(activity(record([ask, result(2, 'q1')]), NAMES, T0).asking, false);
  assert.equal(activity(record([ask, result(2, 'q1'), use(3, 'b1', 'Bash', { command: 'ls' })]), NAMES, T0).asking, false);
  assert.equal(activity(record([]), NAMES, T0).asking, false);
});
```

- [ ] **Step 2: Run to see them fail**

Run: `cd crew && node --test hooks/office.test.js`
Expected: FAIL, `a.notices` is undefined.

- [ ] **Step 3: Extend `activity()` in `crew/hooks/activity.js`**

In the existing loop: a `SendMessage` `tool_use` on a record with a time, whose `input.to` is a string, becomes a notice keyed by its id (first one wins). `to` `team-lead` reads `lead`. `text` = `cut(…, 60)` of the first of: a string `summary`; the text after `ask:` on a line of a string `message`; the message's first line. A notice with no text is dropped. A `tool_result` with `is_error` removes the notice of its `tool_use_id`. Track the newest `tool_use` (name and id) and the ids that got a result, for `asking`.

- [ ] **Step 4: Run the tests**

Run: `cd crew && node --test hooks/office.test.js && node --test --test-name-pattern='activity' hooks/role-hook.test.js`
Expected: PASS, and the older activity tests still pass.

- [ ] **Step 5: Commit**

```bash
git add crew/hooks/activity.js crew/hooks/office.test.js
git commit -m "feat: read notices, a pending question and the newest time from a session record"
```

### Task 2: The activities and the lead's own record reach the page server

**Files:**
- Modify: `crew/hooks/status.js` (`activities()` about line 109, `current()` about line 308, the two `serve(` calls about lines 413 and 461, `module.exports`)
- Test: `crew/hooks/office.test.js`

**Interfaces:**
- Consumes: Task 1's `activity()`.
- Produces:
  - `leadActivity(dir, sessionId, env, now = Date.now())` returns an activity or `null`: `activity()` of `<project folder>/<sessionId>.jsonl`, the project folder computed as `activities()` computes it, `names` = the staffed names and `'user'`. Exported.
  - `current(dir, sessionId, env)` returns what it returns today plus `acts` (the `Map` given to `status()`) and `lead` (`leadActivity(...)`; `null` in the Codex branch and when `sessionId` is null).
  - Both `serve(` calls in `status.js` pass `state: () => current(dir, <the same session id as their rows>, process.env)` next to `rows`.

- [ ] **Step 1: Write the failing test**

```js
test('current: hands over each teammate\'s activity and the lead\'s own', () => {
  const l = lead(PLAN);                       // PLAN: an approved plan with a goal, as goal.test.js's GOAL
  teamOf(l, { 'engineer-alex': true, 'qa-quinn': false });
  const project = path.join(l.env.CLAUDE_CONFIG_DIR, 'projects', l.repo.replace(/[^A-Za-z0-9]/g, '-'));
  fs.mkdirSync(project, { recursive: true });
  fs.writeFileSync(path.join(project, `${l.id}.jsonl`), use(1, 'L1', 'SendMessage', { to: 'engineer-alex', summary: 'steps approved' }) + '\n');
  const head = JSON.stringify({ teamName: `session-${l.id.slice(0, 8)}`, agentName: 'engineer-alex' });
  fs.writeFileSync(path.join(project, 'e.jsonl'), [head, use(2, 'E1', 'SendMessage', { to: 'team-lead', summary: 'done' })].join('\n') + '\n');
  const st = status.current(l.dir, l.id, l.env);
  assert.deepEqual(st.lead.notices.map((n) => n.to), ['engineer-alex']);
  assert.deepEqual(st.acts.get('engineer-alex').notices.map((n) => n.text), ['done']);
  assert.ok(Array.isArray(st.rows));
  assert.equal(status.current(l.dir, null, { ...l.env, CREW_CODEX: '1' }).lead, null);
});
```

- [ ] **Step 2: Run to see it fail**

Run: `cd crew && node --test --test-name-pattern='current:' hooks/office.test.js`
Expected: FAIL, `st.lead` is undefined.

- [ ] **Step 3: Implement** `leadActivity()` and the two new fields of `current()`; pass `state` in both `serve(` calls. `activities()` itself keeps returning teammates only.

- [ ] **Step 4: Run**

Run: `cd crew && node --test hooks/office.test.js && node --test hooks/goal.test.js codex/hook.test.js`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add crew/hooks/status.js crew/hooks/office.test.js
git commit -m "feat: hand the activities and the lead's record to the page server"
```

### Task 3: The scene

**Files:**
- Create: `crew/hooks/office.js`
- Test: `crew/hooks/office.test.js`

**Interfaces:**
- Consumes: `report.js` `board(dir, { rows, now })`; `continue.js` `stage(dir).closed`; `role-hook.js` `staffed(dir)`, `nameRole(name)`; Task 1's activity shape.
- Produces: `scene(dir, { rows = null, acts = null, lead = null, now = Date.now() } = {})` returns

```js
{ task, stage, closed, paused, now,
  goal: { text, items: [{ n, done, text }] },
  cards: [{ id, mark, label, title, at }],     // label is board()'s ("Change 12"): the page's line of text needs it
  lead: { pose, label },
  people: [{ name, role, pose, label }],
  notices: [{ id, from, to, text, at }],
  needs }
```

Poses, labels, card places, `needs` and the notice window (to the lead or a staffed name, younger than 10 minutes = `600000` ms, oldest first, newest 20) are the spec's sections "The scene" and "Messages and the lead's activity". The lead types when `now - lead.at < 20000`. A person with no row has pose `desk` and label `''`. A missing `acts`, `lead`, or an activity without `notices` (Codex) counts as none.

- [ ] **Step 1: Write the failing tests**

Rows are plain objects, so the tables need no team. `row(name, more)` returns `{ name, role: name.startsWith('qa') ? 'qa' : 'engineer', state: 'idle', since: null, work: '', progress: '', waits: '', job: null, now: '', asks: '', due: '', ...more }`.

```js
test('scene: a teammate\'s pose, first match', () => {
  const l = lead(PLAN);
  const pose = (more) => scene(l.dir, { rows: [row('engineer-alex', more), row('qa-quinn')], now: T0 }).people[0];
  assert.deepEqual(pose({ state: 'laid off', waits: 'an answer' }), { name: 'engineer-alex', role: 'engineer', pose: 'away', label: 'laid off' });
  assert.equal(pose({ state: 'gone' }).pose, 'away');
  assert.equal(pose({ state: 'not spawned' }).pose, 'away');
  assert.equal(pose({ state: 'stopped' }).pose, 'away');
  assert.deepEqual([pose({ waits: 'an answer' }).pose, pose({ waits: 'an answer' }).label], ['question', 'asked a question']);
  assert.equal(pose({ state: 'working', asks: 'questions-engineer.md' }).pose, 'typing', 'a working asker types');
  assert.equal(pose({ state: 'working', progress: 'building 1/2', now: 'Bash: make' }).label, 'building 1/2 · Bash: make');
  assert.equal(pose({ job: { what: 'tests', since: T0 } }).pose, 'typing');
  assert.deepEqual([pose({ waits: 'qa-quinn' }).pose, pose({ waits: 'qa-quinn' }).label], ['coffee', 'waits for qa-quinn']);
  assert.deepEqual([pose({ progress: 'done' }).pose, pose({ progress: 'done' }).label], ['desk', 'done']);
  assert.equal(pose({}).label, 'idle');
  // No state known (three terminals): the files still say whom it waits for.
  assert.equal(pose({ state: null, waits: 'an answer' }).pose, 'question');
  assert.equal(pose({ state: null, waits: 'engineer-3' }).pose, 'coffee');
  assert.equal(pose({ state: null }).pose, 'desk');
  // No rows at all.
  assert.deepEqual(scene(l.dir, { now: T0 }).people.map((p) => [p.name, p.pose, p.label]), [['engineer-alex', 'desk', ''], ['qa-quinn', 'desk', '']]);
});

test('scene: the lead\'s pose, first match, and needs counted once', () => {
  const l = lead(PLAN);
  const of = (rows, leadAct) => scene(l.dir, { rows, lead: leadAct, now: T0 });
  const fresh = { at: T0 - 5000, asking: false, last: { what: 'Read' }, notices: [] };
  const asker = [row('engineer-alex', { waits: 'an answer' }), row('qa-quinn')];
  assert.deepEqual(of(asker, fresh).lead, { pose: 'you', label: 'needs your answer' });
  assert.equal(of(asker, { ...fresh, asking: true }).needs, 1, 'a question passed on is one');
  assert.equal(of([row('engineer-alex'), row('qa-quinn')], { ...fresh, asking: true }).needs, 1);
  assert.deepEqual(of([row('engineer-alex', { due: 'impl-checklist.md' }), row('qa-quinn')], fresh).lead, { pose: 'review', label: 'review due: impl-checklist.md' });
  assert.deepEqual(of([row('engineer-alex'), row('qa-quinn')], fresh).lead, { pose: 'typing', label: 'Read' });
  assert.deepEqual(of([row('engineer-alex'), row('qa-quinn')], { ...fresh, at: T0 - 20000 }).lead, { pose: 'desk', label: '' });
  assert.deepEqual(of([row('engineer-alex'), row('qa-quinn')], null).lead, { pose: 'desk', label: '' });
});

test('scene: a card is in the stack, on a desk or in the box', () => {
  // CARDS_PLAN: approved, "## Part 1" (Engineer: engineer-alex), "## Change 3" (Engineer: engineer-alex, QA: qa-quinn),
  //   "## Change 4" (Engineer: engineer-zed, a name no seat has, so the plan does not staff it).
  // CARDS_STEPS: impl-checklist.md with Part 1 approved and its boxes open, and Change 3 built ("done, QA not passed").
  // CARDS_PASS: a qa-report.md that passes the build and both changes.
  // Write the three after role-hook.test.js "0.44.0: dashboard: Blocked and In review", which puts a card in each column.
  const l = lead(CARDS_PLAN);
  l.put('impl-checklist.md', CARDS_STEPS);
  const rows = [row('engineer-alex'), row('qa-quinn')];
  const sc = scene(l.dir, { rows, now: T0 });
  assert.deepEqual(sc.cards.map((c) => [c.mark, c.label, c.at]), [['P1', 'Part 1', 'engineer-alex'], ['3', 'Change 3', 'qa-quinn'], ['4', 'Change 4', 'stack']]);
  l.put('qa-report.md', CARDS_PASS);
  l.put('done.md', 'Done: all of it\n');
  const after = scene(l.dir, { rows, now: T0 });
  assert.ok(after.cards.every((c) => c.at === 'done'));
  assert.equal(after.closed, true);
  assert.deepEqual([after.lead.pose, after.people[0].pose], ['cheer', 'cheer']);
  // Closed wins over paused.
  require('./pause.js').mark(l.dir);
  assert.equal(scene(l.dir, { rows, now: T0 }).lead.pose, 'cheer');
});

test('scene: paused rests everybody, notices keep their window, text stays text', () => {
  const l = lead(PLAN.replace('## Task', '## Change 1 <script>alert(1)</script>\nx\n\n## Task'));
  const rows = [row('engineer-alex', { state: 'working' }), row('qa-quinn')];
  assert.equal(scene(l.dir, { rows, now: T0 }).cards.find((c) => c.mark === '1').title, '<script>alert(1)</script>');
  const n = (id, to, s) => ({ id, to, text: id, at: T0 + s * 1000 });
  // One 11 minutes old, one to the user, 25 to the lead; the Codex kind of activity has no notices at all.
  const acts = new Map([
    ['engineer-alex', { notices: [n('old', 'lead', -660), n('out', 'user', -5), ...Array.from({ length: 25 }, (_, i) => n(`e${i}`, 'lead', -100 + i))] }],
    ['qa-quinn', { last: { what: '' }, said: '', waits: [] }],
  ]);
  const got = scene(l.dir, { rows, acts, lead: { at: 0, asking: false, notices: [n('l1', 'engineer-alex', -1)] }, now: T0 }).notices;
  assert.equal(got.length, 20);
  assert.deepEqual([got[0].id, got[0].from], ['e6', 'engineer-alex']);
  assert.deepEqual(got.at(-1), { id: 'l1', from: 'lead', to: 'engineer-alex', text: 'l1', at: T0 - 1000 });
  assert.ok(got.every((x) => x.id !== 'old' && x.id !== 'out'));
  require('./pause.js').mark(l.dir);
  const paused = scene(l.dir, { rows, now: T0 });
  assert.notEqual(paused.paused, '');
  assert.deepEqual([paused.lead.pose, ...paused.people.map((p) => p.pose)], ['rest', 'rest', 'rest']);
});
```

- [ ] **Step 2: Run to see them fail**

Run: `cd crew && node --test --test-name-pattern='scene:' hooks/office.test.js`
Expected: FAIL, `Cannot find module './office.js'`.

- [ ] **Step 3: Implement `scene()` in `crew/hooks/office.js`**

A card's `mark`: `String(n)` for a change, `P<n>` for a part, `plan` when its label is `The plan`. The first QA is the first staffed name whose role is `qa`.

- [ ] **Step 4: Run**

Run: `cd crew && node --test hooks/office.test.js`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add crew/hooks/office.js crew/hooks/office.test.js
git commit -m "feat: the office scene: poses, card places, notices"
```

### Task 4: The page, its routes and the server's record

**Files:**
- Modify: `crew/hooks/report.js` (`report()` header, `serve()`, `liveAddress()`, `record()`, `start()`, `module.exports`)
- Modify: `crew/hooks/dashboard.css:15` (`button.btn` becomes `button.btn,a.btn`, with `text-decoration:none`)
- Modify: `crew/hooks/office.js` (`page()`)
- Create: `crew/hooks/office.css`, `crew/hooks/office.client.js` (a first version that only shows the task's name; Tasks 6 and 7 fill it)
- Test: `crew/hooks/office.test.js`

**Interfaces:**
- Consumes: Task 3's `scene()`, Task 2's `state` option.
- Produces:
  - `office.page(dir, sc)` returns the HTML: `<title>` `<task>: crew office`; `office.css` and `office.client.js` inlined; `<svg id="office">`, `<p id="said" aria-live="polite">`, `<div id="lost" hidden>`, a link `<a class="btn" href="/" onclick="this.href='/'+location.search">Status</a>`; the scene as `window.CREW_OFFICE=<json>`.
  - `serve(dir, { ..., state = () => ({ rows: rows() }) })`: `/office` answers `page(dir, scene(dir, state()))`, `/office/data` answers the scene as JSON; both only when the server has a key (without one: 404). A `state()` that throws counts as `{}`.
  - `record(dir, port, key)` also writes `office: true`.
  - `liveRecord(dir)` returns `{ port, key, office }` (`key` null unless 32 hex, `office` a boolean) or `null`; `liveAddress()` is built on it. Exported.
  - `start(dir, codex, fit = () => true)` waits up to 3 s for a `liveRecord(dir)` for which `fit(record)` is true, and returns the address as today. Exported, with `OPEN` (the forwarding line) as `open(port)`.
  - `report()` puts `<a class="btn" href="/office" onclick="this.href='/office'+location.search">Office</a>` in the header's tools only when `live`.

- [ ] **Step 1: Write the failing tests**

`get(url)` is a small `http.get` promise giving `{ status, body }` (as `getWith` in `role-hook.test.js`).

```js
test('the page server gives the office only with the key, and the dashboard as before', async () => {
  const l = lead(PLAN);
  const key = 'a'.repeat(32);
  const { server, port } = await report.serve(l.dir, { port: 8820, last: 8839, key, state: () => ({ rows: [row('engineer-alex', { state: 'working' }), row('qa-quinn')] }) });
  try {
    const at = (p) => get(`http://127.0.0.1:${port}${p}`);
    assert.equal((await at('/office')).status, 403);
    assert.equal((await at('/office/data')).status, 403);
    const page = await at(`/office?k=${key}`);
    assert.equal(page.status, 200);
    assert.ok(page.body.includes('<title>weather: crew office</title>'));
    assert.ok(page.body.includes("fetch('/office/data' + location.search"));
    assert.ok(page.body.includes(`href="/" onclick="this.href='/'+location.search"`));
    const data = JSON.parse((await at(`/office/data?k=${key}`)).body);
    assert.equal(data.people[0].pose, 'typing');
    const dash = (await at(`/?k=${key}`)).body;
    assert.ok(dash.includes(`href="/office" onclick="this.href='/office'+location.search"`));
    assert.equal(JSON.parse((await at(`/data?k=${key}`)).body).task, 'weather');
    // Review focus 4: the folder is gone.
    fs.rmSync(l.dir, { recursive: true });
    assert.equal((await at(`/office/data?k=${key}`)).status, 500);
  } finally {
    server.close();
  }
});

test('a snapshot has no Office link, a keyless server no office, and a title cannot end the script', async () => {
  const l = lead(PLAN.replace('## Task', '## Change 1 </script><script>alert(1)</script>\nx\n\n## Task'));
  assert.ok(!report.report(l.dir).includes('href="/office"'));
  const html = office.page(l.dir, office.scene(l.dir));
  assert.ok(!html.includes('</script><script>alert(1)'));
  assert.ok(html.includes('\\u003c/script>'));
  const { server, port } = await report.serve(l.dir, { port: 8840, last: 8859 });
  try {
    assert.equal((await get(`http://127.0.0.1:${port}/office`)).status, 404);
  } finally {
    server.close();
  }
});

test('the server\'s record says it knows the office', () => {
  const l = lead(PLAN);
  report.record(l.dir, 8765, 'b'.repeat(32));
  assert.deepEqual(report.liveRecord(l.dir), { port: 8765, key: 'b'.repeat(32), office: true });
  fs.writeFileSync(path.join(l.dir, 'idle', 'report.json'), JSON.stringify({ port: 8765, pid: process.pid, key: 'b'.repeat(32) }));
  assert.equal(report.liveRecord(l.dir).office, false);
});
```

- [ ] **Step 2: Run to see them fail**

Run: `cd crew && node --test --test-name-pattern='page server|snapshot|record says' hooks/office.test.js`
Expected: FAIL (`/office` answers 404 with the key; `liveRecord` is not a function).

- [ ] **Step 3: Implement** the interfaces above. The first `office.client.js` sets the title and holds the poll: `setInterval` of `4000` ms doing `fetch('/office/data' + location.search, { cache: 'no-store' })`.

- [ ] **Step 4: Run**

Run: `cd crew && node --test hooks/office.test.js && node --test --test-name-pattern='report|dashboard|keyed|watch' hooks/role-hook.test.js`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add crew/hooks/report.js crew/hooks/dashboard.css crew/hooks/office.js crew/hooks/office.css crew/hooks/office.client.js crew/hooks/office.test.js
git commit -m "feat: serve the office page and its data beside the dashboard"
```

### Task 5: The command, for Claude Code and Codex

**Files:**
- Modify: `crew/hooks/office.js` (`lines()`, `note()`)
- Modify: `crew/hooks/status.js` (the four refusals of `note()` move into an exported `refused(sessionId, argText, env, kind, head)` that returns the refusal text or `null`; `note()` calls it)
- Modify: `crew/hooks/role-hook.js:89` (`COMMANDS` gets `'visualize'`) and beside line 849 (the `/crew:status` route)
- Create: `crew/skills/visualize/SKILL.md`
- Modify: `crew/codex/hook.js` (`commands` list; a `visualize` branch beside `status`), `crew/codex/skills/crew/SKILL.md:78` (name `visualize` with `status`)
- Test: `crew/hooks/office.test.js`, `crew/codex/hook.test.js`

**Interfaces:**
- Consumes: Task 4's `liveRecord()`, `start()`, `open()`.
- Produces:
  - `office.lines(state, env, { start = report.start } = {})` returns the lines to give under `Office page:`. `state` is `{ dir, mode }`.
    - `env.CREW_REPORT === 'file'`: one line, `The office needs the live page, and CREW_REPORT=file keeps pages off the network: there is no office with that setting.`
    - a live record with `office` and a `key`: `office http://localhost:<port>/office?k=<key>`, then `open(port)`.
    - otherwise `start(dir, mode === 'codex', (r) => r.office && r.key)`, then the same two lines from the new record, then `It stops after 30 minutes with no page open; /crew:visualize starts it again.` When a live record existed before: also `An older page server of this task was replaced: a status page that was open needs its new link from /crew:status.`
    - no fitting record after the start: `The office could not be served: no page server could be started.`
  - `office.note(sessionId, argText, env, deps)` returns the hook's note: `refused(..., 'visualize', 'CREW OFFICE')` when it gives one; with no `plan.md`, `CREW OFFICE: task <task> has no plan.md yet. The office opens once the plan exists. Say that in one line and stop.`; else `CREW OFFICE for task <task>.`, `Office page:`, the lines, and `Give the lines under "Office page:" unchanged, then one line saying what the page shows. Write no file, send no notice, start no step.`

- [ ] **Step 1: Write the failing tests**

```js
test('/crew:visualize: the link for the lead, and nothing for anyone else', () => {
  const l = lead(PLAN);
  const env = { ...l.env, CREW_REPORT: '' };
  report.record(l.dir, 8765, 'c'.repeat(32));          // this test process is the "server"
  const note = office.note(l.id, '', env);
  assert.ok(note.startsWith('CREW OFFICE for task weather.\nOffice page:\noffice http://localhost:8765/office?k=' + 'c'.repeat(32) + '\n'));
  assert.match(note, /ssh -L 8765:127\.0\.0\.1:8765 /);
  assert.ok(!/replaced/.test(note));
  assert.match(office.note(l.id, 'other-task', env), /^CREW OFFICE: this session holds the lead role on task weather/);
  assert.match(office.note('no-such-session', '', env), /^CREW OFFICE: this session holds no crew role/);
  assert.match(office.note(l.id, '', l.env), /CREW_REPORT=file keeps pages off the network/);
  // Through the hook, as the user types it.
  assert.match(l.say('/crew:visualize'), /CREW OFFICE for task weather\./);
  // The status note's refusals are word for word what they were.
  assert.match(status.note('no-such-session', '', env), /^CREW STATUS: this session holds no crew role, so it has no task\. Report nothing\. Tell the user to type \/crew:status in the lead's terminal of the task\.$/);
});

test('/crew:visualize: an older or keyless server is replaced, and the note says so', () => {
  const l = lead(PLAN);
  const env = { ...l.env, CREW_REPORT: '' };
  const info = path.join(l.dir, 'idle', 'report.json');
  const fake = (dir) => { report.record(dir, 8766, 'd'.repeat(32)); return 'started'; };
  for (const old of [{ port: 8765, pid: process.pid, key: 'c'.repeat(32) }, { port: 8765, pid: process.pid, key: null, office: true }]) {
    fs.mkdirSync(path.dirname(info), { recursive: true });
    fs.writeFileSync(info, JSON.stringify(old));
    const note = office.note(l.id, '', env, { start: fake });
    assert.match(note, /office http:\/\/localhost:8766\/office\?k=d{32}\n/);
    assert.match(note, /An older page server of this task was replaced: a status page that was open needs its new link from \/crew:status\./);
  }
  fs.rmSync(info);
  const first = office.note(l.id, '', env, { start: fake });
  assert.ok(!/replaced/.test(first) && /stops after 30 minutes/.test(first));
  fs.rmSync(info);
  assert.match(office.note(l.id, '', env, { start: () => null }), /could not be served/);
  // A plan-less task.
  const none = lead();
  assert.match(office.note(none.id, '', { ...none.env, CREW_REPORT: '' }), /has no plan\.md yet/);
});

test('the visualize skill and the command lists', () => {
  const skill = fs.readFileSync(path.join(__dirname, '..', 'skills', 'visualize', 'SKILL.md'), 'utf8');
  assert.match(skill, /^---\nname: visualize\n/);
  assert.match(skill, /disable-model-invocation: true/);
  assert.match(skill, /Office page:/);
  // 'visualize' is a command, so no task takes its name: in a repo and a session of its own, /crew visualize leaves no role record.
  const root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'crew-office-')));
  const repo = path.join(root, 'repo');
  fs.mkdirSync(repo);
  execFileSync('git', ['init', '-q', repo]);
  const env = { HOME: root, PATH: process.env.PATH, CLAUDE_CONFIG_DIR: path.join(root, '.claude'), CLAUDE_CODE_EXPERIMENTAL_AGENT_TEAMS: '1', CREW_REPORT: 'file' };
  const id = '90a1ffff-aaaa-4bbb-8ccc-000000000000';
  handle({ hook_event_name: 'UserPromptSubmit', session_id: id, cwd: repo, prompt: '/crew visualize' }, env);
  assert.equal(readState(id, env), null);
});
```

In `crew/codex/hook.test.js`, beside the `status` command's test and with its helpers: `$crew visualize` under `CREW_REPORT=file` gives the "no office with that setting" line and starts no task named `visualize`.

- [ ] **Step 2: Run to see them fail**

Run: `cd crew && node --test --test-name-pattern='visualize' hooks/office.test.js codex/hook.test.js`
Expected: FAIL, `office.note is not a function`.

- [ ] **Step 3: Implement.** `SKILL.md` follows `crew/skills/status/SKILL.md` in form and frontmatter: the note starts `CREW OFFICE`; give the lines under `Office page:` unchanged, the link whole with its key; add one line saying the page shows the team as a pixel office that follows the task live; if the note says there is nothing to show, say what it says and stop; write no file, send no notice.

- [ ] **Step 4: Run**

Run: `cd crew && node --test hooks/office.test.js codex/hook.test.js && node --test --test-name-pattern='status' hooks/role-hook.test.js`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add crew/hooks crew/skills/visualize crew/codex
git commit -m "feat: /crew:visualize gives the office's link, for Claude Code and Codex"
```

### Task 6: What moves between two scenes

**Files:**
- Modify: `crew/hooks/office.client.js`
- Test: `crew/hooks/office.test.js`

**Interfaces:**
- Produces, at the top of `office.client.js`, plain functions that touch no browser object, exported when `typeof module !== 'undefined'`:
  - `diff(prev, next, seen)` returns `{ events, seen }`. `prev` null: no events, `seen` = the newest notice's `at` (0 without notices).
  - An event is one of: `{ kind: 'resumed' }`, `{ kind: 'notice', from, to, text }`, `{ kind: 'card', id, mark, label, from, to, instant }`, `{ kind: 'tick', n, text }`, `{ kind: 'pose', who, from, to }` (`who` a name or `'lead'`), `{ kind: 'paused' }`, `{ kind: 'closed' }`; they come in that order of kinds.
  - `say(event)` returns the line of text, or `''` for a pose: `engineer-alex → lead: <text>`; `<label> is done` (to `done`), `<label> is with <name>` (to a person), `<label> is back in the stack`; `Goal item <n> is done: <text>`; `The task is paused`; `The task goes on`; `The task is closed`.

- [ ] **Step 1: Write the failing tests**

`sc(more)` returns a minimal scene: `{ now: T0, closed: false, paused: '', goal: { items: [] }, cards: [], lead: { pose: 'desk' }, people: [], notices: [], needs: 0, ...more }`. `nt(id, s)` returns `{ id, from: 'engineer-alex', to: 'lead', text: id, at: T0 + s * 1000 }`.

```js
const { diff, say } = require('./office.client.js');

test('diff: the first scene plays nothing and remembers the newest notice', () => {
  assert.deepEqual(diff(null, sc({ notices: [nt('a', -30), nt('b', -5)] }), 0), { events: [], seen: T0 - 5000 });
  assert.deepEqual(diff(null, sc(), 0), { events: [], seen: 0 });
});

test('diff: notices play once, only fresh ones, three at most', () => {
  const one = diff(sc(), sc({ notices: [nt('a', -10)] }), 0);
  assert.deepEqual(one.events, [{ kind: 'notice', from: 'engineer-alex', to: 'lead', text: 'a' }]);
  assert.deepEqual(diff(sc(), sc({ notices: [nt('a', -10)] }), one.seen).events, []);
  const old = diff(sc(), sc({ notices: [nt('a', -61)] }), 0);
  assert.deepEqual([old.events, old.seen], [[], T0 - 61000]);
  const five = diff(sc(), sc({ notices: [1, 2, 3, 4, 5].map((i) => nt(`n${i}`, -10 + i)) }), 0);
  assert.deepEqual(five.events.map((e) => e.text), ['n3', 'n4', 'n5']);
  assert.equal(five.seen, T0 - 5000);
});

test('diff: cards, ticks, poses, pause and close; a burst is instant; a new face is no event', () => {
  const card = (id, at) => ({ id, mark: id, label: `Change ${id}`, title: '', at });
  const a = sc({ cards: [card('1', 'stack')], goal: { items: [{ n: 1, done: false, text: 'boots' }] }, people: [{ name: 'engineer-alex', pose: 'desk' }] });
  const b = sc({ cards: [card('1', 'engineer-alex'), card('2', 'stack')], goal: { items: [{ n: 1, done: true, text: 'boots' }] },
    people: [{ name: 'engineer-alex', pose: 'typing' }, { name: 'engineer-3', pose: 'desk' }], lead: { pose: 'review' }, paused: 'now' });
  assert.deepEqual(diff(a, b, 0).events, [
    { kind: 'card', id: '1', mark: '1', label: 'Change 1', from: 'stack', to: 'engineer-alex', instant: false },
    { kind: 'tick', n: 1, text: 'boots' },
    { kind: 'pose', who: 'lead', from: 'desk', to: 'review' },
    { kind: 'pose', who: 'engineer-alex', from: 'desk', to: 'typing' },
    { kind: 'paused' },
  ]);
  assert.deepEqual(diff(b, sc({ ...a, closed: true }), 0).events.map((e) => e.kind), ['resumed', 'card', 'pose', 'pose', 'closed']);
  const many = (at) => sc({ cards: [1, 2, 3, 4, 5, 6].map((i) => card(String(i), at)) });
  assert.ok(diff(many('stack'), many('done'), 0).events.every((e) => e.instant === true));
  assert.equal(say({ kind: 'notice', from: 'engineer-alex', to: 'lead', text: 'steps ready' }), 'engineer-alex → lead: steps ready');
  assert.equal(say({ kind: 'card', label: 'Change 12', to: 'done' }), 'Change 12 is done');
  assert.equal(say({ kind: 'card', label: 'Change 12', to: 'qa-quinn' }), 'Change 12 is with qa-quinn');
  assert.equal(say({ kind: 'tick', n: 3, text: 'mic is named' }), 'Goal item 3 is done: mic is named');
  assert.equal(say({ kind: 'pose', who: 'lead' }), '');
});
```

- [ ] **Step 2: Run to see them fail**

Run: `cd crew && node --test --test-name-pattern='diff:' hooks/office.test.js`
Expected: FAIL, `diff is not a function`.

- [ ] **Step 3: Implement `diff()` and `say()`.** A notice is new when `at > seen`, fresh when `next.now - at < 60000`. The returned `seen` is the newest `at` among `next.notices`, never less than the `seen` given. More than 5 card events in one diff: all of them `instant: true`. A card or a person present in only one of the two scenes gives no event. The browser part of the file stays inside `if (typeof document !== 'undefined')`, so Node can load it.

- [ ] **Step 4: Run**

Run: `cd crew && node --test hooks/office.test.js`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add crew/hooks/office.client.js crew/hooks/office.test.js
git commit -m "feat: the office's events, from one scene to the next"
```

### Task 7: The drawing

**Files:**
- Modify: `crew/hooks/office.client.js`, `crew/hooks/office.css`
- Test: `crew/hooks/office.test.js` (the layout only)

**Interfaces:**
- Consumes: Task 6's `diff()` and `say()`; the scene; the sprite data and the room of the spec's "The page" and appendix; the two mockups for sizes, colors and motion.
- Produces:
  - `layout(people)` (pure, exported like `diff`): `people` is the scene's list; returns `{ width: 480, height, lead: { x, y }, stack: { x, y }, box: { x, y }, you: { x, y }, coffee: Array<{ x, y }>, desks: { [name]: { x, y } } }`, all in scene units. Desks are 92 wide and stand three to a row, right of x 160; `height` is `230` for one row and grows by `64` for each further row; `you` and the `coffee` places (one for each person) move down by the same amount.
  - In the browser: `draw(scene)` builds or updates the SVG; `play(events)` runs them one after the other; the poll calls `diff`, `draw`, `play` and writes `say()` of the last event with a text into `#said`.

- [ ] **Step 1: Write the failing test**

```js
test('layout: three desks to a row, and the room grows with the team', () => {
  const team = (n) => Array.from({ length: n }, (_, i) => ({ name: `p${i}`, role: 'engineer' }));
  const two = layout(team(2));
  assert.deepEqual([two.width, two.height], [480, 230]);
  assert.equal(two.desks.p0.y, two.desks.p1.y);
  const seven = layout(team(7));           // the largest team
  assert.equal(seven.height, 230 + 2 * 64);
  assert.equal(seven.you.y, two.you.y + 2 * 64);
  const spots = Object.values(seven.desks);
  assert.equal(new Set(spots.map((d) => `${d.x},${d.y}`)).size, 7, 'no two desks on one spot');
  assert.equal(new Set(spots.map((d) => d.y)).size, 3);
  assert.ok(spots.every((d) => d.x >= 160 && d.x + 92 <= 480), 'right of the lead\'s corner, inside the room');
  assert.equal(new Set(seven.coffee.map((c) => `${c.x},${c.y}`)).size, 7, 'a place at the coffee corner for each');
});
```

- [ ] **Step 2: Run to see it fail**

Run: `cd crew && node --test --test-name-pattern='layout:' hooks/office.test.js`
Expected: FAIL, `layout is not a function`.

- [ ] **Step 3: Implement `layout()`, then the drawing**, in this order, looking at the page after each (Step 4's command):
  1. The sprites: the appendix's `PAL`, `HUMAN`, `FOLK`, one image per person through a 20 × 26 canvas; a person's hair and shirt from a list of five by its place among those of its role; the blink frame.
  2. The still room for `layout(people)`: wall, window, goal board, DONE box, lead's desk, NEXT stack, desks, coffee corner, YOU, the names and labels (cut with `…`, whole text in `<title>`).
  3. Poses and card places from the scene (the spec's table "Where a character is").
  4. `play()`: walks as CSS transitions of a group's `transform`; a notice's walk, 4 s bubble and walk back; a card's flight (none when `instant`); the tick's three blinks; dimming for paused; confetti for 10 s on `closed`.
  5. The tab's title with `(n) `; the "lost its server" bar after three missed polls; `prefers-reduced-motion`.

  Every text goes in with `textContent`. No `innerHTML` with scene text anywhere in the file.

- [ ] **Step 4: See it**

A scratch script (in the session's scratch folder, not committed) makes a task folder with a plan of four changes and serves it with `report.serve(dir, { key, port, state })`, where `state` returns made-up rows and notices that change every few seconds through all poses. Take headless-Chrome screenshots of `/office?k=<key>` with two teammates and with five, and look at each: nothing overlaps, every label is readable, the stack, the desks' cards and the DONE box match the scene.

Run: `cd crew && node --test hooks/office.test.js && grep -c innerHTML hooks/office.client.js`
Expected: PASS, and `0`.

- [ ] **Step 5: Commit**

```bash
git add crew/hooks/office.client.js crew/hooks/office.css crew/hooks/office.test.js
git commit -m "feat: draw the office: the room, the crew, and what moves"
```

### Task 8: Docs, version, the whole suite, and the measurement

**Files:**
- Modify: `README.md` (command table about line 105; a section `## The office` after `## The dashboard`; the contents list; the Codex commands)
- Modify: `crew/.claude-plugin/plugin.json`, `crew/.codex-plugin/plugin.json`, `crew/hooks/role-hook.test.js`, `crew/codex/hook.test.js` (1.7.0 becomes 1.8.0)
- Test: `crew/hooks/office.test.js`

- [ ] **Step 1: Write the failing test**

```js
test('1.8.0: the README has the command and its section', () => {
  const readme = fs.readFileSync(path.join(__dirname, '..', '..', 'README.md'), 'utf8');
  assert.match(readme, /^\| `\/crew:visualize` \| none \| /m);
  assert.match(readme, /^## The office$/m);
  assert.equal(require('../.claude-plugin/plugin.json').version, '1.8.0');
});
```

- [ ] **Step 2: Run to see it fail**

Run: `cd crew && node --test --test-name-pattern='1.8.0' hooks/office.test.js`
Expected: FAIL.

- [ ] **Step 3: Write the docs and bump the version.** The section says, in the README's plain style: what the command gives; what each pose means (the spec's table, in words); that it costs no tokens and changes nothing; the two "less to show" cases; that the first use after an update replaces an older page server.

- [ ] **Step 4: Run everything**

```bash
T=<scratch>/ts; mkdir -p $T; find $T -name '*.txt' -delete; cd <worktree>
for f in crew/hooks/goal crew/hooks/brief crew/hooks/handover crew/hooks/seat crew/hooks/office crew/codex/hook; do node --test $f.test.js > $T/$(echo $f | tr / -).txt 2>&1 & done
node --test --test-name-pattern='/^[0-9]/' crew/hooks/role-hook.test.js > $T/role-a.txt 2>&1 &
node --test --test-skip-pattern='/^[0-9]/' crew/hooks/role-hook.test.js > $T/role-b.txt 2>&1 &
wait; grep -hE "^(✖|ℹ (pass|fail))" $T/*.txt | sort | uniq -c
claude plugin validate crew && claude plugin validate .
```

Expected: no `✖` line, every `ℹ fail 0`, both validations pass.

- [ ] **Step 5: Measure one answer of `/office/data`**

A scratch script fills a task folder to 10 MB (long checklists and reports), gives it four teammates with 300 KB session records each, and times `office.scene(dir, status.current(dir, id, env))` twenty times.
Expected: the median is at most 300 ms. If it is more, cache `board()`'s part of the scene by `report.version(dir)` inside `office.js`, add a test that a second call with an unchanged folder does not read `plan.md` again, and measure again. Write the number in the pull request's text.

- [ ] **Step 6: Commit**

```bash
git add README.md crew
git commit -m "release: bump Crew to 1.8.0"
```

### Task 9: A live team run

No file changes unless the run finds a defect (then: a failing test first, the fix, and this task again).

- [ ] **Step 1:** Start a real team on a small task in a private tmux server, with the plugin from this worktree (`--plugin-dir <worktree>/crew`, the recipe used for 1.7.0's live check). Type `/crew:visualize` in the lead's pane.
  Expected: the answer is the `office http://localhost:<port>/office?k=<key>` line and one more line.
- [ ] **Step 2:** Open the link in headless Chrome and take a screenshot every few seconds while the team works.
  Expected, each seen at least once: a teammate typing with its card on the desk; a message walk with its bubble's text matching the notice in the session record; a card moving to the QA's desk and to the DONE box; a goal tick; the lead by YOU with `(1)` in the title while a question is open; confetti and the banner after `done.md`.
- [ ] **Step 3:** Open the dashboard from the Office page's `Status` link and back.
  Expected: both load with the key; the dashboard looks as it did at 1.7.0, plus its `Office` link.
- [ ] **Step 4:** End the run: stop the tmux server started for it and remove, by exact path, only this run's entries (the recipe's list). Report what was seen and what was not.
