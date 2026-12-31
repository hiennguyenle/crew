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
  assert.equal(idle(who, { teammate_name: 'qa-tess', team_name: `session-${LEAD.slice(0, 8)}` }), '');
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

test('the first brief a pane teammate reads is its seat: a later read of another brief is only a read', () => {
  const CL = '33333333-aaaa-4bbb-8ccc-0000000000a2';
  const C = team(CL, 'charlie');
  const who = pane(9);
  pre('Read', who, { file_path: brief(A, 'engineer') });
  assert.equal(record(A, who), 'engineer-alex\n');
  // A sibling task's brief, and another engineer's brief of its own task.
  pre('Read', who, { file_path: brief(C, 'engineer') });
  pre('Read', who, { file_path: brief(C, 'engineer-ben') });
  pre('Read', who, { file_path: brief(A, 'engineer-ben') });
  assert.equal(record(C, who), null);
  assert.deepEqual(whoIs(who), { role: 'engineer', name: 'engineer-alex', dir: A });
  // A turn end under its own team's name, under none, or under a name nobody leads: it stays. Eight characters
  // can name two leads: while one of them leads its task, it stays (the other one comes first in the folder).
  team(LEAD.replace(/a1$/, 'a0'), 'zulu');
  for (const team_name of [`session-${LEAD.slice(0, 8)}`, undefined, 'session-00000000', 'my-team']) {
    idle(who, { teammate_name: 'engineer-alex', ...(team_name ? { team_name } : {}) });
    assert.deepEqual(whoIs(who), { role: 'engineer', name: 'engineer-alex', dir: A }, String(team_name));
  }
  // A seat taken from the wrong brief is put right at the turn end, while Claude Code sends the team's name:
  // the record moves to that lead's task and nothing is left behind.
  idle(who, { teammate_name: 'engineer-ben', team_name: `session-${CL.slice(0, 8)}` });
  assert.equal(record(A, who), null);
  assert.equal(record(C, who), 'engineer-ben\n');
  assert.deepEqual(whoIs(who), { role: 'engineer', name: 'engineer-ben', dir: C });
  assert.ok(fs.existsSync(path.join(C, 'idle', 'engineer-ben')) && !fs.existsSync(path.join(A, 'idle', 'engineer-ben')));
});

test('a role record without a stored task folder is not asked where its task is', () => {
  // Records of old versions store no folder. Working one out starts git, once per record, on every call of a pane teammate.
  const old = newRepo();
  const dir = path.join(old, '.crew', 'oldtask');
  fs.mkdirSync(path.join(dir, 'idle'), { recursive: true });
  fs.writeFileSync(path.join(dir, 'plan.md'), `${START}\n`);
  const who = pane(7);
  fs.writeFileSync(mates.recordFile(dir, who.session_id), 'engineer-alex\n');
  const id = '55555555-aaaa-4bbb-8ccc-0000000000b1';
  fs.writeFileSync(statePath(id, env), JSON.stringify({ role: 'lead', task: 'oldtask', cwd: old, mode: 'team' }));
  assert.deepEqual(whoIs(who), { role: 'engineer', unplaced: true });
  // With the folder stored, the record is found from any repo.
  fs.writeFileSync(statePath(id, env), JSON.stringify({ role: 'lead', task: 'oldtask', cwd: old, dir, mode: 'team' }));
  assert.deepEqual(whoIs(who), { role: 'engineer', name: 'engineer-alex', dir });
  // A stored folder that is no task folder by its place is not believed.
  const odd = path.join(tmp('mates-odd-'), 'oldtask');
  fs.mkdirSync(path.join(odd, 'idle'), { recursive: true });
  fs.writeFileSync(mates.recordFile(odd, who.session_id), 'engineer-alex\n');
  fs.writeFileSync(statePath(id, env), JSON.stringify({ role: 'engineer', task: 'oldtask', cwd: old, dir: odd }));
  assert.deepEqual(whoIs(who), { role: 'engineer', unplaced: true });
  fs.rmSync(statePath(id, env));
});

// --- the gate: an engineer's or QA's edit outside the task folder waits for the lead's approval of its checklist ---

