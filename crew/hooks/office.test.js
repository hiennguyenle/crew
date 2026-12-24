// The office (/crew:visualize): what a session record tells (activity.js), the scene the server builds
// (office.js), its page and routes (report.js), the command, and what moves between two scenes (office.client.js).
require('./test-tmp.js');
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const { handle, readState } = require('./role-hook.js');
const { activity } = require('./activity.js');
const http = require('node:http');
const status = require('./status.js');
const report = require('./report.js');
const office = require('./office.js');
const { scene, place } = office;

const T0 = Date.parse('2026-12-23T08:00:00Z');
const at = (s) => new Date(T0 + s * 1000).toISOString();
const use = (s, id, name, input) => JSON.stringify({ type: 'assistant', timestamp: at(s), message: { content: [{ type: 'tool_use', id, name, input }] } });
const result = (s, id, more = {}) => JSON.stringify({ type: 'user', timestamp: at(s), message: { content: [{ type: 'tool_result', tool_use_id: id, ...more }] } });
const record = (lines) => {
  const f = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'crew-office-')), 's.jsonl');
  fs.writeFileSync(f, lines.join('\n') + '\n');
  return f;
};
const NAMES = ['engineer-alex', 'qa-quinn', 'lead', 'user'];

const HEAD = 'Start: approved by the user\nBase commit: none\nUncommitted at start: clean\nTeammates: default\n';
const PLAN = `${HEAD}Goal: The watch face shows the weather.\n\n## Done when\n- [x] 1. It builds.\n- [ ] 2. It reads the weather.\n\n## Task\nx\n`;
let count = 0;
// A team lead with a task folder, as /crew makes it (goal.test.js has the same helper).
function lead(plan) {
  const root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'crew-office-')));
  const repo = path.join(root, 'repo');
  fs.mkdirSync(repo);
  execFileSync('git', ['init', '-q', repo]);
  const env = { HOME: root, PATH: process.env.PATH, CLAUDE_CONFIG_DIR: path.join(root, '.claude'), CLAUDE_CODE_EXPERIMENTAL_AGENT_TEAMS: '1', CREW_REPORT: 'file' };
  const id = `0ff1${String(++count).padStart(4, '0')}-aaaa-4bbb-8ccc-000000000000`;
  const send = (event, more = {}) => {
    const out = handle({ hook_event_name: event, session_id: id, cwd: repo, ...more }, env);
    return out ? JSON.parse(out) : {};
  };
  const say = (prompt) => (send('UserPromptSubmit', { prompt }).hookSpecificOutput || {}).additionalContext || '';
  say('/crew weather');
  const { dir } = readState(id, env);
  const put = (name, text) => fs.writeFileSync(path.join(dir, name), text);
  if (plan) put('plan.md', plan);
  return { root, repo, env, id, dir, send, say, put };
}
const get = (url) =>
  new Promise((resolve, reject) => {
    // No kept-alive socket: the next test's server may get the port a closed one had.
    http
      .get(url, { agent: false }, (res) => {
        let body = '';
        res.on('data', (c) => (body += c));
        res.on('end', () => resolve({ status: res.statusCode, body }));
      })
      .on('error', reject);
  });
// A row as status.js gives it for a teammate.
const row = (name, more = {}) => ({ name, role: name.startsWith('qa') ? 'qa' : 'engineer', state: 'idle', since: null, work: '', progress: '', waits: '', job: null, now: '', asks: '', due: '', ...more });
const teamOf = ({ env, id }, members) => {
  const file = path.join(env.CLAUDE_CONFIG_DIR, 'teams', `session-${id.slice(0, 8)}`, 'config.json');
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, JSON.stringify({ members: [{ name: 'team-lead' }, ...Object.entries(members).map(([name, isActive], i) => ({ name, isActive, tmuxPaneId: `%${i + 1}` }))] }));
};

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

test('current: hands over each teammate\'s activity and the lead\'s own', () => {
  const l = lead(PLAN);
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
  // No state known (three terminals): the files still say whom it waits for, and nobody is called idle.
  assert.equal(pose({ state: null, waits: 'an answer' }).pose, 'question');
  assert.equal(pose({ state: null, waits: 'engineer-ben' }).pose, 'coffee');
  assert.deepEqual([pose({ state: null }).pose, pose({ state: null }).label], ['desk', '']);
  // No rows at all.
  assert.deepEqual(scene(l.dir, { now: T0 }).people.map((p) => [p.name, p.pose, p.label]), [['engineer-alex', 'desk', ''], ['qa-quinn', 'desk', '']]);
});

