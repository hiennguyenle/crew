require('./test-tmp.js');
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const { handle, statePath } = require('./role-hook.js');
const mates = require('./mates.js');

// A world of its own. The old task home has ".crew" in its path, as the default one has: a read below it reaches the hook.
const tmp = (name) => fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), name)));
const home = path.join(tmp('mates-home-'), '.crew');
fs.mkdirSync(home);
const env = { CLAUDE_CONFIG_DIR: tmp('mates-cfg-'), CREW_HOME: home, CREW_REPORT: 'file', CLAUDE_CODE_EXPERIMENTAL_AGENT_TEAMS: '1' };
const git = (cwd, ...args) => execFileSync('git', ['-C', cwd, '-c', 'user.name=t', '-c', 'user.email=t@t', ...args], { stdio: 'pipe' });
const newRepo = () => {
  const dir = tmp('mates-repo-');
  git(dir, 'init', '-q');
  git(dir, 'commit', '-q', '--allow-empty', '-m', 'init');
  return dir;
};
const repo = newRepo();
const other = newRepo(); // a second repo of a task: no .crew of its own
const stateOf = (id) => JSON.parse(fs.readFileSync(statePath(id, env)));
const prompt = (id, text, cwd = repo, e = env) => handle({ hook_event_name: 'UserPromptSubmit', session_id: id, cwd, prompt: text }, e);
const START = 'Start: approved by the user';
// The team lead of a task with a plan. Returns the task folder.
const team = (id, task, { cwd = repo, start = START, e = env } = {}) => {
  prompt(id, `/crew ${task}`, cwd, e);
  const dir = JSON.parse(fs.readFileSync(statePath(id, e))).dir;
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, 'plan.md'), `${start}\n\n## Goal\nA file.\n`);
  return dir;
};
const pre = (tool, who, tool_input, { cwd = repo, e = env } = {}) => handle({ hook_event_name: 'PreToolUse', tool_name: tool, cwd, tool_input, ...who }, e);
const idle = (who, extra = {}) => handle({ hook_event_name: 'TeammateIdle', cwd: repo, ...who, ...extra }, env);
const brief = (dir, seat) => path.join(dir, 'idle', `brief-${seat}.md`);
const pane = (n, role = 'engineer') => ({ session_id: `2222222${n}-aaaa-4bbb-8ccc-00000000000${n}`, agent_type: `crew:${role}` });
const record = (dir, who) => {
  try {
    return fs.readFileSync(mates.recordFile(dir, who.session_id), 'utf8');
  } catch {
    return null;
  }
};
const whoIs = (who, cwd = repo) => mates.who({ ...who, cwd }, env);

const LEAD = '11111111-aaaa-4bbb-8ccc-0000000000a1';
const A = team(LEAD, 'alpha');
const inProc = (name, id = LEAD) => ({ session_id: id, agent_id: `a${name}-0123456789abcdef`, agent_type: name });

test('a pane teammate is placed by the read of its brief', () => {
  const [alex, ben, quinn] = [pane(1), pane(2), pane(3, 'qa')];
  assert.deepEqual(whoIs(alex), { role: 'engineer', unplaced: true });
  assert.equal(pre('Read', alex, { file_path: brief(A, 'engineer') }), '');
  assert.equal(mates.recordFile(A, alex.session_id), path.join(A, 'idle', `mate-${alex.session_id}`));
  assert.equal(record(A, alex), 'engineer-alex\n');
  assert.deepEqual(whoIs(alex), { role: 'engineer', name: 'engineer-alex', dir: A });
  // The brief's file names the seat: the plain file is the first of its role.
  pre('Read', ben, { file_path: brief(A, 'engineer-ben') });
  assert.deepEqual(whoIs(ben), { role: 'engineer', name: 'engineer-ben', dir: A });
  pre('Read', quinn, { file_path: brief(A, 'qa') });
  assert.deepEqual(whoIs(quinn), { role: 'qa', name: 'qa-quinn', dir: A });
  // The read still builds the brief.
  assert.ok(fs.existsSync(brief(A, 'engineer')));
});