const { fileKey } = require('./role-hook.js');
let scenes = 0;
const hex = (n) => n.toString(16).padStart(8, '0');
const STEPS = '# Steps\n- [ ] step one\n';
const REVIEW = (verdict, { n = 1, change = 0, by = 'lead' } = {}) => `\n## Review ${n} by ${by}${change ? ` (Change ${change})` : ''}\nVerdict: ${verdict}\n`;
const DONE = '\n## Implementation done\n';
const CHANGE = (n, engineer = '') => `\n## Change ${n}\nFor: the goal\n${engineer ? `Engineer: ${engineer}\n` : ''}Add one more line.\n`;
// One teammate on a task of its own. mode: pane (its own session), in (inside the lead's terminal), three (a terminal
// of its own). `plan` is added to the plan, `files` are the task's other files.
const scene = ({ mode = 'pane', role = 'engineer', name = role === 'qa' ? 'qa-quinn' : 'engineer-alex', start = START, placed = true, plan = '', files = {}, e = env } = {}) => {
  scenes += 1;
  const task = `g${scenes}`;
  let dir;
  let who;
  let lead = null;
  if (mode === 'three') {
    who = { session_id: `${hex(0xb0000000 + scenes)}-aaaa-4bbb-8ccc-00000000bbbb` };
    prompt(who.session_id, `/crew:${role} ${task}`, repo, e);
    dir = JSON.parse(fs.readFileSync(statePath(who.session_id, e))).dir;
    fs.mkdirSync(dir, { recursive: true });
  } else {
    lead = `${hex(0xa0000000 + scenes)}-aaaa-4bbb-8ccc-00000000aaaa`;
    dir = team(lead, task, { start, e });
    who = mode === 'in' ? inProc(name, lead) : { session_id: `${hex(0xc0000000 + scenes)}-aaaa-4bbb-8ccc-00000000cccc`, agent_type: `crew:${role}` };
    if (mode === 'pane' && placed) pre('Read', who, { file_path: brief(dir, fileKey(name)) }, { e });
  }
  fs.writeFileSync(path.join(dir, 'plan.md'), `${start}\n\n## Goal\nA file.\n${plan}`);
  for (const [file, text] of Object.entries(files)) fs.writeFileSync(path.join(dir, file), text);
  return { who, dir, lead, task, product: path.join(repo, 'src', 'a.js') };
};
const reason = (out) => (out ? JSON.parse(out).hookSpecificOutput.permissionDecisionReason : '');
const edit = (who, file, { tool = 'Edit', cwd = repo, e = env } = {}) =>
  reason(pre(tool, who, tool === 'NotebookEdit' ? { notebook_path: file, new_source: 'x' } : tool === 'Write' ? { file_path: file, content: 'x' } : { file_path: file, old_string: 'a', new_string: 'b' }, { cwd, e }));
const SHELL = /not made through the shell either/;
// Refused, with the way on, and with the line that ends every refusal of the gate.
const held = (who, file, re, note, opts) => {
  const why = edit(who, file, opts);
  assert.match(why, re, note);
  assert.match(why, SHELL, note);
};
const impl = (text, name = 'impl-checklist.md') => ({ [name]: text });

