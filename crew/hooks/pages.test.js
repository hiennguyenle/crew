// The lead's alignment pages (pages.js): what counts as a page shown, and the page server of a task.
require('./test-tmp.js');
const { test, after } = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawn, execFileSync } = require('node:child_process');
const { once } = require('node:events');
const crypto = require('node:crypto');
const { pagesIn, noPageFile, shown, markPlanMode, stopServers } = require('./pages.js');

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

// A stand-in for the skill's page server: a process whose command line carries the instance id, and its two state files.
const started = [];
// When the last test is over, not when the process ends: the file would wait out every stand-in's minute.
after(() => started.forEach((child) => child.kill('SIGKILL')));
const server = (dir, { withId = true } = {}) => {
  const id = crypto.randomBytes(16).toString('hex');
  const state = path.join(dir, '.superpowers', 'brainstorm', `1-${id.slice(0, 6)}`, 'state');
  fs.mkdirSync(state, { recursive: true });
  const child = spawn(process.execPath, ['-e', 'setTimeout(() => {}, 60000)', '--', ...(withId ? [`--brainstorm-server-id=${id}`] : [])], { stdio: 'ignore' });
  started.push(child);
  fs.writeFileSync(path.join(state, 'server.pid'), String(child.pid));
  fs.writeFileSync(path.join(state, 'server-instance-id'), `${id}\n`);
  fs.writeFileSync(path.join(state, 'server-info'), '{}');
  return { child, state };
};
const alive = (pid) => {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
};
// Nothing was sent to the process. Asked of the child itself after a moment: a signalled process still answers
// kill(pid, 0) until its parent has taken note of its end, so "alive" right after the call proves nothing.
const untouched = async (child) => {
  await new Promise((done) => setTimeout(done, 300));
  return child.exitCode === null && child.signalCode === null;
};
// The process ended; a test that waits for one that was never stopped fails after three seconds instead of hanging.
const ended = (child) => {
  let timer;
  const late = new Promise((_, no) => (timer = setTimeout(() => no(new Error('the page server still runs')), 3000)));
  return Promise.race([child.exitCode !== null || child.signalCode ? Promise.resolve() : once(child, 'exit'), late]).finally(() => clearTimeout(timer));
};

test('the page server of a task is stopped, and its state says so', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'crew-pages-'));
  const { child, state } = server(dir);
  assert.equal(stopServers(dir), 1);
  await ended(child);
  for (const gone of ['server.pid', 'server-instance-id', 'server-info']) assert.ok(!fs.existsSync(path.join(state, gone)), gone);
  assert.match(fs.readFileSync(path.join(state, 'server-stopped'), 'utf8'), /^\{"reason":"crew","timestamp":\d+\}\n$/);
  assert.equal(stopServers(dir), 0);
  // A task folder with no page server, and none at all.
  assert.equal(stopServers(fs.mkdtempSync(path.join(os.tmpdir(), 'crew-pages-'))), 0);
  assert.equal(stopServers(path.join(dir, 'nowhere')), 0);
});

test("a pid that is not this task's page server is never signalled", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'crew-pages-'));
  // The pid file went stale: the number now belongs to a program without this session's id.
  const { child, state } = server(dir, { withId: false });
  assert.equal(stopServers(dir), 0);
  assert.ok(await untouched(child));
  assert.ok(!fs.existsSync(path.join(state, 'server.pid')), 'the stale pid file is taken away');
  assert.match(fs.readFileSync(path.join(state, 'server-stopped'), 'utf8'), /"reason":"stale_pid"/);
  // The id of another server: a prefix of this one's is no match.
  const other = server(dir);
  const id = fs.readFileSync(path.join(other.state, 'server-instance-id'), 'utf8').trim();
  fs.writeFileSync(path.join(other.state, 'server-instance-id'), id.slice(0, 31) + (id[31] === 'a' ? 'b' : 'a'));
  assert.equal(stopServers(dir), 0);
  assert.ok(await untouched(other.child));
  // What a pid file must never be: no number, this process, the first process, a group.
  for (const pid of ['1; rm -rf /', String(process.pid), '1', '0', '-1', `-${child.pid}`, '']) {
    fs.writeFileSync(path.join(state, 'server.pid'), pid);
    fs.writeFileSync(path.join(state, 'server-instance-id'), id);
    assert.equal(stopServers(dir), 0, pid);
  }
  assert.ok((await untouched(child)) && (await untouched(other.child)) && alive(process.pid));
  // The command line could not be read (no ps on this machine): nothing is stopped.
  const third = server(dir);
  assert.equal(stopServers(dir, { commandOf: () => '' }), 0);
  assert.ok(await untouched(third.child));
  assert.ok(fs.existsSync(path.join(third.state, 'server.pid')), "its files stay for the skill's own stop script");
});