test('the wrong brief places nobody', () => {
  const who = pane(4);
  const ghost = path.join(path.dirname(A), 'ghost');
  fs.mkdirSync(path.join(ghost, 'idle'), { recursive: true }); // a folder without a plan is no task
  for (const file of [brief(A, 'qa'), brief(A, 'qa-tess'), brief(A, 'lead'), brief(ghost, 'engineer'), path.join(A, 'plan.md')]) pre('Read', who, { file_path: file });
  assert.equal(record(A, who), null);
  assert.equal(record(ghost, who), null);
  assert.deepEqual(whoIs(who), { role: 'engineer', unplaced: true });
  // Inside the lead's terminal nothing is recorded: the call says who it is.
  pre('Read', inProc('engineer-alex'), { file_path: brief(A, 'engineer') });
  assert.equal(record(A, { session_id: LEAD }), null);
  // The lead's own read of a teammate's brief records nothing either.
  pre('Read', { session_id: LEAD }, { file_path: brief(A, 'engineer') });
  assert.equal(record(A, { session_id: LEAD }), null);
});

test('the three ways a teammate runs', () => {
  // Inside the lead's terminal: the lead's session, an agent id, the name as the type.
  assert.deepEqual(whoIs(inProc('qa-quinn')), { role: 'qa', name: 'qa-quinn', dir: A });
  assert.deepEqual(whoIs(inProc('engineer-ben')), { role: 'engineer', name: 'engineer-ben', dir: A });
  // In a terminal of its own: the session's own record, its subagents included.
  const eng = '33333331-aaaa-4bbb-8ccc-0000000000c1';
  prompt(eng, '/crew:engineer bravo');
  const B = stateOf(eng).dir;
  assert.deepEqual(whoIs({ session_id: eng }), { role: 'engineer', name: 'engineer-alex', dir: B });
  assert.deepEqual(whoIs({ session_id: eng, agent_id: 'a1b2c3', agent_type: 'general-purpose' }), { role: 'engineer', name: 'engineer-alex', dir: B });
  const qa = '33333332-aaaa-4bbb-8ccc-0000000000c2';
  prompt(qa, '/crew:qa bravo');
  assert.deepEqual(whoIs({ session_id: qa }), { role: 'qa', name: 'qa-quinn', dir: B });
  // Nobody's teammate: the lead, a lead's subagent, a session without a role.
  assert.equal(whoIs({ session_id: LEAD }), null);
  assert.equal(whoIs({ session_id: LEAD, agent_id: 'a1b2c3', agent_type: 'general-purpose' }), null);
  assert.equal(whoIs({ session_id: 'nobody-0001' }), null);
  assert.equal(whoIs({ session_id: 'nobody-0001', agent_id: 'a1', agent_type: 'engineer-alex' }), null);
});

test('the turn end corrects the seat and needs no team_name', () => {
  const who = pane(5);
  pre('Read', who, { file_path: brief(A, 'engineer') });
  assert.equal(record(A, who), 'engineer-alex\n');
  // Claude Code names the teammate at each turn end, with the teammate's own session id.
  assert.equal(idle(who, { teammate_name: 'engineer-cara' }), '');
  assert.equal(record(A, who), 'engineer-cara\n');
  assert.ok(fs.existsSync(path.join(A, 'idle', 'engineer-cara')));
  // A name of another role than the session's is no correction, and writes no time.
  assert.equal(idle(who, { teammate_name: 'qa-tess' }), '');
  assert.equal(record(A, who), 'engineer-cara\n');
  assert.ok(!fs.existsSync(path.join(A, 'idle', 'qa-tess')));
  // Inside the lead's terminal the event carries the lead's session id.
  assert.equal(idle(inProc('qa-quinn'), { teammate_name: 'qa-quinn' }), '');
  assert.ok(fs.existsSync(path.join(A, 'idle', 'qa-quinn')));
  assert.equal(record(A, { session_id: LEAD }), null);
  // A pane without a record: the deprecated team name still places it, while Claude Code sends it.
  const late = pane(6, 'qa');
  assert.equal(idle(late, { teammate_name: 'qa-tess' }), '');
  assert.equal(record(A, late), null);
  assert.ok(!fs.existsSync(path.join(A, 'idle', 'qa-tess')));
  assert.equal(idle(late, { teammate_name: 'qa-tess', team_name: `session-${LEAD.slice(0, 8)}` }), '');
  assert.equal(record(A, late), 'qa-tess\n');
  assert.ok(fs.existsSync(path.join(A, 'idle', 'qa-tess')));
  // A name that is no teammate's writes nothing.
  assert.equal(idle(who, { teammate_name: '../x' }), '');
  assert.equal(idle(who, { teammate_name: 'helper' }), '');
  assert.equal(record(A, who), 'engineer-cara\n');
});