test('the gate, state by state', () => {
  for (const mode of ['pane', 'in', 'three']) {
    // No checklist yet.
    let s = scene({ mode });
    held(s.who, s.product, /write .*impl-checklist\.md.* notify the lead/, mode);
    // The task's own files and the settings folder's plans and memory are free in every state.
    for (const free of [path.join(s.dir, 'impl-checklist.md'), path.join(s.dir, 'tmp', 'engineer', 'x.log'), path.join(env.CLAUDE_CONFIG_DIR, 'projects', 'p', 'memory', 'm.md'), path.join(env.CLAUDE_CONFIG_DIR, 'plans', 'p.md')]) {
      assert.equal(edit(s.who, free, { tool: 'Write' }), '', `${mode} ${free}`);
    }
    s = scene({ mode, files: impl(STEPS) });
    held(s.who, s.product, /has not reviewed/, mode);
    for (const tool of ['Write', 'MultiEdit', 'NotebookEdit']) held(s.who, s.product, /has not reviewed/, `${mode} ${tool}`, { tool });
    s = scene({ mode, files: impl(STEPS + REVIEW('rejected')) });
    held(s.who, s.product, /rejected/, mode);
    s = scene({ mode, files: impl(STEPS + REVIEW('approved')) });
    for (const tool of ['Edit', 'Write', 'MultiEdit', 'NotebookEdit']) assert.equal(edit(s.who, s.product, { tool }), '', `${mode} ${tool}`);
    // The last verdict counts.
    s = scene({ mode, files: impl(STEPS + REVIEW('rejected') + REVIEW('approved', { n: 2 })) });
    assert.equal(edit(s.who, s.product), '', mode);
    // A fix after a failed run: the checklist stays approved after "Implementation done".
    s = scene({ mode, files: impl(STEPS + REVIEW('approved') + DONE) });
    assert.equal(edit(s.who, s.product), '', mode);
  }

  // QA waits for its own checklist, and for nothing else.
  let s = scene({ role: 'qa' });
  held(s.who, s.product, /write .*test-checklist\.md.* notify the lead/, 'qa');
  s = scene({ role: 'qa', files: { 'test-checklist.md': STEPS, 'impl-checklist.md': STEPS + REVIEW('approved') } });
  held(s.who, path.join(repo, 'test', 'a.test.js'), /test-checklist\.md.* has not reviewed/, 'qa');
  s = scene({ role: 'qa', plan: CHANGE(1), files: { 'test-checklist.md': STEPS + REVIEW('approved') } });
  assert.equal(edit(s.who, path.join(repo, 'test', 'a.test.js')), '');

  // Each teammate beyond the first has a checklist of its own name.
  const [ALEX, BEN] = [STEPS + REVIEW('approved'), STEPS];
  for (const mode of ['pane', 'in']) {
    s = scene({ mode, name: 'engineer-ben', files: { 'impl-checklist-engineer-ben.md': ALEX, 'impl-checklist.md': BEN } });
    assert.equal(edit(s.who, s.product), '', mode);
    s = scene({ mode, name: 'engineer-ben', files: { 'impl-checklist-engineer-ben.md': BEN, 'impl-checklist.md': ALEX } });
    held(s.who, s.product, /impl-checklist-engineer-ben\.md.* has not reviewed/, mode);
    s = scene({ mode, name: 'engineer-alex', files: { 'impl-checklist-engineer-ben.md': BEN, 'impl-checklist.md': ALEX } });
    assert.equal(edit(s.who, s.product), '', mode);
  }
  s = scene({ mode: 'in', role: 'qa', name: 'qa-tess', files: { 'test-checklist.md': ALEX, 'test-checklist-qa-tess.md': BEN } });
  held(s.who, s.product, /test-checklist-qa-tess\.md.* has not reviewed/, 'qa-tess');

  // A plan change is held when the engineer has nothing else approved to build.
  const BUILT = STEPS + REVIEW('approved') + DONE;
  s = scene({ mode: 'in', plan: CHANGE(1), files: impl(BUILT) });
  held(s.who, s.product, /steps of change 1/, 'no steps yet');
  s = scene({ mode: 'in', plan: CHANGE(1), files: impl(`${BUILT}\n## Change 1\n- [ ] one more line\n`) });
  held(s.who, s.product, /change 1.*review/, 'steps not reviewed');
  s = scene({ mode: 'in', plan: CHANGE(1), files: impl(`${BUILT}\n## Change 1\n- [ ] one more line\n${REVIEW('approved', { n: 2, change: 1 })}`) });
  assert.equal(edit(s.who, s.product), '', 'steps approved');
  s = scene({ mode: 'in', plan: CHANGE(1), files: impl(`${BUILT}\n## Change 1\n- [x] one more line\n${REVIEW('approved', { n: 2, change: 1 })}\n## Change 1 done\nAdded.\n`) });
  assert.equal(edit(s.who, s.product), '', 'done, QA not passed');
  // Approved work is still open: the base steps, a failed run, another change.
  s = scene({ mode: 'in', plan: CHANGE(1), files: impl(STEPS + REVIEW('approved')) });
  assert.equal(edit(s.who, s.product), '', 'the base is not done');
  s = scene({ mode: 'in', plan: CHANGE(1), files: { ...impl(BUILT), 'qa-report.md': 'Verdict: fail\nThe file is empty.\n' } });
  assert.equal(edit(s.who, s.product), '', 'a failed run');
  s = scene({ mode: 'in', plan: CHANGE(1) + CHANGE(2), files: impl(`${BUILT}\n## Change 1\n- [ ] one more line\n${REVIEW('approved', { n: 2, change: 1 })}`) });
  assert.equal(edit(s.who, s.product), '', 'change 1 is approved and open');
  // A change whose steps were rejected, behind a later change that is approved and done: its own refusal.
  s = scene({
    mode: 'in',
    plan: CHANGE(1) + CHANGE(2),
    files: impl(`${BUILT}\n## Change 1\n- [ ] one more line\n${REVIEW('rejected', { n: 2, change: 1 })}\n## Change 2\n- [x] another line\n${REVIEW('approved', { n: 3, change: 2 })}\n## Change 2 done\nAdded.\n`),
  });
  held(s.who, s.product, /rejected your steps of plan change 1/, 'steps rejected');
  // A rejected review is the file's last verdict: it holds the other approved work too, until the steps are
  // fixed and reviewed again. The same for QA and the cases of a change.
  s = scene({ mode: 'in', plan: CHANGE(1), files: impl(`${STEPS}${REVIEW('approved')}\n## Change 1\n- [ ] one more line\n${REVIEW('rejected', { n: 2, change: 1 })}`) });
  held(s.who, s.product, /last review rejected it/, 'a rejected change, the first build still open');
  s = scene({ role: 'qa', plan: CHANGE(1), files: { 'test-checklist.md': `${STEPS}${REVIEW('approved')}\n## Change 1\n- [ ] one more case\n${REVIEW('rejected', { n: 2, change: 1 })}` } });
  held(s.who, path.join(repo, 'test', 'a.test.js'), /last review rejected it/, 'qa, a rejected change');
  // An engineer without a part of the first build never writes "Implementation done": it is held for its
  // first change, not for a later one.
  const changes = CHANGE(1, 'engineer-ben') + CHANGE(2, 'engineer-ben');
  s = scene({ mode: 'in', name: 'engineer-ben', plan: changes });
  held(s.who, s.product, /write .*impl-checklist-engineer-ben\.md/, 'its first change');
  s = scene({ mode: 'in', name: 'engineer-ben', plan: changes, files: { 'impl-checklist-engineer-ben.md': `## Change 1\n- [x] one more line\n${REVIEW('approved', { change: 1 })}\n## Change 1 done\nAdded.\n` } });
  assert.equal(edit(s.who, s.product), '', 'a later change of an engineer without a part');
  // A change of another engineer holds only that engineer.
  const two = { plan: CHANGE(1, 'engineer-ben'), files: { 'impl-checklist.md': BUILT, 'impl-checklist-engineer-ben.md': BUILT } };
  s = scene({ mode: 'in', name: 'engineer-alex', ...two });
  assert.equal(edit(s.who, s.product), '', "another engineer's change");
  s = scene({ mode: 'in', name: 'engineer-ben', ...two });
  held(s.who, s.product, /steps of change 1.*impl-checklist-engineer-ben\.md/, 'its own change');

  // Before the start is approved nothing is held: that is another rule.
  s = scene({ mode: 'three', start: 'Start: not approved' });
  assert.equal(edit(s.who, s.product), '');
  // A task from before 0.20.0: the lead's old role name.
  s = scene({ mode: 'three', files: impl(STEPS + REVIEW('approved', { by: 'principal-engineer' })) });
  assert.equal(edit(s.who, s.product), '');

  // A pane teammate that is not placed: its brief first.
  s = scene({ placed: false, files: impl(STEPS + REVIEW('approved')) });
  const why = edit(s.who, s.product);
  assert.match(why, /open your brief with the Read tool/);
  assert.match(why, /brief-engineer\.md/);
  assert.equal(edit(s.who, path.join(s.dir, 'impl-checklist.md'), { tool: 'Write' }), '');
  assert.equal(edit(s.who, path.join(A, 'standup-engineer.md'), { tool: 'Write' }), '', 'a file in any task folder');
  assert.equal(edit(s.who, path.join(env.CLAUDE_CONFIG_DIR, 'projects', 'p', 'memory', 'm.md'), { tool: 'Write' }), '');
  // Where the old task home has no .crew in its path, a read there never reaches the hook: such a teammate passes.
  const blind = { ...env, CREW_HOME: tmp('mates-plainhome-') };
  s = scene({ placed: false, e: blind });
  assert.equal(edit(s.who, s.product, { e: blind }), '');
  s = scene({ e: blind });
  held(s.who, s.product, /write .*impl-checklist\.md/, 'placed, in a blind home', { e: blind });

  // The same where a team's task folder has no .crew in its path, whatever this hook's own CREW_HOME says: a
  // teammate's hook can have another environment than its lead's.
  const cfg = { ...env, CLAUDE_CONFIG_DIR: tmp('mates-cfg2-') };
  s = scene({ placed: false, e: cfg });
  assert.match(edit(s.who, s.product, { e: cfg }), /open your brief with the Read tool/);
  const far = path.join(tmp('mates-far-'), 'k', 'faraway');
  fs.mkdirSync(far, { recursive: true });
  fs.writeFileSync(statePath('44444444-aaaa-4bbb-8ccc-0000000000f1', cfg), JSON.stringify({ role: 'lead', task: 'faraway', cwd: repo, dir: far, mode: 'team' }));
  assert.equal(edit(s.who, s.product, { e: cfg }), '', 'a team in a folder without .crew');
  // A session id that cannot name a file is never recorded, so it is never asked for its brief.
  s = scene({ placed: false });
  assert.equal(edit({ session_id: 'not an id!', agent_type: 'crew:engineer' }, s.product), '');

  // Nobody's teammate: the lead keeps its own refusal, a session without a role is not held.
  s = scene({ mode: 'in' });
  const lead = edit({ session_id: s.who.session_id }, s.product);
  assert.match(lead, /task folder/);
  assert.doesNotMatch(lead, SHELL);
  assert.equal(edit({ session_id: 'nobody-0002' }, s.product), '');
});