test('scene: the lead\'s pose, first match, and needs counted once', () => {
  const l = lead(PLAN);
  const of = (rows, leadAct) => scene(l.dir, { rows, lead: leadAct, now: T0 });
  const fresh = { at: T0 - 5000, asking: false, last: { what: 'Read' }, notices: [] };
  const asker = [row('engineer-alex', { waits: 'an answer' }), row('qa-quinn')];
  const calm = [row('engineer-alex'), row('qa-quinn')];
  assert.deepEqual(of(asker, fresh).lead, { pose: 'you', label: 'needs your answer' });
  assert.equal(of(asker, fresh).needs, 1);
  assert.equal(of(asker, { ...fresh, asking: true }).needs, 1, 'a question passed on is one');
  assert.equal(of(calm, { ...fresh, asking: true }).needs, 1);
  assert.equal(of(calm, { ...fresh, asking: true }).lead.pose, 'you');
  assert.deepEqual(of([row('engineer-alex', { due: 'impl-checklist.md' }), row('qa-quinn')], fresh).lead, { pose: 'review', label: 'review due: impl-checklist.md' });
  assert.deepEqual(of(calm, fresh).lead, { pose: 'typing', label: 'Read' });
  assert.deepEqual(of(calm, { ...fresh, at: T0 - 20000 }).lead, { pose: 'desk', label: '' });
  assert.deepEqual(of(calm, null).lead, { pose: 'desk', label: '' });
  assert.equal(of(calm, null).needs, 0);
});

test('scene: a card is in the stack, on a desk or in the box', () => {
  const staff = ['engineer-alex', 'engineer-ben', 'qa-quinn', 'qa-tess'];
  const at = (card) => place({ pill: ['building'], engineer: 'engineer-alex', qa: '', ...card }, staff);
  assert.equal(at({ column: 'done', pill: ['done'] }), 'done');
  assert.equal(at({ column: 'backlog', pill: ['plan'] }), 'stack');
  assert.equal(at({ column: 'blocked', blocked: { kind: 'task' }, pill: ['plan'] }), 'stack', 'queued behind another card');
  assert.equal(at({ column: 'review', pill: ['qa'], qa: 'qa-tess' }), 'qa-tess');
  assert.equal(at({ column: 'review', pill: ['qa'] }), 'qa-quinn', 'no QA named: the first one');
  assert.equal(at({ column: 'blocked', blocked: { kind: 'you' }, pill: ['qa'], qa: 'qa-zed' }), 'qa-quinn', 'a QA the plan does not staff');
  assert.equal(at({ column: 'progress', engineer: 'engineer-ben' }), 'engineer-ben');
  assert.equal(at({ column: 'blocked', blocked: { kind: 'lead' }, pill: ['review'] }), 'engineer-alex');
  assert.equal(at({ column: 'progress', engineer: 'engineer-zed' }), 'stack', 'an engineer the plan does not staff');
  // On a real folder, as the dashboard reads it: a part being built, a part with QA, two changes queued, one not started.
  const l = lead(`${HEAD}Goal: g\n\n## Done when\n- [x] 1. a\n\n# Build\n## Part 1: A\nEngineer: engineer-alex\nA.\n## Part 2: B\nEngineer: engineer-ben\nB.\n## Change 3 (user)\nEngineer: engineer-alex\nC.\n## Change 4 (user)\nEngineer: engineer-alex\nD.\n## Change 5 (user)\nEngineer: engineer-ben\nQA: qa-tess\nE.\n`);
  l.put('impl-checklist.md', 'Verdict: approved\n- [x] a\n- [ ] b\n');
  l.put('impl-checklist-engineer-ben.md', 'Verdict: approved\n- [x] a\n## Implementation done\n');
  const sc = scene(l.dir, { now: T0 });
  assert.deepEqual(sc.people.map((p) => p.name), ['engineer-alex', 'engineer-ben', 'qa-quinn', 'qa-tess']);
  assert.deepEqual(sc.cards.map((c) => [c.id, c.mark, c.label, c.at]), [
    ['part-1', 'P1', 'Part 1', 'engineer-alex'],
    ['part-2', 'P2', 'Part 2', 'qa-quinn'],
    ['change-3', '3', 'Change 3', 'stack'],
    ['change-4', '4', 'Change 4', 'stack'],
    ['change-5', '5', 'Change 5', 'stack'],
  ]);
  assert.equal(sc.cards[0].title, 'A');
  assert.deepEqual(sc.goal, { text: 'g', items: [{ n: 1, done: true, text: 'a' }] });
});