test('a call from another repo of the task is found through the lead\'s record', () => {
  const who = pane(1);
  assert.deepEqual(whoIs(who, other), { role: 'engineer', name: 'engineer-alex', dir: A });
  assert.deepEqual(whoIs(who, os.tmpdir()), { role: 'engineer', name: 'engineer-alex', dir: A });
});

test('a record that cannot be trusted places nobody', () => {
  const idleNow = () => (fs.existsSync(path.join(A, 'idle')) ? fs.readdirSync(path.join(A, 'idle')).filter((f) => !f.startsWith('brief-')).sort() : []);
  const before = idleNow();
  for (const id of ['../x', 'a/b', '', 'x'.repeat(200)]) {
    const who = { session_id: id, agent_type: 'crew:engineer' };
    pre('Read', who, { file_path: brief(A, 'engineer') });
    assert.deepEqual(whoIs(who), { role: 'engineer', unplaced: true }, id);
  }
  assert.deepEqual(idleNow(), before);
  assert.ok(!fs.existsSync(path.join(A, 'x')) && !fs.existsSync(path.join(A, 'idle', 'a')));
  // A record that names another role than the session's.
  const who = pane(7);
  fs.writeFileSync(mates.recordFile(A, who.session_id), 'qa-quinn\n');
  assert.deepEqual(whoIs(who), { role: 'engineer', unplaced: true });
  fs.writeFileSync(mates.recordFile(A, who.session_id), '../../x\n');
  assert.deepEqual(whoIs(who), { role: 'engineer', unplaced: true });
  // An idle folder that is a link out of the task (it came with the repo): nothing is read or removed through it.
  const linked = team('11111111-aaaa-4bbb-8ccc-0000000000a8', 'linked');
  const outside = tmp('mates-outside-');
  const planted = { session_id: '2222222a-aaaa-4bbb-8ccc-00000000000a', agent_type: 'crew:engineer' };
  fs.rmSync(path.join(linked, 'idle'), { recursive: true, force: true });
  fs.symlinkSync(outside, path.join(linked, 'idle'));
  fs.writeFileSync(path.join(outside, `mate-${planted.session_id}`), 'engineer-alex\n');
  assert.deepEqual(whoIs(planted), { role: 'engineer', unplaced: true });
  pre('Read', planted, { file_path: brief(A, 'engineer') });
  assert.deepEqual(whoIs(planted), { role: 'engineer', name: 'engineer-alex', dir: A });
  assert.deepEqual(fs.readdirSync(outside), [`mate-${planted.session_id}`]);
  // The record itself as a link: not read either.
  const aimed = pane(8);
  fs.symlinkSync(path.join(outside, `mate-${planted.session_id}`), mates.recordFile(A, aimed.session_id));
  assert.deepEqual(whoIs(aimed), { role: 'engineer', unplaced: true });
  fs.rmSync(mates.recordFile(A, aimed.session_id));
  // A role record whose task folder is gone.
  const gone = team('11111111-aaaa-4bbb-8ccc-0000000000a9', 'gone', { cwd: other });
  fs.rmSync(gone, { recursive: true });
  assert.deepEqual(whoIs(pane(8), os.tmpdir()), { role: 'engineer', unplaced: true });
});

test('a session that moves to another task leaves no record behind', () => {
  const C = team('11111111-aaaa-4bbb-8ccc-0000000000a2', 'charlie');
  const who = pane(9);
  pre('Read', who, { file_path: brief(A, 'engineer') });
  assert.equal(record(A, who), 'engineer-alex\n');
  pre('Read', who, { file_path: brief(C, 'engineer-ben') });
  assert.equal(record(A, who), null);
  assert.equal(record(C, who), 'engineer-ben\n');
  assert.deepEqual(whoIs(who), { role: 'engineer', name: 'engineer-ben', dir: C });
});