test('the server is stopped when the task is named, started, closed and cleaned up', async () => {
  const { statePath, taskDir, handle } = require('./role-hook.js');
  const root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'crew-pages-')));
  const env = { CLAUDE_CONFIG_DIR: path.join(root, 'cfg'), CREW_HOME: path.join(root, 'home'), CLAUDE_CODE_EXPERIMENTAL_AGENT_TEAMS: '1' };
  const repo = path.join(root, 'repo');
  fs.mkdirSync(repo);
  execFileSync('git', ['init', '-q', repo]);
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
  // Before the folder moves, not after: by then the plugin has taken the server's pid file away.
  const move = fs.renameSync;
  let stoppedFirst;
  fs.renameSync = (from, to) => {
    if (from === working) stoppedFirst = !fs.existsSync(path.join(one.state, 'server.pid'));
    return move(from, to);
  };
  try {
    assert.equal(require('./name.js').rename(working, N, 'clock', env).task, 'clock');
  } finally {
    fs.renameSync = move;
  }
  assert.equal(stoppedFirst, true);
  await ended(one.child);
  // Started: the user picked Start.
  const S = '30303030-aaaa-4bbb-8ccc-000000000002';
  const dir = make(S, 'tick');
  const two = server(dir);
  const q = 'Start Crew task tick?';
  const state = JSON.parse(fs.readFileSync(statePath(S, env), 'utf8'));
  assert.match(require('./start.js').after({ tool_input: { questions: [{ question: q }] }, tool_response: { answers: { [q]: 'Start' } } }, state), /^CREW START: the user approved/);
  await ended(two.child);
  // The end of a turn of the lead while the task is open stops nothing: a page for a plan change may be up.
  const open = server(dir);
  handle({ hook_event_name: 'Stop', session_id: S, cwd: repo }, env);
  assert.ok(await untouched(open.child));
  // Closed: the files say so, whoever wrote done.md and however. Seen at the end of the lead's next turn.
  const files = {
    'plan.md': fs.readFileSync(path.join(dir, 'plan.md'), 'utf8').replace('- [ ] 1.', '- [x] 1.'),
    'impl-checklist.md': '- [x] 1. a\n\n## Review 1 by lead\nVerdict: approved\n\n## Implementation done\n',
    'test-checklist.md': '- [x] T1\n\n## Review 1 by lead\nVerdict: approved\n',
    'qa-report.md': 'Verdict: pass\n',
    'cleanup-engineer.md': 'Cleaned: 2026-12-24 10:00 nothing left\n',
    'cleanup-qa.md': 'Cleaned: 2026-12-24 10:00 nothing left\n',
    'done.md': 'Done: 2026-12-24 10:00 by the lead\n',
  };
  for (const [file, text] of Object.entries(files)) fs.writeFileSync(path.join(dir, file), text);
  assert.ok(require('./continue.js').stage(dir).closed, 'the task of this test is closed by its files');
  handle({ hook_event_name: 'Stop', session_id: S, cwd: repo }, env);
  await ended(open.child);
  // Cleaned up: the folder goes, and no server is left behind it.
  const last = server(dir);
  require('./cleanup.js').remove(repo, 'tick', env);
  await ended(last.child);
  assert.ok(!fs.existsSync(dir));
});