test('scene: a closed task cheers, also when it is paused', () => {
  const l = lead(PLAN.replace('- [ ] 2.', '- [x] 2.'));
  l.put('impl-checklist.md', 'Verdict: approved\n- [x] a\n## Implementation done\n');
  l.put('qa-report.md', 'Verdict: pass\n');
  const rows = [row('engineer-alex', { waits: 'an answer' }), row('qa-quinn')];
  assert.equal(scene(l.dir, { rows, now: T0 }).closed, false, 'passed, not closed');
  l.put('cleanup-engineer.md', 'Cleaned: 2026-12-23 09:58 by engineer\n');
  l.put('done.md', 'Done: all of it\n');
  const sc = scene(l.dir, { rows, now: T0 });
  assert.equal(sc.closed, true);
  assert.deepEqual(sc.cards.map((c) => [c.mark, c.at]), [['plan', 'done']]);
  assert.deepEqual([sc.lead.pose, ...sc.people.map((p) => p.pose)], ['cheer', 'cheer', 'cheer']);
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
    assert.ok(page.body.includes('window.CREW_OFFICE={"task":"weather"'));
    const data = JSON.parse((await at(`/office/data?k=${key}`)).body);
    assert.equal(data.people[0].pose, 'typing');
    const dash = (await at(`/?k=${key}`)).body;
    assert.ok(dash.includes(`href="/office" onclick="this.href='/office'+location.search"`));
    assert.equal(JSON.parse((await at(`/data?k=${key}`)).body).task, 'weather');
    // The folder is gone (/crew:cleanup) while a page is open: an error to the page, no crash.
    fs.rmSync(l.dir, { recursive: true });
    assert.equal((await at(`/office/data?k=${key}`)).status, 500);
    assert.equal((await at(`/version?k=${key}`)).status, 200, 'the server still answers');
  } finally {
    server.close();
  }
});

test('a snapshot and a keyless server have no office, a state that throws leaves the files\' part, and a title cannot end the script', async () => {
  const l = lead(PLAN.replace('## Task', '## Change 1 </script><script>alert(1)</script>\nx\n\n## Task'));
  assert.ok(!report.report(l.dir).includes('href="/office"'));
  const html = office.page(office.scene(l.dir));
  assert.ok(!html.includes('</script><script>alert(1)'));
  assert.ok(html.includes('\\u003c/script>'));
  const plain = await report.serve(l.dir, { port: 8840, last: 8859 });
  try {
    assert.equal((await get(`http://127.0.0.1:${plain.port}/office`)).status, 404);
    assert.ok(!(await get(`http://127.0.0.1:${plain.port}/`)).body.includes('href="/office"'), 'no link to a page it does not serve');
  } finally {
    plain.server.close();
  }
  const key = 'e'.repeat(32);
  const keyed = await report.serve(l.dir, { port: 8840, last: 8859, key, state: () => { throw new Error('no team'); } });
  try {
    const data = JSON.parse((await get(`http://127.0.0.1:${keyed.port}/office/data?k=${key}`)).body);
    assert.deepEqual(data.people.map((p) => p.pose), ['desk', 'desk']);
  } finally {
    keyed.server.close();
  }
});