test('in flight at the update: a pane teammate without a record is refused once, then placed by the read', () => {
  const s = scene({ placed: false, files: impl(STEPS + REVIEW('approved')) });
  assert.match(edit(s.who, s.product), /open your brief with the Read tool/);
  pre('Read', s.who, { file_path: brief(s.dir, 'engineer') });
  assert.equal(edit(s.who, s.product), '');
});

test('a path that is not what it looks like is judged by where it leads', () => {
  const s = scene({ mode: 'in' });
  fs.mkdirSync(path.join(repo, 'src'), { recursive: true });
  fs.writeFileSync(s.product, 'a\n');
  // A relative path is resolved against the call's own folder.
  assert.equal(edit(s.who, 'impl-checklist.md', { tool: 'Write', cwd: s.dir }), '', 'relative, inside');
  held(s.who, '../../src/a.js', /write .*impl-checklist\.md/, 'relative, outside', { cwd: s.dir });
  held(s.who, path.join(s.dir, '..', '..', 'src', 'a.js'), /write .*impl-checklist\.md/, 'dots');
  held(s.who, s.product, /write .*impl-checklist\.md/, 'a notebook', { tool: 'NotebookEdit' });
  // A link in the task folder that points at a product file.
  fs.symlinkSync(s.product, path.join(s.dir, 'alias.js'));
  held(s.who, path.join(s.dir, 'alias.js'), /write .*impl-checklist\.md/, 'a link');
  // No file named: nothing to judge.
  assert.equal(reason(pre('Edit', s.who, {})), '');
  assert.equal(reason(pre('Edit', s.who, { file_path: 7 })), '');
});

