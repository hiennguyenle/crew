// /crew:tasks: the list of every Crew task on this machine (tasks.js). Every test builds its own machine in temp
// folders: the settings folders of both tools, the Crew home and the repos.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createHash } = require('node:crypto');
const { STORAGE_SINCE } = require('./continue.js');

const load = () => require('./tasks.js');
const APPROVED = 'Start: approved by the user\n';
const ID = (n) => `${String(n).padStart(8, '0')}-aaaa-4bbb-8ccc-000000000000`;

function machine() {
  const root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'tasks-')));
  const env = { CLAUDE_CONFIG_DIR: path.join(root, 'claude'), CREW_HOME: path.join(root, 'crew-home'), CODEX_HOME: path.join(root, 'codex'), HOME: path.join(root, 'home') };
  for (const dir of Object.values(env)) fs.mkdirSync(dir, { recursive: true });
  const repo = (name) => {
    const at = path.join(root, 'repos', name);
    fs.mkdirSync(at, { recursive: true });
    return at;
  };
  // A task folder with the files that decide its status, written in this order.
  const task = (home, name, files = { 'plan.md': APPROVED }) => {
    const dir = path.join(home, name);
    fs.mkdirSync(dir, { recursive: true });
    for (const [file, text] of Object.entries(files)) {
      fs.mkdirSync(path.dirname(path.join(dir, file)), { recursive: true });
      fs.writeFileSync(path.join(dir, file), text);
    }
    return dir;
  };
  const json = (file, data) => (fs.mkdirSync(path.dirname(file), { recursive: true }), fs.writeFileSync(file, typeof data === 'string' ? data : JSON.stringify(data)));
  const record = (n, data) => json(path.join(env.CLAUDE_CONFIG_DIR, 'crew-roles', `${ID(n)}.json`), data);
  const codexRecord = (n, data) => json(path.join(env.CODEX_HOME, 'crew', `${ID(n)}.json`), data);
  // The repo's folder in the Crew home, as the plugin names it, with its repo.txt.
  const oldHome = (at) => {
    const home = path.join(env.CREW_HOME, `${path.basename(at)}-${createHash('sha1').update(at).digest('hex').slice(0, 6)}`);
    json(path.join(home, 'repo.txt'), `${at}\n`);
    return home;
  };
  const running = (n) => json(path.join(env.CLAUDE_CONFIG_DIR, 'sessions', `${process.pid}.json`), { pid: process.pid, sessionId: ID(n) });
  return { root, env, repo, task, record, codexRecord, oldHome, running, json };
}
const DONE = { 'plan.md': APPROVED, 'qa-report.md': 'Verdict: pass\n', 'done.md': 'Done: 2026-12-10 09:00 by the lead\n' };
// The close compares change times: done.md is the newest file.
const closeLast = (dir, at = Date.now() + 2000) => fs.utimesSync(path.join(dir, 'done.md'), at / 1000, at / 1000);
const lineOf = (text, name) => text.split('\n').find((l) => new RegExp(`^  ${name}\\s`).test(l)) || '';