test('the server\'s record says it knows the office', () => {
  const l = lead(PLAN);
  report.record(l.dir, 8765, 'b'.repeat(32));
  assert.deepEqual(report.liveRecord(l.dir), { port: 8765, key: 'b'.repeat(32), office: true });
  fs.writeFileSync(path.join(l.dir, 'idle', 'report.json'), JSON.stringify({ port: 8765, pid: process.pid, key: 'b'.repeat(32) }));
  assert.equal(report.liveRecord(l.dir).office, false);
  fs.writeFileSync(path.join(l.dir, 'idle', 'report.json'), JSON.stringify({ port: 8765, pid: process.pid, key: null, office: true }));
  assert.deepEqual(report.liveRecord(l.dir), { port: 8765, key: null, office: true });
  fs.rmSync(path.join(l.dir, 'idle', 'report.json'));
  assert.equal(report.liveRecord(l.dir), null);
  assert.match(report.open(8765), /ssh -L 8765:127\.0\.0\.1:8765 /);
});

test('/crew:visualize: the link for the lead, and nothing for anyone else', () => {
  const l = lead(PLAN);
  const env = { ...l.env, CREW_REPORT: '' };
  report.record(l.dir, 8765, 'c'.repeat(32)); // this test process is the "server"
  const note = office.note(l.id, '', env);
  assert.ok(note.startsWith('CREW OFFICE for task weather.\nOffice page:\noffice http://localhost:8765/office?k=' + 'c'.repeat(32) + '\n'), note);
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
  const fake = (dir) => {
    report.record(dir, 8766, 'd'.repeat(32));
    return 'started';
  };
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
  const id = '0ff1ffff-aaaa-4bbb-8ccc-000000000000';
  handle({ hook_event_name: 'UserPromptSubmit', session_id: id, cwd: repo, prompt: '/crew visualize' }, env);
  assert.equal(readState(id, env), null);
});

const { diff, say, layout, clip, short, window4, whipSay } = require('./office.client.js');
// A scene with nothing in it, and a notice from engineer-alex to the lead s seconds from T0.
const sc = (more) => ({ now: T0, closed: false, paused: '', goal: { items: [] }, cards: [], lead: { pose: 'desk' }, people: [], notices: [], needs: 0, ...more });
const nt = (id, s) => ({ id, from: 'engineer-alex', to: 'lead', text: id, at: T0 + s * 1000 });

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
  // The seen mark never goes back, and a scene without the fields a scene has plays nothing.
  assert.equal(diff(sc(), sc({ notices: [nt('a', -10)] }), T0).seen, T0);
  assert.deepEqual(diff(sc(), { now: T0 }, 7), { events: [], seen: 7 });
});

test('diff: cards, ticks, poses, pause and close; a burst is instant; a new face is no event', () => {
  const card = (id, at) => ({ id, mark: id, label: `Change ${id}`, title: '', at });
  const a = sc({ cards: [card('1', 'stack')], goal: { items: [{ n: 1, done: false, text: 'boots' }] }, people: [{ name: 'engineer-alex', pose: 'desk' }] });
  const b = sc({
    cards: [card('1', 'engineer-alex'), card('2', 'stack')],
    goal: { items: [{ n: 1, done: true, text: 'boots' }] },
    people: [{ name: 'engineer-alex', pose: 'typing' }, { name: 'engineer-3', pose: 'desk' }],
    lead: { pose: 'review' },
    paused: 'now',
  });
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
  assert.equal(diff(many('stack'), many('done'), 0).events.length, 6);
  assert.equal(say({ kind: 'notice', from: 'engineer-alex', to: 'lead', text: 'steps ready' }), 'engineer-alex → lead: steps ready');
  assert.equal(say({ kind: 'card', label: 'Change 12', to: 'done' }), 'Change 12 is done');
  assert.equal(say({ kind: 'card', label: 'Change 12', to: 'qa-quinn' }), 'Change 12 is with qa-quinn');
  assert.equal(say({ kind: 'card', label: 'Change 12', to: 'stack' }), 'Change 12 is back in the stack');
  assert.equal(say({ kind: 'tick', n: 3, text: 'mic is named' }), 'Goal item 3 is done: mic is named');
  assert.deepEqual(['paused', 'resumed', 'closed'].map((kind) => say({ kind })), ['The task is paused', 'The task goes on', 'The task is closed']);
  assert.equal(say({ kind: 'pose', who: 'lead' }), '');
});