test('the gate comes after the pause', () => {
  const s = scene({ mode: 'in', files: impl(STEPS) });
  require('./pause.js').mark(s.dir);
  const why = edit(s.who, s.product);
  assert.match(why, /is paused/);
  assert.doesNotMatch(why, SHELL);
});

// --- what else goes by the record: the pause, a notice, a brief named in a shell command ---

// Claude Code's own list of running sessions: a lead that runs holds its paused team.
const runs = (id) => {
  const dir = path.join(env.CLAUDE_CONFIG_DIR, 'sessions');
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, `${id}.json`), JSON.stringify({ pid: process.pid, sessionId: id }));
};
const shell = (who, command = 'make test') => reason(pre('Bash', who, { command }));

test('with two teams in one repo the pause holds its own team only', () => {
  const pause = require('./pause.js');
  // A repo of its own: the teammate that is not placed is judged by the paused tasks of its repo.
  const [one, two] = [scene({ files: impl(STEPS + REVIEW('approved')) }), scene({ files: impl(STEPS + REVIEW('approved')) })];
  runs(one.lead);
  runs(two.lead);
  assert.equal(shell(one.who), '');
  pause.mark(one.dir);
  assert.match(shell(one.who), new RegExp(`Task ${one.task} is paused`));
  assert.match(edit(one.who, one.product), new RegExp(`Task ${one.task} is paused`));
  assert.equal(shell(two.who), '', 'the other team runs on');
  assert.equal(edit(two.who, two.product), '');
  // Both paused: each is held by its own task.
  pause.mark(two.dir);
  assert.match(shell(one.who), new RegExp(`Task ${one.task} is paused`));
  assert.match(shell(two.who), new RegExp(`Task ${two.task} is paused`));
  // A paused.md whose lead no longer runs holds nobody.
  fs.rmSync(path.join(env.CLAUDE_CONFIG_DIR, 'sessions', `${two.lead}.json`));
  assert.equal(shell(two.who), '');
  assert.match(shell(one.who), new RegExp(`Task ${one.task} is paused`));
  for (const s of [one, two]) fs.rmSync(path.join(s.dir, 'paused.md'), { force: true });
  // A pane teammate that is not placed is still judged by the one paused task of its repo whose lead runs.
  const lost = scene({ placed: false });
  assert.equal(shell(lost.who), '');
  pause.mark(one.dir);
  assert.match(shell(lost.who), new RegExp(`Task ${one.task} is paused`));
  // While two tasks of its repo are paused it cannot tell which is its own: it is held by neither.
  runs(two.lead);
  pause.mark(two.dir);
  assert.equal(shell(lost.who), '');
  for (const t of [one, two]) {
    fs.rmSync(path.join(t.dir, 'paused.md'));
    fs.rmSync(path.join(env.CLAUDE_CONFIG_DIR, 'sessions', `${t.lead}.json`));
  }
});

