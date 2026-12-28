// The line at exit (exit.js): a lead whose task is not finished sees how to bring the crew back. Nobody else sees
// anything, and nothing that goes wrong here may hold up or mark the exit.
require('./test-tmp.js');
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFileSync, spawnSync } = require('node:child_process');
const { statePath } = require('./role-hook.js');
const { stage } = require('./continue.js');

const EXIT_JS = path.join(__dirname, 'exit.js');
const tmp = (name) => fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), name)));
const env = { ...process.env, CLAUDE_CONFIG_DIR: tmp('exit-cfg-'), CREW_HOME: path.join(tmp('exit-home-'), '.crew'), CLAUDE_CODE_EXPERIMENTAL_AGENT_TEAMS: '1' };
const repo = tmp('exit-repo-');
execFileSync('git', ['-C', repo, 'init', '-q']);
const dir = path.join(repo, '.crew', 't1');
const id = '33333333-aaaa-4bbb-8ccc-000000000001';
const record = statePath(id, env);
const LEAD = { role: 'lead', task: 't1', cwd: repo, dir, mode: 'team' };
const APPROVED = 'Start: approved by the user\nBase commit: none\nUncommitted at start: clean\n';
fs.mkdirSync(dir, { recursive: true });
fs.writeFileSync(path.join(dir, 'plan.md'), APPROVED);
fs.mkdirSync(path.dirname(record), { recursive: true });
fs.writeFileSync(record, JSON.stringify(LEAD));
const run = (input) => spawnSync(process.execPath, [EXIT_JS], { input: JSON.stringify(input), encoding: 'utf8', env });

// Each sets a state, runs the callback and puts the first state back.
const withFile = (file, text, fn) => {
  const was = fs.existsSync(file) ? fs.readFileSync(file) : null;
  fs.writeFileSync(file, text);
  try {
    fn();
  } finally {
    if (was === null) fs.rmSync(file);
    else fs.writeFileSync(file, was);
  }
};
const withRecord = (rec, fn) => withFile(record, JSON.stringify({ ...LEAD, ...rec }), fn);
// What a closed task holds: built, passed by QA, cleaned up, closed by the lead.
const OK = '## Review 1 by lead\nVerdict: approved\n';
const CLOSED = {
  'plan.md': APPROVED,
  'impl-checklist.md': `- [x] a\n${OK}## Implementation done\n`,
  'test-checklist.md': `- [x] T1\n${OK}`,
  'qa-report.md': 'Verdict: pass\n',
  'cleanup-engineer.md': 'Cleaned: 2026-12-28 09:58 by engineer\n',
  'cleanup-qa.md': 'Cleaned: 2026-12-28 09:59 by qa\n',
  'done.md': 'Done: 2026-12-28 10:00 by the lead\n',
};
const closed = (d, fn) => {
  const was = Object.fromEntries(Object.keys(CLOSED).map((f) => [f, fs.existsSync(path.join(d, f)) ? fs.readFileSync(path.join(d, f)) : null]));
  for (const [f, text] of Object.entries(CLOSED)) fs.writeFileSync(path.join(d, f), text);
  try {
    assert.equal(stage(d).closed, true, 'the fixture is a closed task');
    fn();
  } finally {
    for (const [f, old] of Object.entries(was)) old === null ? fs.rmSync(path.join(d, f)) : fs.writeFileSync(path.join(d, f), old);
  }
};

test('a lead whose task is not finished sees how to bring the crew back', () => {
  const r = run({ hook_event_name: 'SessionEnd', session_id: id, cwd: repo, reason: 'prompt_input_exit' });
  assert.equal(r.status, 2);
  // The line break in front puts it on a row of its own, below Claude Code's label ("SessionEnd hook [...] failed:").
  assert.equal(r.stderr, `\nCrew task t1 is not finished. To bring the crew back: claude --resume ${id}, then type /crew:continue\n`);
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