test('layout: three desks to a row, and the room grows with the team', () => {
  const team = (n) => Array.from({ length: n }, (_, i) => ({ name: `p${i}`, role: 'engineer' }));
  const two = layout(team(2));
  assert.deepEqual([two.width, two.height], [480, 230]);
  assert.equal(two.desks.p0.y, two.desks.p1.y);
  const seven = layout(team(7)); // the largest team
  assert.equal(seven.height, 230 + 2 * 64);
  assert.equal(seven.you.y, two.you.y + 2 * 64);
  const spots = Object.values(seven.desks);
  assert.equal(new Set(spots.map((d) => `${d.x},${d.y}`)).size, 7, 'no two desks on one spot');
  assert.equal(new Set(spots.map((d) => d.y)).size, 3);
  assert.ok(spots.every((d) => d.x >= 160 && d.x + 92 <= 480), "right of the lead's corner, inside the room");
  assert.equal(new Set(seven.coffee.map((c) => `${c.x},${c.y}`)).size, 7, 'a place at the coffee corner for each');
  assert.ok(seven.coffee.every((c) => c.x + 32 <= seven.you.x && c.y === seven.you.y), 'the coffee corner ends before YOU');
  // Nobody at all, and more than any team has: still a room.
  assert.equal(layout([]).height, 230);
  assert.equal(layout(team(12)).height, 230 + 3 * 64);
});

test('the page\'s small texts: a cut label, a desk\'s name, the four goal items the board shows', () => {
  assert.equal(clip('building 1/2', 12), 'building 1/2');
  assert.equal(clip('building 1/2 · Bash: make', 12), 'building 1/…');
  assert.equal(clip(null, 5), '');
  assert.deepEqual(['engineer-alex', 'qa-quinn', 'engineer-2', 'qa-2', 'lead'].map(short), ['ALEX', 'QUINN', 'ENG 2', 'QA 2', 'LEAD']);
  const items = (done) => done.map((d, i) => ({ n: i + 1, done: d, text: `item ${i + 1}` }));
  const shown = (done) => window4(items(done)).map((i) => i.n);
  assert.deepEqual(shown([true, false]), [1, 2]);
  // More than four: the last one done, then the open ones; a tick just given stays in sight.
  assert.deepEqual(shown([true, true, false, false, false, false]), [2, 3, 4, 5]);
  assert.deepEqual(shown([true, true, true, false, false, false]), [3, 4, 5, 6]);
  assert.deepEqual(shown([false, false, false, false, false, false]), [1, 2, 3, 4]);
  assert.deepEqual(shown([true, true, true, true, true, true]), [3, 4, 5, 6]);
  assert.deepEqual(window4(undefined), []);
});

test('the whip: its line says whom and that it is only for fun, and the page sends nothing', () => {
  assert.equal(whipSay('engineer-alex'), 'You crack the whip at ALEX. Only for fun: nothing is sent to the team.');
  assert.equal(whipSay('lead'), 'You crack the whip at the lead. Only for fun: nothing is sent to the team.');
  const client = fs.readFileSync(path.join(__dirname, 'office.client.js'), 'utf8');
  assert.ok(client.includes("'Crack the whip at '"), 'somebody in the room can be clicked');
  // The page only reads: its one request is the scene.
  assert.deepEqual(client.match(/fetch\([^,)]*/g), ["fetch('/office/data' + location.search"]);
  assert.ok(!/XMLHttpRequest|sendBeacon|WebSocket|method:/.test(client));
});