test("a placed pane teammate's notice is checked against its own task", () => {
  const s = scene({ files: impl(STEPS) });
  const notice = (task, file) => `[crew] task=${task} from=engineer to=lead\nfile: ${file}\nask: review my checklist`;
  const send = (who, message) => reason(pre('SendMessage', who, { to: 'team-lead', message }));
  const own = path.join(s.dir, 'impl-checklist.md');
  assert.equal(send(s.who, notice(s.task, own)), '');
  assert.match(send(s.who, notice('alpha', path.join(A, 'impl-checklist.md'))), new RegExp(`You are the engineer of task ${s.task}. You cannot send a notice for task alpha`));
  assert.match(send(s.who, notice(s.task, path.join(repo, 'src', 'a.js'))), new RegExp(`A notice for task ${s.task} points at a file inside`));
  // Not placed: the form and the address are checked, the task cannot be.
  const lost = scene({ placed: false });
  assert.equal(send(lost.who, notice('alpha', path.join(A, 'impl-checklist.md'))), '');
  assert.match(send(lost.who, notice(lost.task, own).replace('from=engineer', 'from=qa')), /Your notices carry from=engineer/);
});

test("a brief named in a shell command is built in the teammate's own task only", () => {
  const [mine, theirs] = [scene(), scene()];
  pre('Read', theirs.who, { file_path: brief(theirs.dir, 'engineer') });
  const old = new Date(Date.now() - 3_600_000);
  for (const s of [mine, theirs]) fs.utimesSync(brief(s.dir, 'engineer'), old, old);
  const age = (s) => Date.now() - fs.statSync(brief(s.dir, 'engineer')).mtimeMs;
  assert.equal(shell(mine.who, `cat ${brief(mine.dir, 'engineer')}`), '');
  assert.ok(age(mine) < 60_000, 'its own brief is built anew');
  assert.ok(age(theirs) > 3_000_000, "another task's brief is left alone");
});

test('a placed pane teammate is pointed at the brief of its own name', () => {
  const s = scene({ name: 'engineer-ben' });
  fs.writeFileSync(path.join(s.dir, 'notes.md'), 'x'.repeat(60_000));
  const why = reason(pre('Read', s.who, { file_path: path.join(s.dir, 'notes.md') }));
  assert.match(why, /brief-engineer-ben\.md/);
  assert.doesNotMatch(why, /with your own name in it/);
  const lost = scene({ placed: false });
  fs.writeFileSync(path.join(lost.dir, 'notes.md'), 'x'.repeat(60_000));
  assert.match(reason(pre('Read', lost.who, { file_path: path.join(lost.dir, 'notes.md') })), /with your own name in it/);
});