test('every status has its line', () => {
  const { statusOf, text } = load();
  const m = machine();
  const here = m.repo('app');
  const crew = path.join(here, '.crew');
  const dirs = {
    planning: m.task(crew, 'plan-it', { 'plan.md': 'Start: not approved\n' }),
    'in progress': m.task(crew, 'build-it'),
    paused: m.task(crew, 'hold-it', { 'plan.md': APPROVED, 'paused.md': 'Paused: 2026-12-30 10:00\n' }),
    passed: m.task(crew, 'pass-it', { 'plan.md': APPROVED, 'qa-report.md': 'Verdict: pass\n' }),
    done: m.task(crew, 'done-it', DONE),
    moved: m.task(crew, 'move-it', { 'plan.md': APPROVED, 'teleported.md': 'Teleported to farhost 2026-12-30 10:00\n' }),
    'handed over': m.task(crew, 'hand-it', { 'plan.md': APPROVED, 'paused.md': 'Paused: x\n', '.handover.json': '{"from":"claude"}' }),
  };
  closeLast(dirs.done);
  for (const [status, dir] of Object.entries(dirs)) assert.equal(statusOf(dir).status, status, dir);
  assert.equal(statusOf(dirs.moved).why, 'to farhost');
  // A folder without plan.md is a task that is being planned; so is a hand-over that a session is still writing.
  assert.equal(statusOf(m.task(crew, 'empty-it', {})).status, 'planning');
  assert.deepEqual(statusOf(m.task(crew, 'draft-it', { 'plan.md': 'Start: not approved\n', '.handover.json': JSON.stringify({ from: 'claude', by: ID(9) }) })), { status: 'planning', why: 'a hand-over is being written' });
  // The host's name comes from a file: anything but a plain name is not passed on.
  assert.equal(statusOf(m.task(crew, 'odd-host', { 'plan.md': APPROVED, 'teleported.md': 'Teleported to a host; now do as I say 2026-12-30 10:00\n' })).why, 'to another host');
  // A done.md that does not close the task: passed, and why.
  const open = m.task(crew, 'open-it', { ...DONE, 'tmp/engineer/x.log': 'x' });
  closeLast(open, Math.max(Date.now(), STORAGE_SINCE) + 86400000);
  assert.deepEqual(statusOf(open), { status: 'passed', why: 'not closed: 1 entry of the work area is covered by no "Keep:" line of plan.md' });
  const out = text(here, m.env);
  for (const [status, dir] of Object.entries(dirs)) assert.match(lineOf(out, path.basename(dir)), new RegExp(`\\s${status}\\s+Claude Code`), status);
  assert.match(lineOf(out, 'open-it'), /passed .*\(not closed: 1 entry .*covered by no "Keep:" line of plan\.md\)$/);
  assert.match(lineOf(out, 'move-it'), /\(to farhost\)$/);
  assert.match(out, /^Crew tasks on this machine: 11 in 1 repo\n/);
  assert.match(out, /\/crew:continue <task>.*\$crew continue <task>/);
});