test('1.8.0: the README has the command and its section', () => {
  const readme = fs.readFileSync(path.join(__dirname, '..', '..', 'README.md'), 'utf8');
  assert.match(readme, /^\| `\/crew:visualize` \| none \| /m);
  assert.match(readme, /^## The office$/m);
  assert.ok(readme.includes('- [The office](#the-office)'));
  assert.match(readme, /\$crew visualize/);
  assert.equal(require('../.claude-plugin/plugin.json').version, '1.8.1');
  assert.equal(require('../.codex-plugin/plugin.json').version, '1.8.1');
});

test('scene: the files\' part is kept while neither the task files nor a wait changes', () => {
  const l = lead(PLAN);
  const rows = [row('engineer-alex', { state: 'working', now: 'Bash: make' }), row('qa-quinn')];
  const first = scene(l.dir, { rows, now: T0 });
  const real = fs.readFileSync;
  let reads = 0;
  fs.readFileSync = function (file, ...rest) {
    if (String(file).startsWith(l.dir)) reads += 1;
    return real.call(fs, file, ...rest);
  };
  try {
    // Only what a teammate does changed: nothing in the folder is read again, and the pose still follows.
    const again = scene(l.dir, { rows: [row('engineer-alex', { state: 'idle' }), row('qa-quinn')], now: T0 + 4000 });
    assert.equal(reads, 0);
    assert.deepEqual(again.cards, first.cards);
    assert.deepEqual([again.people[0].pose, again.now], ['desk', T0 + 4000]);
    // A wait decides where a card lies and what is needed of the user: read again.
    assert.equal(scene(l.dir, { rows: [row('engineer-alex', { waits: 'an answer' }), row('qa-quinn')], now: T0 }).needs, 1);
    assert.ok(reads > 0);
    assert.equal(scene(l.dir, { rows, now: T0 }).needs, 0);
    // A task file changed: read again.
    reads = 0;
    l.put('plan.md', PLAN.replace('- [ ] 2.', '- [x] 2.'));
    assert.deepEqual(scene(l.dir, { rows, now: T0 }).goal.items.map((i) => i.done), [true, true]);
    assert.ok(reads > 0);
  } finally {
    fs.readFileSync = real;
  }
});

// A stand-in for the browser, enough to run office.client.js as the page does: elements that keep their
// attributes, children and listeners, and a clock that the test moves.
class El {
  constructor(tag) {
    Object.assign(this, { tag, children: [], parentNode: null, attrs: {}, style: {}, listeners: {}, hidden: false, text: '' });
    const toggle = (c, on) => {
      const list = (this.attrs.class || '').split(' ').filter((x) => x && x !== c);
      this.attrs.class = (on ? [...list, c] : list).join(' ');
    };
    this.classList = { add: (c) => toggle(c, true), remove: (c) => toggle(c, false), toggle };
  }
  setAttribute(k, v) { this.attrs[k] = String(v); }
  getAttribute(k) { return k in this.attrs ? this.attrs[k] : null; }
  removeAttribute(k) { delete this.attrs[k]; }
  appendChild(c) { if (c.parentNode) c.parentNode.removeChild(c); this.children.push(c); c.parentNode = this; return c; }
  removeChild(c) { this.children.splice(this.children.indexOf(c), 1); c.parentNode = null; return c; }
  get firstChild() { return this.children[0] || null; }
  set textContent(v) { this.children = []; this.text = String(v); }
  get textContent() { return this.text + this.children.filter((c) => c.tag !== 'title').map((c) => c.textContent).join(''); }
  addEventListener(type, fn) { (this.listeners[type] ||= []).push(fn); }
  fire(type, event = {}) { (this.listeners[type] || []).forEach((fn) => fn({ preventDefault() {}, ...event })); }
  getBoundingClientRect() { return {}; }
  getContext() { return { fillRect() {} }; }
  toDataURL() { return 'data:,'; }
  all(out = []) { out.push(this); this.children.forEach((c) => c.all(out)); return out; }
}

// The page's script on a first scene. answers: what the next polls get (a scene, or nothing: no answer).
function browser(first, { still = false } = {}) {
  const ids = Object.fromEntries(['office', 'said', 'lost', 'task', 'stage'].map((id) => [id, new El(id)]));
  ids.lost.hidden = true;
  let now = T0;
  const timers = [];
  const answers = [];
  const errors = [];
  const box = {
    document: { getElementById: (id) => ids[id], createElementNS: (ns, tag) => new El(tag), createElement: (tag) => new El(tag), title: '' },
    location: { search: '?k=x' },
    matchMedia: () => ({ matches: still }),
    setTimeout: (fn, ms = 0) => timers.push({ at: now + ms, fn }),
    setInterval: (fn, ms) => timers.push({ at: now + ms, fn, every: ms }),
    Date: { now: () => now },
    fetch: () => (answers.length ? Promise.resolve({ ok: true, json: () => Promise.resolve(answers.shift()) }) : Promise.reject(new Error('no answer'))),
    CREW_OFFICE: first,
  };
  box.window = box;
  require('node:vm').runInNewContext(fs.readFileSync(path.join(__dirname, 'office.client.js'), 'utf8'), box);
  // Moves the clock: every timer that is due runs in its order, and what it awaited settles.
  const pass = async (ms) => {
    for (const until = now + ms; ; ) {
      const next = timers.filter((t) => t.at <= until).sort((a, b) => a.at - b.at)[0];
      if (!next) { now = until; break; }
      now = next.at;
      if (next.every) next.at += next.every;
      else timers.splice(timers.indexOf(next), 1);
      try { next.fn(); } catch (e) { errors.push(e); }
      await new Promise((r) => setImmediate(r));
    }
  };
  const buttons = () => Object.fromEntries(ids.office.all().filter((n) => n.attrs.role === 'button').map((n) => [n.attrs['aria-label'], n]));
  return { ...ids, answers, errors, pass, buttons, title: () => box.document.title };
}

const ROOM = (people, more = {}) => ({
  task: 'weather', stage: 'building', closed: false, paused: '', now: T0, needs: 0, goal: { text: 'It rains.', items: [{ n: 1, done: false, text: 'It builds' }] },
  cards: [{ id: 'change-1', mark: '1', label: 'Change 1', title: 'Rain', at: 'engineer-alex' }], lead: { pose: 'desk', label: '' }, notices: [],
  people: people.map(([name, pose, label = '']) => ({ name, role: name.split('-')[0], pose, label })), ...more,
});

test('the page in a browser: somebody at an empty desk is no button, and the whip reaches the others', async () => {
  // The picture holds buttons: an image's children would be hidden from a screen reader.
  assert.match(office.page(office.scene(lead(PLAN).dir)), /<svg id="office" role="group" aria-label="The crew's office"><\/svg>/);
  const hintLine = 'Click somebody to walk over and crack the whip.';
  const b = browser(ROOM([['engineer-alex', 'typing', 'building 1/2'], ['engineer-cara', 'away', 'laid off'], ['qa-quinn', 'coffee', 'waits for engineer-alex']]));
  assert.deepEqual(Object.keys(b.buttons()).sort(), ['Crack the whip at ALEX', 'Crack the whip at CARA', 'Crack the whip at QUINN', 'Crack the whip at the lead']);
  const { 'Crack the whip at ALEX': alex, 'Crack the whip at CARA': cara } = b.buttons();
  assert.deepEqual([alex.attrs.tabindex, alex.attrs['aria-hidden']], ['0', undefined]);
  // Nobody is at CARA's desk: no stop for the Tab key, nothing for a screen reader, and Enter does nothing.
  assert.deepEqual([cara.attrs.tabindex, cara.attrs['aria-hidden']], ['-1', 'true']);
  cara.fire('keydown', { key: 'Enter' });
  await b.pass(3000);
  assert.equal(b.said.textContent, hintLine);
  // ALEX: YOU walks over, the whip cracks, the line says it is for fun, and the lash is gone again.
  alex.fire('click');
  await b.pass(1000);
  assert.equal(b.said.textContent, hintLine, 'YOU is still on the way');
  await b.pass(500);
  assert.equal(b.said.textContent, whipSay('engineer-alex'));
  assert.ok(b.office.all().some((n) => n.text === 'CRACK!'));
  await b.pass(2200);
  assert.ok(!b.office.all().some((n) => n.text === 'CRACK!'));
  // CARA is back at the desk: a button again. BEN joins: the room is built anew, with a button more.
  b.answers.push(ROOM([['engineer-alex', 'typing'], ['engineer-cara', 'desk'], ['qa-quinn', 'coffee']], { now: T0 + 8000 }));
  await b.pass(4000);
  const back = b.buttons()['Crack the whip at CARA'];
  assert.deepEqual([back.attrs.tabindex, back.attrs['aria-hidden']], ['0', undefined]);
  b.answers.push(ROOM([['engineer-alex', 'typing'], ['engineer-ben', 'typing'], ['engineer-cara', 'desk'], ['qa-quinn', 'coffee']], { now: T0 + 12000 }));
  await b.pass(4000);
  assert.equal(Object.keys(b.buttons()).length, 5);
  assert.deepEqual(b.errors, []);
});