test("a task in a home that this hook does not have: its teammate is not asked for a brief that cannot place it", () => {
  // A pane gets the tmux server's environment, so a teammate's hook can have another CREW_HOME than its lead had.
  // The lead's folder in that other home has .crew in its path, so the read of the brief reaches the hook, but the
  // hook does not believe a stored folder outside its own home: the record is never looked for there.
  const cfg = tmp('mates-cfg3-');
  const mine = { ...env, CLAUDE_CONFIG_DIR: cfg };
  const who = { session_id: '2222222b-aaaa-4bbb-8ccc-00000000000b', agent_type: 'crew:engineer' };
  const product = path.join(repo, 'src', 'a.js');
  fs.mkdirSync(path.join(cfg, 'crew-roles'), { recursive: true });
  // Nothing says there is such a team: it is asked for its brief.
  assert.match(edit(who, product, { e: mine }), /open your brief with the Read tool/);
  const dir = path.join(tmp('mates-leadhome-'), '.crew', 'somerepo-1a2b', 'faraway');
  fs.mkdirSync(path.join(dir, 'idle'), { recursive: true });
  fs.writeFileSync(path.join(dir, 'plan.md'), `${START}\n\n## Goal\nA file.\n`);
  fs.writeFileSync(statePath('66666666-aaaa-4bbb-8ccc-0000000000c1', mine), JSON.stringify({ role: 'lead', task: 'faraway', cwd: repo, dir, mode: 'team' }));
  // The read places nobody the hook can find again, so no edit waits for it: not before the read, not after.
  assert.equal(edit(who, product, { e: mine }), '', 'before the read');
  fs.writeFileSync(brief(dir, 'engineer'), 'brief\n');
  pre('Read', who, { file_path: brief(dir, 'engineer') }, { e: mine });
  assert.deepEqual(mates.who({ ...who, cwd: repo }, mine), { role: 'engineer', unplaced: true });
  assert.equal(edit(who, product, { e: mine }), '', 'after the read');
  // A lead that is no team's lead (three terminals) has no pane teammates: its folder changes nothing.
  fs.writeFileSync(statePath('66666666-aaaa-4bbb-8ccc-0000000000c1', mine), JSON.stringify({ role: 'lead', task: 'faraway', cwd: repo, dir }));
  assert.match(edit(who, product, { e: mine }), /open your brief with the Read tool/);
});