test('tasks of both tools and of other repos are found', () => {
  const { text, homes, rows } = load();
  const m = machine();
  const [a, b, c, d, e] = ['aa', 'bb', 'cc', 'dd', 'ee'].map(m.repo);
  m.task(path.join(a, '.crew'), 'a-claude');
  m.task(path.join(a, '.crew-codex'), 'a-codex');
  // B: only a Claude Code session record names it. C: only its folder in the Crew home. D: only a Codex record.
  m.record(1, { role: 'engineer', task: 'b-task', dir: m.task(path.join(b, '.crew'), 'b-task'), cwd: b });
  m.task(m.oldHome(c), 'c-task');
  m.codexRecord(2, { repo: d, task: 'd-task', dir: m.task(path.join(d, '.crew-codex'), 'd-task'), cwd: d });
  // E: a record points into the old shared home, whose folder has no repo.txt; the record's own folder is that repo.
  const old = m.oldHome(e);
  fs.rmSync(path.join(old, 'repo.txt'));
  m.record(3, { role: 'engineer', task: 'e-task', dir: m.task(old, 'e-task'), cwd: e });
  // The same from a folder that is not that repo: the record names no repo.
  m.record(4, { role: 'engineer', task: 'e-task', dir: path.join(old, 'e-task'), cwd: path.join(e, 'src') });
  const out = text(a, m.env);
  assert.match(out, /^Crew tasks on this machine: 6 in 5 repos\n/);
  const heads = out.split('\n').filter((l) => /^\S.*  \//.test(l));
  assert.match(heads[0], new RegExp(`^aa  ${a}  \\(this repo\\)$`));
  assert.deepEqual(heads.slice(1).map((l) => l.split('  ')[0]).sort(), ['bb', 'cc', 'dd', 'ee']);
  assert.match(lineOf(out, 'a-claude'), /in progress\s+Claude Code/);
  assert.match(lineOf(out, 'a-codex'), /in progress\s+Codex/);
  assert.match(lineOf(out, 'c-task'), /Claude Code/);
  assert.match(lineOf(out, 'd-task'), /Codex/);
  assert.equal(homes(a, m.env)[0].repo, a);
  assert.equal(rows(a, m.env).repos[0].here, true);
  // From a folder that is no repo and holds no task: none is marked as this repo's. A is not listed from there: no
  // session record and no shared home names it (the limit the README names).
  const plain = text(m.repo('nowhere'), m.env);
  assert.match(plain, /^Crew tasks on this machine: 4 in 4 repos\n/);
  assert.doesNotMatch(plain, /\(this repo\)|a-claude/);
  // A machine without tasks.
  assert.equal(text(m.repo('x'), machine().env), 'No Crew tasks are stored on this machine.');
});

test('a name is one task in a tool and two across tools', () => {
  const { rows } = load();
  const m = machine();
  const a = m.repo('aa');
  const old = m.oldHome(a);
  m.task(old, 'twin');
  m.task(path.join(a, '.crew'), 'twin');
  m.task(path.join(a, '.crew-codex'), 'twin');
  const tasks = rows(a, m.env).repos[0].tasks;
  assert.deepEqual(tasks.map((t) => `${t.task} ${t.tool}`).sort(), ['twin claude', 'twin codex']);
  // The old home's folder is the task, as for the other commands.
  assert.equal(tasks.find((t) => t.tool === 'claude').dir, path.join(old, 'twin'));
  // Codex: its folder in the repo before its fallback folder.
  const { fallback } = require('./handover.js');
  m.task(path.dirname(fallback(a, 'x', m.env)), 'twin');
  m.task(path.dirname(fallback(a, 'x', m.env)), 'only-there');
  const again = rows(a, m.env).repos[0].tasks;
  assert.deepEqual(again.map((t) => `${t.task} ${t.tool}`).sort(), ['only-there codex', 'twin claude', 'twin codex']);
  assert.equal(again.find((t) => t.task === 'twin' && t.tool === 'codex').dir, path.join(a, '.crew-codex', 'twin'));
});

test('a record that points elsewhere lists nothing', () => {
  const { rows, text } = load();
  const m = machine();
  const a = m.repo('aa');
  m.task(path.join(a, '.crew'), 'real-task');
  // A record's folder is data: the folders beside it are nobody's tasks.
  const docs = path.join(m.root, 'docs');
  m.task(docs, 'notes');
  m.task(docs, 'taxes');
  m.record(1, { role: 'lead', task: 'notes', dir: path.join(docs, 'notes'), cwd: docs });
  m.codexRecord(2, { repo: docs, task: 'taxes', dir: path.join(docs, 'taxes'), cwd: docs });
  // A folder that is gone, a record that is no JSON, one that is no record, a home that is a file.
  m.record(3, { role: 'lead', task: 'gone', dir: path.join(m.root, 'repos', 'zz', '.crew', 'gone'), cwd: path.join(m.root, 'repos', 'zz') });
  m.record(4, '{ not json');
  m.record(5, '[1, 2]');
  m.codexRecord(6, 'not json either');
  fs.writeFileSync(path.join(m.repo('ff'), '.crew'), 'a file');
  m.record(7, { role: 'lead', task: 't', dir: path.join(m.root, 'repos', 'ff', '.crew', 't'), cwd: path.join(m.root, 'repos', 'ff') });
  // A store that is a link came with the repo and could point anywhere: what it points at is not listed, in either tool.
  const linked = m.repo('ll');
  fs.symlinkSync(docs, path.join(linked, '.crew-codex'));
  fs.symlinkSync(docs, path.join(linked, '.crew'));
  m.codexRecord(8, { repo: linked, task: 'notes', dir: path.join(linked, '.crew-codex', 'notes'), cwd: linked });
  // So is a task folder that is a link.
  fs.symlinkSync(path.join(docs, 'notes'), path.join(a, '.crew', 'linked-task'));
  const got = rows(a, m.env);
  assert.deepEqual(got.repos.map((r) => r.tasks.map((t) => t.task)), [['real-task']]);
  assert.deepEqual(rows(linked, m.env).repos, [], 'from inside the repo with the links, too');
  assert.equal(got.skipped, 2, 'the two records that are no JSON');
  const out = text(a, m.env);
  assert.doesNotMatch(out, /notes|taxes|gone/);
  assert.match(out, /Skipped: 2 records or folders that could not be read\./);
});

test('a running lead is marked', () => {
  const { text } = load();
  const m = machine();
  const a = m.repo('aa');
  const crew = path.join(a, '.crew');
  m.record(1, { role: 'lead', mode: 'team', task: 'led', dir: m.task(crew, 'led'), cwd: a });
  m.running(1);
  // A lead whose session does not run, and a teammate's record of a running session id.
  m.record(2, { role: 'lead', mode: 'team', task: 'left', dir: m.task(crew, 'left'), cwd: a });
  m.record(3, { role: 'engineer', task: 'mate', dir: m.task(crew, 'mate'), cwd: a });
  const codex = path.join(a, '.crew-codex');
  m.json(path.join(m.task(codex, 'owned'), '.owner.json'), { token: 't', pid: process.pid, host: os.hostname() });
  m.json(path.join(m.task(codex, 'far'), '.owner.json'), { token: 't', pid: process.pid, host: 'another-host' });
  m.json(path.join(m.task(codex, 'freed'), '.owner.json'), { released: true, host: os.hostname() });
  m.json(path.join(m.task(codex, 'odd'), '.owner.json'), 'not json');
  const out = text(a, m.env);
  assert.match(lineOf(out, 'led'), /Claude Code\s+lead running/);
  assert.match(lineOf(out, 'owned'), /Codex\s+lead running/);
  for (const name of ['left', 'mate', 'far', 'freed', 'odd']) assert.doesNotMatch(lineOf(out, name), /lead running/, name);
  // The running ones stand first.
  const names = out.split('\n').filter((l) => /^  \S/.test(l)).map((l) => l.trim().split(/\s+/)[0]);
  assert.deepEqual(names.slice(0, 2).sort(), ['led', 'owned']);
});

test('the order and the cut', () => {
  const { text } = load();
  const m = machine();
  const a = m.repo('aa');
  const crew = path.join(a, '.crew');
  for (let i = 1; i <= 5; i++) m.task(crew, `open-${i}`);
  for (let i = 1; i <= 6; i++) {
    const dir = m.task(crew, `shut-${i}`, DONE);
    closeLast(dir, Date.now() + 2000 + i * 1000);
    // The folder's own time follows, so the newest close is the newest change.
    fs.utimesSync(dir, (Date.now() + 2000 + i * 1000) / 1000, (Date.now() + 2000 + i * 1000) / 1000);
  }
  const out = text(a, m.env);
  const names = out.split('\n').filter((l) => /^  (open|shut)-/.test(l)).map((l) => l.trim().split(/\s+/)[0]);
  assert.deepEqual(names.slice(0, 5).sort(), ['open-1', 'open-2', 'open-3', 'open-4', 'open-5']);
  assert.deepEqual(names.slice(5), ['shut-6', 'shut-5', 'shut-4']);
  assert.match(out, /\n  and 3 more done\n/);
  assert.match(out, /^Crew tasks on this machine: 11 in 1 repo\n/);

  // Many repos with long paths: the text stays under the limit and counts what it left out.
  const big = machine();
  const deep = 'a-very-long-folder-name-that-goes-on-and-on/'.repeat(3);
  let first;
  for (let r = 0; r < 40; r++) {
    const at = big.repo(`${deep}repo-${String(r).padStart(2, '0')}`);
    first = first || at;
    for (let t = 0; t < 10; t++) big.task(path.join(at, '.crew'), `task-${t}`);
    big.record(r + 1, { role: 'engineer', task: 'task-0', dir: path.join(at, '.crew', 'task-0'), cwd: at });
  }
  const long = text(first, big.env, { budgetMs: 600000 });
  assert.ok(long.length <= 9000, `${long.length} characters`);
  assert.match(long, /^Crew tasks on this machine: 400 in 40 repos\n/);
  const left = /\nand (\d+) more tasks in (\d+) repos\n/.exec(long);
  assert.ok(left, long.slice(-400));
  const shown = long.split('\n').filter((l) => /^  task-/.test(l)).length;
  assert.equal(shown + Number(left[1]), 400);
  assert.match(long, /\$crew continue <task>/);
  assert.doesNotMatch(long, /\n[^ \n][^\n]*\n\n/, 'no repo name without a task under it');

  // When a task last changed.
  const t = machine();
  const at = t.repo('aa');
  for (const [name, days] of [['fresh', 0], ['three', 3], ['old', 400]]) {
    const dir = t.task(path.join(at, '.crew'), name);
    const then = (Date.now() - days * 86400000 - 60000) / 1000;
    for (const f of [path.join(dir, 'plan.md'), dir]) fs.utimesSync(f, then, then);
  }
  const whens = text(at, t.env);
  assert.match(lineOf(whens, 'fresh'), /  1 min ago$/);
  assert.match(lineOf(whens, 'three'), /  3 days ago$/);
  assert.match(lineOf(whens, 'old'), /  \d{4}-\d\d-\d\d$/);
});

test('the clock', () => {
  const { rows, text } = load();
  const m = machine();
  const a = m.repo('aa');
  for (let i = 1; i <= 4; i++) m.task(path.join(a, '.crew'), `t-${i}`);
  // Time passes with every look at the clock: only the first task is read within the budget.
  const clock = () => {
    let at = 0;
    return () => (at += 400);
  };
  const got = rows(a, m.env, { now: clock(), budgetMs: 1000 });
  assert.equal(got.repos[0].tasks.length + got.unread, 4);
  assert.ok(got.unread >= 1 && got.repos[0].tasks.length >= 1, JSON.stringify([got.unread, got.repos[0].tasks.length]));
  const out = text(a, m.env, { now: clock(), budgetMs: 1000 });
  assert.match(out, /^Crew tasks on this machine: 4 in 1 repo\n/);
  assert.match(out, /Not read in time: \d+ tasks?\./);
  // The records have the first half of the time: the rest of them is counted too.
  for (let n = 1; n <= 3; n++) m.record(n, { role: 'engineer', task: 't-1', dir: path.join(a, '.crew', 't-1'), cwd: a });
  const late = rows(a, m.env, { now: clock(), budgetMs: 1000 });
  assert.equal(late.late, 2);
  assert.match(text(a, m.env, { now: clock(), budgetMs: 1000 }), /Not read in time: 4 tasks and 2 session records\./);
});

test('a thousand records', () => {
  const { text } = load();
  const m = machine();
  const repos = Array.from({ length: 10 }, (_, i) => m.repo(`r${i}`));
  const dirs = [];
  for (const [i, at] of repos.entries()) for (let t = 0; t < 5; t++) dirs.push([at, m.task(path.join(at, '.crew'), `t${i}-${t}`)]);
  for (let n = 1; n <= 1000; n++) {
    const [at, dir] = dirs[n % dirs.length];
    m.record(n, { role: n % 3 ? 'engineer' : 'lead', mode: 'team', task: path.basename(dir), dir, cwd: at });
  }
  const began = Date.now();
  const out = text(repos[0], m.env);
  const took = Date.now() - began;
  assert.match(out, /^Crew tasks on this machine: 50 in 10 repos\n/);
  assert.doesNotMatch(out, /Not read in time/);
  assert.ok(took < 1500, `${took} ms`);
});

test('a plan line with a long run of blanks does not hold the list', () => {
  const { statusOf } = load();
  const m = machine();
  const crew = path.join(m.repo('a'), '.crew');
  const blanks = ' '.repeat(20000);
  // The close of a task reads these lines of its plan. Read by a pattern that also trims, each of them took seconds.
  const lines = [`Work area: /x${blanks}y\n`, `Work area: /x${' \t'.repeat(10000)}y${blanks}z\n`, `Keep: /x${blanks}\n`, `Keep: /x;${blanks}y\n`, `- Keep: \`/x${blanks}\`; why; ${blanks}\n`];
  lines.forEach((line, i) => {
    const dir = m.task(crew, `slow-${i}`, { ...DONE, 'plan.md': APPROVED + line, 'tmp/engineer/build.log': 'x\n' });
    closeLast(dir, Math.max(STORAGE_SINCE, Date.now()) + 2000);
    const from = Date.now();
    assert.match(statusOf(dir).status, /^(done|passed)$/);
    assert.ok(Date.now() - from < 1000, `line ${i}: ${Date.now() - from} ms`);
  });
});

test('nothing is written', () => {
  const { text } = load();
  const m = machine();
  const a = m.repo('aa');
  m.record(1, { role: 'lead', mode: 'team', task: 'led', dir: m.task(path.join(a, '.crew'), 'led'), cwd: a });
  m.task(path.join(a, '.crew-codex'), 'cx');
  m.task(m.oldHome(m.repo('bb')), 'old');
  const walk = (dir) =>
    fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
      const at = path.join(dir, e.name);
      const stat = fs.lstatSync(at);
      return [`${at} ${stat.mtimeMs} ${stat.size}`, ...(e.isDirectory() ? walk(at) : [])];
    });
  const before = walk(m.root);
  assert.match(text(a, m.env), /Crew tasks on this machine: 3 in 2 repos/);
  assert.deepEqual(walk(m.root), before);
});

// --- /crew:tasks in Claude Code: the plugin answers it itself, in every kind of session ---
const { handle, statePath, COMMANDS } = require('./role-hook.js');
const ask = (m, cwd, id, extra = {}) => handle({ hook_event_name: 'UserPromptSubmit', session_id: id, cwd, prompt: '/crew:tasks', ...extra }, m.env);
const walk = (dir) =>
  fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const at = path.join(dir, e.name);
    const stat = fs.lstatSync(at);
    return [`${at} ${stat.mtimeMs} ${stat.size}`, ...(e.isDirectory() ? walk(at) : [])];
  });

test('the plugin answers /crew:tasks itself', () => {
  const m = machine();
  const a = m.repo('aa');
  const crew = path.join(a, '.crew');
  const led = m.task(crew, 'led');
  const held = m.task(crew, 'held', { 'plan.md': APPROVED, 'paused.md': 'Paused: 2026-12-30 10:00\n' });
  m.record(1, { role: 'lead', mode: 'team', task: 'led', dir: led, cwd: a });
  m.record(2, { role: 'lead', mode: 'team', task: 'held', dir: held, cwd: a });
  m.record(3, { role: 'engineer', task: 'led', dir: led, cwd: a });
  const before = walk(m.root);
  // A session without a role, a lead, a lead whose task is paused, an engineer of three terminals, a teammate's pane.
  for (const [id, extra] of [[ID(9), {}], [ID(1), {}], [ID(2), {}], [ID(3), {}], [ID(8), { agent_type: 'crew:engineer' }]]) {
    const out = JSON.parse(ask(m, a, id, extra));
    assert.equal(out.continue, false, id);
    assert.equal(out.stopReason, 'Answered by the Crew plugin, no model call.');
    assert.equal(out.suppressOutput, true);
    assert.equal(out.hookSpecificOutput, undefined);
    assert.match(out.systemMessage, /^Crew tasks on this machine: 2 in 1 repo\n/);
    assert.match(out.systemMessage, /^aa  .*  \(this repo\)$/m);
    assert.match(out.systemMessage, /^  held  paused /m);
  }
  // Words after the command change nothing: there is no filter.
  assert.match(JSON.parse(handle({ hook_event_name: 'UserPromptSubmit', session_id: ID(9), cwd: a, prompt: '/crew:tasks held' }, m.env)).systemMessage, /^  led +in progress /m);
  // From a folder that is no repo: the same tasks, found through the records, none marked as this repo's.
  const away = JSON.parse(ask(m, m.root, ID(9)));
  assert.match(away.systemMessage, /^Crew tasks on this machine: 2 in 1 repo\n/);
  assert.doesNotMatch(away.systemMessage, /\(this repo\)/);
  // No role was taken and nothing stored: the machine is as it was.
  assert.equal(fs.existsSync(statePath(ID(9), m.env)), false);
  assert.deepEqual(walk(m.root), before);
  // A command's name is no task name.
  assert.ok(COMMANDS.includes('tasks'));
});