test('2.3.0: a work area outside the task folder is a teammate\'s to write once it carries the task\'s mark', () => {
  for (const mode of ['pane', 'in', 'three']) {
    const out = path.join(tmp('mates-wa-'), `g${scenes + 1}`);
    const s = scene({ mode, plan: `Work area: ${out}\n` });
    const file = path.join(out, 'engineer', 'run.log');
    // No mark: the folder is not this task's, whatever the plan says.
    assert.match(edit(s.who, file, { tool: 'Write' }), /\.crew-task with the one line/, mode);
    fs.mkdirSync(out, { recursive: true });
    fs.writeFileSync(path.join(out, '.crew-task'), '/some/other/.crew/task\n');
    assert.match(edit(s.who, file, { tool: 'Write' }), /mark of another task/, mode);
    fs.writeFileSync(path.join(out, '.crew-task'), `${s.dir}\n`);
    // Free like tmp/ in the task folder: no checklist is asked for.
    assert.equal(edit(s.who, file, { tool: 'Write' }), '', mode);
    // The mark is the lead's: a teammate that wrote another line into it would lock the task out of its own folder.
    assert.match(edit(s.who, path.join(out, '.crew-task'), { tool: 'Write' }), /mark of the work area is the lead's to write/, mode);
    held(s.who, s.product, /write .*impl-checklist\.md.* notify the lead/, mode);
  }
});

test('2.3.1: a workspace\'s code waits for the approved checklist, in the task folder and in a marked work area', () => {
  const OK = impl(STEPS + REVIEW('approved'));
  // A workspace: a clone (.git is a folder) or a git worktree (.git is a file).
  const clone = (at) => (fs.mkdirSync(path.join(at, '.git'), { recursive: true }), path.join(at, 'src', 'a.c'));
  const tree = (at) => (fs.mkdirSync(at, { recursive: true }), fs.writeFileSync(path.join(at, '.git'), 'gitdir: /elsewhere\n'), path.join(at, 'a.c'));
  const code = (dir) => [clone(path.join(dir, 'tmp', 'engineer', 'ws')), clone(path.join(dir, 'clone')), tree(path.join(dir, 'tmp', 'engineer', 'wt'))];
  for (const mode of ['pane', 'in', 'three']) {
    let s = scene({ mode });
    for (const file of code(s.dir)) held(s.who, file, /write .*impl-checklist\.md.* notify the lead/, `${mode} ${file}`);
    // The refusal names what stays free, and what is no checkout stays free.
    for (const file of code(s.dir)) assert.match(edit(s.who, file), /only the task's own files \(.*\) and its work area are yours to write, a workspace \(a git checkout\) in them excepted, and/, mode);
    assert.equal(edit(s.who, path.join(s.dir, 'tmp', 'engineer', 'build.log'), { tool: 'Write' }), '', mode);
    assert.equal(edit(s.who, path.join(s.dir, 'impl-checklist.md'), { tool: 'Write' }), '', mode);
    s = scene({ mode, files: impl(STEPS) });
    held(s.who, code(s.dir)[0], /has not reviewed/, mode);
    s = scene({ mode, files: OK });
    for (const file of code(s.dir)) assert.equal(edit(s.who, file), '', `${mode} ${file}`);
    // A plan change that waits for its steps holds the workspace as it holds the checkout.
    s = scene({ mode, plan: CHANGE(1), files: impl(STEPS + REVIEW('approved') + DONE) });
    held(s.who, code(s.dir)[0], /steps of change 1/, mode);
    // Before the start is approved nothing is held.
    s = scene({ mode, start: 'Start: not approved' });
    assert.equal(edit(s.who, code(s.dir)[0]), '', mode);
  }
  // A marked work area outside the task folder: the answers that came first still come first.
  const out = path.join(tmp('mates-ws-'), `g${scenes + 1}`);
  let s = scene({ plan: `Work area: ${out}\n` });
  const file = clone(path.join(out, 'engineer', 'ws'));
  // Not marked: the folder is not this task's, and it holds something already.
  assert.match(edit(s.who, file), /does not carry this task's mark/);
  fs.writeFileSync(path.join(out, '.crew-task'), `${s.dir}\n`);
  held(s.who, file, /write .*impl-checklist\.md.* notify the lead/, 'outside');
  assert.equal(edit(s.who, path.join(out, 'engineer', 'build.log'), { tool: 'Write' }), '');
  assert.match(edit(s.who, path.join(out, '.crew-task'), { tool: 'Write' }), /mark of the work area is the lead's to write/);
  fs.writeFileSync(path.join(s.dir, 'impl-checklist.md'), STEPS + REVIEW('approved'));
  assert.equal(edit(s.who, file), '');
  // QA is held by its own checklist.
  s = scene({ role: 'qa' });
  held(s.who, clone(path.join(s.dir, 'tmp', 'qa', 'ws')), /write .*test-checklist\.md/, 'qa');
  // A teammate the plugin cannot place yet: its brief first, for a workspace in any task folder.
  s = scene({ placed: false, files: OK });
  assert.match(edit(s.who, code(s.dir)[0]), /open your brief with the Read tool/);
  assert.equal(edit(s.who, path.join(s.dir, 'tmp', 'engineer', 'build.log'), { tool: 'Write' }), '');
});

test('2.3.0: a teammate\'s own "done" and QA\'s pass wait for the part, however the teammate runs', () => {
  const log = (dir, key) => (fs.mkdirSync(path.join(dir, 'tmp', key), { recursive: true }), fs.writeFileSync(path.join(dir, 'tmp', key, 'x.log'), ''));
  for (const mode of ['pane', 'in', 'three']) {
    const s = scene({ mode, plan: CHANGE(1), files: impl(`${STEPS}${REVIEW('approved')}${DONE}\n## Change 1\n- [x] a\n${REVIEW('approved', { n: 2, change: 1 })}`) });
    log(s.dir, 'engineer');
    const done = () => reason(pre('Edit', s.who, { file_path: path.join(s.dir, 'impl-checklist.md'), old_string: '- [x] a\n', new_string: '- [x] a\n## Change 1 done\n' }));
    assert.match(done(), /engineer-alex has not cleaned up: 1 entry in .*tmp\/engineer that cleanup-engineer\.md does not name: x\.log\./, mode);
    fs.writeFileSync(path.join(s.dir, 'cleanup-engineer.md'), 'Cleaned: 2026-12-31 10:00 by engineer\n## Kept\n- `x.log`: 1 KB; the run QA asked for; until Change 1 passes\n');
    assert.equal(done(), '', mode);
    // QA's report: a pass is held, a fail never.
    const q = scene({ mode, role: 'qa' });
    log(q.dir, 'qa');
    const report = (text) => reason(pre('Write', q.who, { file_path: path.join(q.dir, 'qa-report.md'), content: text }));
    assert.match(report('Verdict: pass\n'), /qa-quinn has not cleaned up: 1 entry/, mode);
    assert.equal(report('Verdict: fail\n'), '', mode);
  }
  // A second QA writes no report: its "Tests written" is its finish line.
  const t = scene({ role: 'qa', name: 'qa-tess' });
  log(t.dir, 'qa-tess');
  const written = () => reason(pre('Write', t.who, { file_path: path.join(t.dir, 'test-checklist-qa-tess.md'), content: '- [x] t\n## Tests written\n' }));
  assert.match(written(), /qa-tess has not cleaned up: 1 entry in .*tmp\/qa-tess that cleanup-qa-tess\.md does not name/);
});