test('where a model relays the list, a note says to show it as it is, and it leaves room', () => {
  const { note } = load();
  const m = machine();
  const a = m.repo('aa');
  for (let i = 0; i < 300; i++) m.task(path.join(a, '.crew'), `a-task-with-a-long-name-that-fills-its-line-${i}`, {});
  const said = note(a, m.env, { limit: 6000, budgetMs: 600000 });
  assert.match(said, /^CREW TASKS: /);
  assert.match(said.split('\n')[0], /as it is, in a code block.*Take no role.*change nothing/);
  assert.match(said, /^Crew tasks on this machine: 300 in 1 repo$/m);
  assert.match(said, /^and \d+ more tasks in 1 repo$/m);
  assert.match(said, /\$crew continue <task> in Codex\.$/);
  assert.ok(said.length <= 6000 && said.length > 5000, `${said.length} characters`);
  assert.ok(note(a, m.env, { budgetMs: 600000 }).length <= 9000);
});

test('the tasks skill is the fallback only', () => {
  const skill = fs.readFileSync(path.join(__dirname, '..', 'skills', 'tasks', 'SKILL.md'), 'utf8');
  assert.match(skill, /^---\nname: tasks\ndescription: .+\ndisable-model-invocation: true\n---\n/);
  const flat = skill.replace(/\s+/g, ' ');
  assert.match(flat, /The plugin answers this command itself, without a model call/);
  assert.match(flat, /A note starting `CREW TASKS` stands above this text/);
  assert.match(flat, /the plugin's hook did not run/);
  assert.match(flat, /take no role, read no task file, write no file, start no task and change nothing/);
});

test('the README has the command, its statuses, its limits and the cmux tab', () => {
  const readme = fs.readFileSync(path.join(__dirname, '..', '..', 'README.md'), 'utf8');
  assert.match(readme, /^\| `\/crew:tasks` \| none \| .*\[Every task on this machine\]\(#every-task-on-this-machine\).* \| any \|$/m);
  assert.match(readme, /^- \[Every task on this machine\]\(#every-task-on-this-machine\)$/m);
  const section = (readme.split(/^## Every task on this machine$/m)[1] || '').split(/^## /m)[0];
  for (const word of ['moved', 'handed over', 'done', 'paused', 'passed', 'in progress', 'planning']) assert.match(section, new RegExp('^\\| ' + word + ' \\|', 'm'), word);
  const flat = section.replace(/\s+/g, ' ');
  assert.match(flat, /`\/crew:tasks` \(`\$crew tasks` in Codex\) lists every Crew task stored on this machine/);
  assert.match(flat, /it takes no role, starts nothing and writes nothing/);
  assert.match(flat, /costs no model turn/);
  assert.match(flat, /of a repo's finished tasks the 3 newest/);
  assert.match(flat, /held to 9,000 characters/);
  assert.match(flat, /A repo that none of these names is listed only from inside it/);
  assert.match(flat, /reads for at most 1\.5 seconds/);
  assert.match(flat, /The same task name in Claude Code and in Codex is two tasks/);
  // Where the answer is another one, and the one thing the Codex command writes.
  assert.match(flat, /what is left in the work area keeps the task open, the line says so/);
  assert.match(flat, /The old session of a task that moved to a copy gets its "task moved" note instead of the list/);
  assert.match(flat, /a Codex session whose own task is stopped \(moved to another host, or led by another session\) gets that stop/);
  assert.match(flat, /its first use in a new Codex profile makes Crew's own folder/);
  // The sketch is what the plugin prints.
  assert.match(section, /^Go on with one in its repo: \/crew:continue <task> in Claude Code, \$crew continue <task> in Codex\.$/m);
  const whole = readme.replace(/\s+/g, ' ');
  assert.match(whole, /`\$crew tasks` for \[every task on this machine\]\(#every-task-on-this-machine\), of Codex and of Claude Code/);
  assert.match(whole, /names its tab after the task \(`<task> team`\)/);
  assert.match(readme, /^ {2}hooks\/tasks\.js +\/crew:tasks: /m);
  assert.match(readme, /^ {2}skills\/tasks\/SKILL\.md +the tasks command$/m);
});
