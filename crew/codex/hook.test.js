require('../hooks/test-tmp.js');
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs'),
  os = require('node:os'),
  path = require('node:path');
const { execFileSync, spawn, spawnSync } = require('node:child_process');
const { handle } = require('./hook');
const workerSettings = { fork_turns: 'none', model: 'gpt-6.2-sol', reasoning_effort: 'low' };

// The start needs a goal and a finish line (goal.js).
const PLAN = 'Start: not approved\nGoal: x\n\n## Done when\n- [x] 1. y\n';
function fixture(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'native-crew-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const cwd = path.join(root, 'repo'),
    env = { CODEX_HOME: path.join(root, 'profile'), HOME: root };
  fs.mkdirSync(env.CODEX_HOME);
  execFileSync('git', ['init', '-q', cwd]);
  const dir = path.join(cwd, '.crew-codex', 'example'),
    transcript_path = path.join(root, 'lead.jsonl');
  fs.writeFileSync(transcript_path, '');
  const event = (hook_event_name, extra = {}) =>
    handle({ session_id: 'lead1', cwd, transcript_path, hook_event_name, ...extra }, env)?.hookSpecificOutput || {};
  const prompt = (prompt, extra) => event('UserPromptSubmit', { prompt, ...extra }).additionalContext;
  const confirm = (text, extra = {}) => {
    const note = prompt(text, extra);
    const match = /exact question ("[^"]+")/.exec(note);
    assert.ok(match, note);
    const tool = { ...picker(JSON.parse(match[1])), ...extra };
    assert.notEqual(event('PreToolUse', tool).permissionDecision, 'deny');
    return event('PostToolUse', answer(tool)).additionalContext;
  };
  const pre = (tool_name, tool_input, extra) => event('PreToolUse', { tool_name, tool_input, ...extra }).permissionDecision;
  const patch = (body, extra) => pre('apply_patch', { command: '*** Begin Patch\n' + body + '\n*** End Patch' }, extra);
  const write = (name, content) => fs.writeFileSync(path.join(dir, name), content);
  const start = () => {
    prompt('$crew example');
    write('plan.md', PLAN);
    const tool = picker('Start Crew task example?');
    event('PreToolUse', tool);
    event('PostToolUse', answer(tool));
  };
  return { event, prompt, confirm, pre, patch, start, write, cwd, env, dir, root, transcript_path };
}
test('ordinary prompts stay inert and lead changes are confined to the task', (t) => {
  const { cwd, dir, prompt, patch } = fixture(t);
  assert.equal(prompt('read $crew docs'), undefined);
  assert.match(prompt('$crew:crew example'), /example/);
  assert.ok(fs.existsSync(dir));
  assert.equal(patch('*** Add File: .crew-codex/example/plan.md\n+Start: not approved'), undefined);
  for (const other of ['../outside', 'main.js', '.crew/example/plan.md', '.crew-codex/else/plan.md']) {
    assert.equal(patch('*** Update File: .crew-codex/example/plan.md\n*** Move to: ' + other + '\n@@\n-x\n+y'), 'deny');
    assert.equal(patch('*** Add File: .crew-codex/example/ok\n+x\n*** Delete File: ' + other), 'deny');
  }
  fs.symlinkSync(cwd, path.join(dir, 'link'));
  assert.equal(patch('*** Add File: .crew-codex/example/link/file\n+X'), 'deny');
  assert.equal(patch('not a patch'), 'deny');
});
test('a written approval is insufficient. Only the native lead selection unlocks named workers', (t) => {
  const { confirm, prompt, pre, write, dir, env } = fixture(t);
  prompt('$crew example');
  const spawn = (task_name) => pre('collaborationspawn_agent', { task_name, ...workerSettings });
  write('plan.md', 'Start: approved by the user\n');
  assert.equal(spawn('engineer_alex'), 'deny');
  write('plan.md', PLAN);
  confirm('approve start');
  assert.match(fs.readFileSync(path.join(dir, 'plan.md'), 'utf8'), /^Start: approved by the user/);
  assert.equal(spawn('engineer_ben'), 'deny');
  assert.equal(spawn('unrelated'), 'deny');
  assert.equal(spawn('engineer_alex'), undefined);
  // Codex refused that spawn and says nothing to the hook: the seat is still free. One that started is taken.
  assert.equal(spawn('engineer_alex'), undefined);
  assert.match(prompt('go on'), /Already assigned: none/);
  const file = path.join(env.CODEX_HOME, 'crew', 'lead1.json');
  const state = JSON.parse(fs.readFileSync(file));
  state.team.engineer_alex.id = 'kid';
  fs.writeFileSync(file, JSON.stringify(state));
  assert.equal(spawn('engineer_alex'), 'deny');
  assert.equal(pre('collaborationsend_message', { target: 'foreign' }), 'deny');
  assert.equal(pre('collaborationfollowup_task', { target: 'qa_quinn' }), 'deny');
});
test('only assigned child can work. Pause, reviews and retirement apply on subsequent calls', (t) => {
  const { root, prompt, pre, event, patch, start, write } = fixture(t);
  start();
  const child = { agent_id: 'kid1', transcript_path: path.join(root, 'child') };
  fs.writeFileSync(
    child.transcript_path,
    JSON.stringify({ type: 'session_meta', payload: { id: 'kid1', parent_thread_id: 'lead1', agent_path: '/root/engineer_alex' } }) + '\n',
  );
  assert.equal(pre('Bash', { command: 'pwd' }, child), 'deny');
  pre('spawn_agent', { task_name: 'engineer_alex', ...workerSettings });
  event('SubagentStart', child);
  assert.equal(pre('request_user_input', {}, child), 'deny');
  assert.equal(pre('collaborationsend_message', { target: 'else' }, child), 'deny');
  const edit = () => patch('*** Add File: product.txt\n+ok', child);
  assert.equal(edit(), 'deny');
  write('impl-checklist.md', '## Review 1 by lead\nVerdict: approved\n');
  assert.equal(edit(), undefined);
  prompt('$crew pause');
  assert.equal(edit(), 'deny');
  assert.equal(pre('Bash', { command: 'date' }, child), 'deny');
  assert.equal(pre('spawn_agent', { task_name: 'qa_quinn', ...workerSettings }), 'deny');
  prompt('$crew continue');
  assert.equal(edit(), undefined);
  assert.equal(pre('Bash', { command: 'date' }, { agent_id: 'other' }), 'deny');
});
test('closure requires a pass and cleanup, then only the next task may open', (t) => {
  const { prompt, patch, write, start } = fixture(t);
  start();
  const close = () => patch('*** Add File: .crew-codex/example/done.md\n+Done: now');
  assert.equal(close(), 'deny');
  write('impl-checklist.md', '## Review 1 by lead\nVerdict: approved\n## Implementation done\n');
  write('test-checklist.md', '## Review 1 by lead\nVerdict: approved\n');
  write('qa-report.md', 'Verdict: pass\n');
  assert.equal(close(), 'deny');
  for (const r of ['engineer', 'qa']) write('cleanup-' + r + '.md', 'Cleaned: now\n');
  assert.equal(close(), undefined);
  write('done.md', 'Done: now\n');
  assert.match(prompt('$crew new-task second'), /second/);
  assert.equal(close(), 'deny');
});
test('a second lead cannot take a live task, even from a linked checkout', (t) => {
  const { prompt, cwd, root } = fixture(t);
  execFileSync('git', [
    '-C',
    cwd,
    '-c',
    'user.name=test',
    '-c',
    'user.email=test@example.invalid',
    'commit',
    '--allow-empty',
    '-qm',
    'root',
  ]);
  const linked = path.join(root, 'linked');
  execFileSync('git', ['-C', cwd, 'worktree', 'add', '-q', '--detach', linked]);
  prompt('$crew example');
  assert.match(prompt('$crew continue example', { cwd: linked, session_id: 'other' }), /active/);
});
test('task roots cannot redirect into Claude or list its tasks', (t) => {
  const { cwd, prompt } = fixture(t);
  const old = path.join(cwd, '.crew');
  fs.mkdirSync(old);
  fs.mkdirSync(path.join(old, 'example'));
  assert.doesNotMatch(prompt('$crew continue'), /example/);
  fs.symlinkSync(old, path.join(cwd, '.crew-codex'));
  assert.match(prompt('$crew foreign'), /STOP/);
  assert.deepEqual(fs.readdirSync(old), ['example']);
});
test('a retired team cannot be revived by name after a completed task', (t) => {
  const { start, write, prompt, pre, root, event, transcript_path } = fixture(t);
  start();
  const child = { agent_id: 'old', transcript_path: path.join(root, 'child') };
  fs.writeFileSync(
    child.transcript_path,
    JSON.stringify({ type: 'session_meta', payload: { id: 'old', parent_thread_id: 'lead1', agent_path: '/root/engineer_alex' } }) + '\n',
  );
  pre('spawn_agent', { task_name: 'engineer_alex', ...workerSettings });
  event('SubagentStart', child);
  event('SubagentStop', child);
  write('impl-checklist.md', 'Verdict: approved\n## Implementation done\n');
  write('test-checklist.md', 'Verdict: approved\n');
  for (const r of ['engineer', 'qa']) write('cleanup-' + r + '.md', 'Cleaned: now\n');
  write('qa-report.md', 'Verdict: pass\n');
  write('cleanup-qa.md', 'Cleaned: now\n');
  write('done.md', 'Done: now\n');
  assert.match(prompt('$crew new-task second'), /STOP/);
  fs.writeFileSync(
    transcript_path,
    JSON.stringify({
      type: 'response_item',
      payload: {
        type: 'agent_message',
        author: '/root/engineer_alex',
        recipient: '/root',
        content: [{ text: 'Message Type: FINAL_ANSWER\nOK' }],
      },
    }) + '\n',
  );
  assert.match(prompt('$crew new-task second'), /second/);
  assert.equal(pre('followup_task', { target: 'engineer_alex' }), 'deny');
  assert.equal(pre('Bash', { command: 'pwd' }, child), 'deny');
});
test('a task with missing ownership evidence cannot be adopted silently', (t) => {
  const { prompt, cwd } = fixture(t);
  const suspect = path.join(cwd, '.crew-codex', 'example');
  fs.mkdirSync(suspect, { recursive: true });
  fs.writeFileSync(path.join(suspect, 'plan.md'), 'Start: approved by the user\n');
  assert.match(prompt('$crew continue example'), /STOP/);
});
test('the lead cannot grant itself cleanup through a mixed patch', (t) => {
  const { prompt, patch } = fixture(t);
  prompt('$crew example');
  assert.equal(patch('*** Add File: .crew-codex/example/x\n+ok\n*** Add File: .crew-codex/example/cleanup-qa.md\n+Cleaned: fake'), 'deny');
});
test('Codex activity and estimates use worker events without Claude transcripts', (t) => {
  const { start, dir, write, pre, root, event } = fixture(t);
  start();
  const child = { agent_id: 'eng', transcript_path: path.join(root, 'agent.jsonl') };
  fs.writeFileSync(
    child.transcript_path,
    JSON.stringify({ type: 'session_meta', payload: { id: 'eng', parent_thread_id: 'lead1', agent_path: '/root/engineer_alex' } }) + '\n',
  );
  pre('spawn_agent', { task_name: 'engineer_alex', ...workerSettings });
  event('SubagentStart', child);
  const st = require('../hooks/status');
  assert.equal(st.current(dir, null, {}).rows.find((x) => x.name === 'engineer-alex').state, 'working');
  write('impl-checklist.md', '- [x] parser\n');
  event('PostToolUse', {
    ...child,
    tool_name: 'apply_patch',
    tool_input: {
      command: '*** Begin Patch\n*** Update File: .crew-codex/example/impl-checklist.md\n@@\n-- [ ] parser\n+- [x] parser\n*** End Patch',
    },
  });
  event('SubagentStop', child);
  assert.equal(st.current(dir, null, {}).rows.find((x) => x.name === 'engineer-alex').state, 'idle');
  const data = JSON.parse(fs.readFileSync(path.join(dir, '.owner.json')));
  assert.equal(data.members[0].ticks[0].n, 1);
});
test('a pass without reviewed checklists cannot close a task or revive a closed team', (t) => {
  const { patch, start, write, pre, prompt } = fixture(t);
  start();
  write('qa-report.md', 'Verdict: pass\n');
  assert.equal(patch('*** Add File: .crew-codex/example/done.md\n+Done: now'), 'deny');
  write('done.md', 'Done: now\n');
  assert.equal(patch('*** Delete File: .crew-codex/example/done.md'), 'deny');
  assert.match(prompt('$crew new-task other'), /STOP/);
});
test('transfer stops source work and cannot silently adopt an incoming task', (t) => {
  const { start, write, prompt, pre, patch } = fixture(t);
  start();
  write('teleported.md', 'Teleported to remote\n');
  assert.match(prompt('$crew continue'), /STOP/);
  assert.equal(patch('*** Delete File: .crew-codex/example/teleported.md'), 'deny');
  assert.equal(pre('spawn_agent', { task_name: 'engineer_alex', ...workerSettings }), 'deny');
});
test('unrelated missing session events are inert', () => {
  assert.equal(handle({ hook_event_name: 'PreToolUse', tool_name: 'Bash' }), undefined);
});
test('user confirmation is required for remote import and start approval is separate', (t) => {
  const { confirm, dir, prompt, write, pre } = fixture(t);
  fs.mkdirSync(dir, { recursive: true });
  write('.incoming.json', '{"source":"host"}');
  // Approved on the other host before goals existed: it is not held here.
  write('plan.md', 'Start: approved by the user\n');
  write('paused.md', 'paused');
  assert.match(prompt('$crew continue example'), /STOP/);
  assert.match(confirm('$crew import example confirm'), /ACTIVE/);
  assert.equal(pre('spawn_agent', { task_name: 'engineer_alex', ...workerSettings }), 'deny');
  assert.match(confirm('approve start'), /Start approved/);
});
test('handoff requires explicit destination confirmation and rejects symlinks and mismatched code', (t) => {
  const { confirm, prompt, dir, start, cwd, root } = fixture(t);
  start();
  assert.match(prompt('$crew teleport build /tmp/project'), /confirm/);
  assert.match(confirm('$crew teleport build /tmp/project confirm'), /transfer.js/);
  const { snapshot, receive } = require('./transfer');
  fs.symlinkSync('/etc/hosts', path.join(dir, 'link.md'));
  assert.throws(() => snapshot(dir), /regular/);
  fs.unlinkSync(path.join(dir, 'link.md'));
  const files = snapshot(dir);
  assert.ok(!files['.owner.json']);
  const dest = path.join(fs.realpathSync.native(root), 'target');
  execFileSync('git', ['init', '-q', dest]);
  execFileSync('git', [
    '-C',
    dest,
    '-c',
    'user.name=test',
    '-c',
    'user.email=test@example.invalid',
    'commit',
    '--allow-empty',
    '-qm',
    'root',
  ]);
  const head = execFileSync('git', ['-C', dest, 'rev-parse', 'HEAD'], { encoding: 'utf8' }).trim();
  const data = { dest, head, files, task: 'example', source: 'local', attempt: require('node:crypto').randomUUID() };
  assert.throws(() => receive({ ...data, head: 'wrong' }), /checkout/);
  receive({ ...data, files: undefined });
  receive(data);
  assert.throws(() => receive({ ...data, files: undefined }), /exist/i);
  assert.throws(() => receive(data), /exist/i);
  assert.ok(fs.existsSync(path.join(dest, '.crew-codex/example/.incoming.json')));
});
test('closed task cleanup after rollover preserves Claude records and the next task', (t) => {
  const { confirm, cwd, dir, start, prompt, write } = fixture(t);
  const other = path.join(cwd, '.crew/example');
  fs.mkdirSync(other, { recursive: true });
  fs.writeFileSync(path.join(other, 'plan.md'), 'untouched');
  start();
  write('impl-checklist.md', 'Verdict: approved\n## Implementation done\n');
  write('test-checklist.md', 'Verdict: approved\n');
  write('qa-report.md', 'Verdict: pass\n');
  for (const r of ['engineer', 'qa']) write('cleanup-' + r + '.md', 'Cleaned: now\n');
  write('done.md', 'Done: now\n');
  assert.match(prompt('$crew new-task second'), /second/);
  assert.match(confirm('$crew cleanup example confirm'), /Deleted only/);
  assert.ok(!fs.existsSync(dir));
  assert.match(prompt('hello'), /second/);
  assert.equal(fs.readFileSync(path.join(other, 'plan.md'), 'utf8'), 'untouched');
});
test('workers cannot approve their own checklist or edit another seat', (t) => {
  const { start, pre, patch, root, event } = fixture(t);
  start();
  const child = { agent_id: 'eng', transcript_path: path.join(root, 'agent') };
  fs.writeFileSync(
    child.transcript_path,
    JSON.stringify({ payload: { id: 'eng', parent_thread_id: 'lead1', agent_path: '/root/engineer_alex' } }),
  );
  pre('spawn_agent', { task_name: 'engineer_alex', ...workerSettings });
  event('SubagentStart', child);
  for (const [file, body] of [
    ['test-checklist.md', 'test'],
    ['impl-checklist.md', 'Verdict: approved'],
  ])
    assert.equal(patch('*** Add File: .crew-codex/example/' + file + '\n+' + body, child), 'deny');
});
test('estimate output cannot overwrite a linked Claude file', (t) => {
  const { start, prompt, cwd, dir } = fixture(t);
  start();
  const other = path.join(cwd, '.crew/example');
  fs.mkdirSync(other, { recursive: true });
  const file = path.join(other, 'plan.md');
  fs.writeFileSync(file, 'preserved');
  fs.symlinkSync(file, path.join(dir, 'estimate.md'));
  prompt('$crew estimation report');
  assert.equal(fs.readFileSync(file, 'utf8'), 'preserved');
});
test('a live owner in a different process blocks same-id resume', (t) => {
  const { start, dir, event } = fixture(t);
  start();
  const file = path.join(dir, '.owner.json');
  const data = JSON.parse(fs.readFileSync(file));
  data.pid = process.pid;
  fs.writeFileSync(file, JSON.stringify(data));
  assert.match(event('SessionStart').additionalContext, /STOP/);
});
test('2.2.0: a lead that resumes its own session after the host went down is not stopped by its old owner record', (t) => {
  const { start, dir, event } = fixture(t);
  start();
  const file = path.join(dir, '.owner.json');
  const data = JSON.parse(fs.readFileSync(file));
  const other = spawn(process.execPath, ['-e', 'setInterval(() => {}, 1000)'], { stdio: 'ignore' });
  t.after(() => other.kill('SIGKILL'));
  data.pid = other.pid;
  fs.writeFileSync(file, JSON.stringify(data));
  // The record was last written an hour before the program that now has its number started.
  const hourAgo = new Date(Date.now() - 3600e3);
  fs.utimesSync(file, hourAgo, hourAgo);
  assert.doesNotMatch(JSON.stringify(event('SessionStart') || ''), /STOP|Another lead may still be active/);
});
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
// Codex kills a hook at its time limit, wherever it is. Seen on a loaded host: one died holding the lock, the next
// one 133 ms into clearing it, and from then on every hook answered "Crew is busy".
const lockOf = (cwd) => path.join(path.dirname(cwd), 'profile', 'crew', '.lock');
const deadPid = () => spawnSync(process.execPath, ['-e', '']).pid;
const aged = (file) => {
  const hourAgo = new Date(Date.now() - 3600e3);
  fs.utimesSync(file, hourAgo, hourAgo);
};
test("2.2.1: the marker of a hook that was killed while it cleared a dead holder's lock does not lock the others out", (t) => {
  const { start, prompt, cwd } = fixture(t);
  start();
  const lock = lockOf(cwd),
    pid = deadPid();
  fs.writeFileSync(lock, String(pid));
  fs.mkdirSync(lock + '.' + pid);
  aged(lock);
  aged(lock + '.' + pid);
  assert.doesNotMatch(String(prompt('where are we?')), /Crew is busy/);
  assert.equal(fs.existsSync(lock), false);
  assert.equal(fs.existsSync(lock + '.' + pid), false);
});
test("2.2.1: a marker that was just made is its claimer's, and the others wait", (t) => {
  const { start, prompt, cwd } = fixture(t);
  start();
  const lock = lockOf(cwd),
    pid = deadPid();
  fs.writeFileSync(lock, String(pid));
  aged(lock);
  fs.mkdirSync(lock + '.' + pid);
  assert.match(String(prompt('where are we?')), /Crew is busy/);
  assert.equal(fs.readFileSync(lock, 'utf8'), String(pid));
  assert.equal(fs.existsSync(lock + '.' + pid), true);
});
test('2.2.1: a lock that its writer left empty is waited for while it is new, and taken over once it is old', (t) => {
  const { start, prompt, cwd } = fixture(t);
  start();
  const lock = lockOf(cwd);
  fs.writeFileSync(lock, '');
  assert.match(String(prompt('where are we?')), /Crew is busy/);
  assert.equal(fs.existsSync(lock), true);
  aged(lock);
  assert.doesNotMatch(String(prompt('where are we?')), /CREW STOP/);
  assert.equal(fs.existsSync(lock), false);
});
// A `ps` of the test's own, found before the real one.
const fakePs = (t, root, body) => {
  const bin = path.join(root, 'bin'),
    PATH = process.env.PATH;
  fs.mkdirSync(bin);
  fs.writeFileSync(path.join(bin, 'ps'), '#!/bin/sh\n' + body + '\n', { mode: 0o755 });
  process.env.PATH = bin + path.delimiter + PATH;
  t.after(() => (process.env.PATH = PATH));
};
const holder = (t) => {
  const other = spawn(process.execPath, ['-e', 'setInterval(() => {}, 1000)'], { stdio: 'ignore' });
  t.after(() => other.kill('SIGKILL'));
  return other.pid;
};
test('2.2.1: an old lock whose holder still runs stays when ps gives no answer', (t) => {
  const { start, prompt, cwd, root } = fixture(t);
  start();
  const lock = lockOf(cwd),
    pid = holder(t);
  fs.writeFileSync(lock, String(pid));
  aged(lock);
  fakePs(t, root, 'exit 1');
  assert.match(String(prompt('where are we?')), /Crew is busy/);
  assert.equal(fs.readFileSync(lock, 'utf8'), String(pid));
});
test('2.2.1: a lock that was just taken is waited for without a ps process, which is slow to start on a loaded host', (t) => {
  const { start, prompt, cwd, root } = fixture(t);
  start();
  const lock = lockOf(cwd),
    pid = holder(t),
    asked = path.join(root, 'ps-was-asked');
  fs.writeFileSync(lock, String(pid));
  fakePs(t, root, `echo asked >> '${asked}'; exit 1`);
  assert.match(String(prompt('where are we?')), /Crew is busy/);
  assert.equal(fs.existsSync(asked), false);
  assert.equal(fs.readFileSync(lock, 'utf8'), String(pid));
});
test('2.2.1: a marker that holds something is not removed', (t) => {
  const { start, prompt, cwd } = fixture(t);
  start();
  const lock = lockOf(cwd),
    pid = deadPid();
  fs.writeFileSync(lock, String(pid));
  fs.mkdirSync(lock + '.' + pid);
  fs.writeFileSync(path.join(lock + '.' + pid, 'note'), 'not of Crew');
  aged(lock);
  aged(lock + '.' + pid);
  assert.match(String(prompt('where are we?')), /CREW STOP: ENOTEMPTY/);
  assert.equal(fs.readFileSync(path.join(lock + '.' + pid, 'note'), 'utf8'), 'not of Crew');
});
test('2.2.1: what a killed hook left counts as left over only after every hook time limit has passed', () => {
  const limits = (JSON.stringify(require('./hooks.json')).match(/"timeout":\d+/g) || []).map((m) => Number(m.split(':')[1]));
  // On a loaded host a hook took seconds to start, and at 10 s most were stopped: a stopped hook checks nothing.
  assert.deepEqual(limits, Array(6).fill(30));
  assert.ok(require('./store').STALE > Math.max(...limits) * 1000);
});
test('a failed native dispatch allows retry after confirmed failure', (t) => {
  const { pre, event, start } = fixture(t);
  start();
  const tool_name = 'collaborationspawn_agent',
    tool_input = { task_name: 'engineer_alex', ...workerSettings };
  assert.equal(pre(tool_name, tool_input), undefined);
  event('PostToolUse', { tool_name, tool_input, tool_response: { error: 'thread limit reached' } });
  assert.equal(pre(tool_name, tool_input), undefined);
});
test('Tess requires her own reviewed test checklist', (t) => {
  const { pre, event, patch, write, start, root } = fixture(t);
  start();
  write('plan.md', 'Start: approved by the user\nQA: qa-tess\n');
  const child = { agent_id: 'tess', transcript_path: path.join(root, 'tess') };
  fs.writeFileSync(
    child.transcript_path,
    JSON.stringify({ payload: { id: 'tess', parent_thread_id: 'lead1', agent_path: '/root/qa_tess' } }),
  );
  assert.equal(pre('spawn_agent', { task_name: 'qa_tess', ...workerSettings }), undefined);
  event('SubagentStart', child);
  write('test-checklist.md', 'Verdict: approved\n');
  write('test-checklist-qa-tess.md', 'Verdict: rejected\n');
  assert.equal(patch('*** Add File: test.js\n+x', child), 'deny');
  write('test-checklist-qa-tess.md', 'Verdict: approved\n');
  assert.equal(patch('*** Add File: test.js\n+x', child), undefined);
});
test('new lead still confirms generated task names', (t) => {
  const { prompt, cwd } = fixture(t);
  prompt('$crew improve performance on startup');
  const root = path.join(cwd, '.crew-codex');
  const name = fs.readdirSync(root).find((n) => !n.startsWith('.'));
  const file = path.join(root, name, '.owner.json'),
    data = JSON.parse(fs.readFileSync(file));
  data.pid = 99999999;
  fs.writeFileSync(file, JSON.stringify(data));
  assert.match(prompt('$crew continue ' + name, { session_id: 'fresh' }), /Name this Crew task/);
});
test('explicit restart releases the task even when both leads share an app server', (t) => {
  const { confirm, start, prompt, pre } = fixture(t);
  start();
  assert.match(confirm('$crew restart'), /Restart/);
  assert.match(prompt('$crew continue example', { session_id: 'new' }), /Start approved/);
  assert.equal(pre('spawn_agent', { task_name: 'engineer_alex', ...workerSettings }), 'deny');
});
test('handoff includes nested binary evidence and refuses linked evidence', (t) => {
  const { start, dir } = fixture(t);
  start();
  const { snapshot } = require('./transfer');
  const nested = path.join(dir, 'evidence', 'run 1');
  fs.mkdirSync(nested, { recursive: true });
  const bytes = Buffer.from([0, 255, 32, 66]);
  fs.writeFileSync(path.join(nested, 'screen.png'), bytes);
  assert.equal(snapshot(dir)['evidence/run 1/screen.png'].bytes, bytes.toString('base64'));
  fs.symlinkSync(dir, path.join(nested, 'redirect'));
  assert.throws(() => snapshot(dir), /regular/);
});
test('2.0.0 packages keep distinct hook and skill entry points', () => {
  const codex = require('../.codex-plugin/plugin.json');
  const claude = require('../.claude-plugin/plugin.json');
  assert.equal(codex.version, '2.3.2');
  assert.equal(claude.version, codex.version);
  assert.equal(codex.skills, './codex/skills/');
  assert.equal(codex.hooks, './codex/hooks.json');
  const commands = (data) =>
    Object.values(data.hooks).flatMap((event) => event.flatMap((group) => group.hooks.map((hook) => hook.command)));
  const native = commands(require('./hooks.json'));
  assert.equal(native.length, 6);
  for (const command of native) assert.equal(command, 'node "${PLUGIN_ROOT}/codex/hook.js"');
  for (const command of commands(require('../hooks/hooks.json'))) assert.match(command, /CLAUDE_PLUGIN_ROOT/);
});
test('fallback survives resume and cleanup leaves same-named Claude tasks intact', (t) => {
  const { confirm, cwd, env, dir, start, write, prompt, event } = fixture(t);
  for (const name of ['example', 'codex']) {
    const other = path.join(cwd, '.crew', name);
    fs.mkdirSync(other, { recursive: true });
    fs.writeFileSync(path.join(other, 'plan.md'), name);
  }
  start();
  write('impl-checklist.md', 'Verdict: approved\n## Implementation done\n');
  write('test-checklist.md', 'Verdict: approved\n');
  write('qa-report.md', 'Verdict: pass\n');
  for (const role of ['engineer', 'qa']) write('cleanup-' + role + '.md', 'Cleaned: now\n');
  write('done.md', 'Done: now\n');
  const file = path.join(env.CODEX_HOME, 'crew', 'lead1.json');
  const state = JSON.parse(fs.readFileSync(file));
  const id = require('node:crypto').createHash('sha256').update(state.repo).digest('hex');
  const backup = path.join(env.CODEX_HOME, 'crew', 'fallback', id);
  fs.mkdirSync(backup, { recursive: true });
  state.dir = path.join(backup, state.task);
  fs.renameSync(dir, state.dir);
  fs.writeFileSync(file, JSON.stringify(state));
  assert.match(event('SessionStart', { source: 'compact' }).additionalContext, /Closed/);
  assert.match(confirm('$crew cleanup example confirm'), /Deleted only/);
  assert.ok(!fs.existsSync(state.dir));
  for (const name of ['example', 'codex']) assert.equal(fs.readFileSync(path.join(cwd, '.crew', name, 'plan.md'), 'utf8'), name);
});

function completeTask({ write }) {
  write('impl-checklist.md', 'Verdict: approved\n## Implementation done\n');
  write('test-checklist.md', 'Verdict: approved\n');
  write('qa-report.md', 'Verdict: pass\n');
  for (const role of ['engineer', 'qa']) write('cleanup-' + role + '.md', 'Cleaned: now\n');
  write('done.md', 'Done: now\n');
}

for (const scenario of ['cancelled spawn', 'interrupted turn', 'compacted transcript']) {
  test('confirmed restart revokes old workers after ' + scenario, (t) => {
    const { confirm, start, pre, prompt, event, root, transcript_path } = fixture(t);
    start();
    const spawn = { task_name: 'engineer_alex', ...workerSettings };
    pre('spawn_agent', spawn);
    const child = { agent_id: 'old', transcript_path: path.join(root, 'child') };
    if (scenario !== 'cancelled spawn') {
      fs.writeFileSync(
        child.transcript_path,
        JSON.stringify({ payload: { id: 'old', parent_thread_id: 'lead1', agent_path: '/root/engineer_alex' } }),
      );
      event('SubagentStart', child);
      if (scenario === 'interrupted turn') pre('interrupt_agent', { target: 'engineer_alex' });
      event('SubagentStop', child);
      if (scenario === 'interrupted turn') {
        assert.equal(pre('followup_task', { target: 'engineer_alex', message: 'continue' }), undefined);
        event('SubagentStop', child);
        fs.writeFileSync(transcript_path, finalReply);
      } else event('SessionStart', { source: 'compact' });
    }
    assert.match(prompt('$crew restart'), /request_user_input.*engineer-alex/);
    assert.match(prompt('$crew restart other confirm'), /STOP/);
    assert.match(confirm('$crew restart example confirm'), /released.*engineer-alex/i);
    assert.equal(pre('Bash', {}, child), 'deny');
    assert.match(prompt('$crew continue example', { session_id: 'fresh' }), /Start approved/);
    assert.equal(pre('spawn_agent', spawn, { session_id: 'fresh' }), undefined);
    assert.equal(pre('Bash', {}, child), 'deny');
  });
}
const finalReply =
  JSON.stringify({
    type: 'response_item',
    payload: {
      type: 'agent_message',
      recipient: '/root',
      author: '/root/engineer_alex',
      content: [{ text: 'Message Type: FINAL_ANSWER\nSECOND' }],
    },
  }) + '\n';
test('truncated transcript tail preserves complete receipts', () => {
  const { settled } = require('./guards');
  const team = { engineer_alex: { id: 'one', pending: 1, active: false } };
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'receipt-'));
  try {
    const file = path.join(root, 'lead');
    fs.writeFileSync(file, finalReply + '{"type":');
    assert.equal(settled({ team }, file), true);
  } finally {
    fs.rmSync(root, { recursive: true });
  }
});
test('missing task frees the lead without granting a stale worker tools', (t) => {
  const { start, dir, prompt, pre } = fixture(t);
  start();
  fs.rmSync(dir, { recursive: true });
  assert.equal(pre('Bash', {}), undefined);
  assert.equal(pre('Bash', {}, { agent_id: 'old' }), 'deny');
  assert.match(prompt('$crew doctor'), /doctor/);
  assert.match(prompt('$crew fresh'), /ACTIVE/);
});
test('closed task can be cleaned from another session and changes use new-task', (t) => {
  const f = fixture(t);
  f.start();
  completeTask(f);
  f.event('PostToolUse', { tool_name: 'apply_patch' });
  assert.match(f.prompt('$crew cleanup'), /request_user_input/);
  assert.equal(f.patch('*** Update File: .crew-codex/example/plan.md\n@@\n+## Change 1'), 'deny');
  assert.match(f.prompt('$crew continue example', { session_id: 'other' }), /closed/i);
  assert.match(f.confirm('$crew cleanup example confirm', { session_id: 'other' }), /Deleted only/);
  assert.equal(f.pre('Bash', {}), undefined);
});
test('after restart only an explicit missing-worker record substitutes for cleanup', (t) => {
  const f = fixture(t);
  f.start();
  f.write('impl-checklist.md', 'Verdict: approved\n## Implementation done\n');
  f.write('test-checklist.md', 'Verdict: approved\n');
  f.write('qa-report.md', 'Verdict: pass\n');
  f.confirm('$crew restart');
  const fresh = { session_id: 'other' };
  f.prompt('$crew continue example', fresh);
  const add = '*** Add File: .crew-codex/example/cleanup-engineer.md\n+Cleaned: ';
  assert.equal(f.patch(add + 'fake', fresh), 'deny');
  assert.equal(f.patch(add + '2026-12-19 12:00 by the lead: not cleaned, engineer-alex is gone', fresh), undefined);
});

for (const failure of ['before delivery', 'lost acknowledgement', 'unreachable']) {
  test('transfer recovery: ' + failure, (t) => {
    const { confirm, cwd, dir, env, start, prompt, pre, root } = fixture(t);
    start();
    execFileSync('git', [
      '-C',
      cwd,
      '-c',
      'user.name=test',
      '-c',
      'user.email=test@example.invalid',
      'commit',
      '--allow-empty',
      '-qm',
      'root',
    ]);
    const dest = path.join(fs.realpathSync.native(root), 'destination');
    execFileSync('git', ['clone', '-q', cwd, dest]);
    const command = '$crew teleport build ' + dest + ' confirm';
    assert.match(confirm(command), /transfer.js/);
    const { transfer, receive } = require('./transfer');
    let failed = false;
    const send = (host, script, input) => {
      assert.equal(fs.existsSync(path.join(env.CODEX_HOME, 'crew', '.lock')), false);
      const data = JSON.parse(input);
      delete data.version;
      if (data.files && !failed) {
        failed = true;
        if (failure === 'lost acknowledgement') receive(data);
        return { ok: false, err: 'connection reset' };
      }
      if (failed && failure === 'unreachable') return { ok: false, err: 'offline' };
      try {
        receive(data);
        return { ok: true, out: 'READY' };
      } catch (e) {
        return { ok: false, err: e.message };
      }
    };
    assert.throws(() => transfer('lead1', env, send), /connection reset/);
    const marker = path.join(dir, 'teleported.md');
    if (failure === 'before delivery') {
      assert.ok(!fs.existsSync(marker));
      assert.match(confirm(command), /transfer.js/);
      transfer('lead1', env, send);
      assert.ok(fs.existsSync(path.join(dest, '.crew-codex/example/.incoming.json')));
      assert.match(prompt('$crew teleport cancel example confirm'), /STOP/);
    } else {
      assert.ok(fs.existsSync(marker));
      assert.equal(pre('Bash', {}), 'deny');
      assert.match(prompt('$crew teleport cancel'), /confirm/);
      assert.match(prompt('$crew teleport cancel other confirm'), /STOP/);
      if (failure === 'unreachable') {
        assert.match(confirm('$crew teleport cancel example confirm'), /paused/);
        assert.match(prompt('$crew continue'), /Start approved/);
      }
    }
  });
}
test('confirmed restart after closure directs the user to cleanup or a new task', (t) => {
  const f = fixture(t);
  f.start();
  f.pre('spawn_agent', { task_name: 'engineer_alex', ...workerSettings });
  completeTask(f);
  assert.match(f.confirm('$crew restart example confirm'), /cleanup example/);
  assert.match(f.confirm('$crew cleanup example confirm', { session_id: 'other' }), /Deleted only/);
});
test('withdrawn transfer cannot publish even when the copy arrives late', (t) => {
  const { root, cwd, dir, start } = fixture(t);
  start();
  execFileSync('git', [
    '-C',
    cwd,
    '-c',
    'user.name=test',
    '-c',
    'user.email=test@example.invalid',
    'commit',
    '--allow-empty',
    '-qm',
    'root',
  ]);
  const dest = path.join(fs.realpathSync.native(root), 'target');
  execFileSync('git', ['clone', '-q', cwd, dest]);
  const head = execFileSync('git', ['-C', cwd, 'rev-parse', 'HEAD'], { encoding: 'utf8' }).trim();
  const { snapshot, receive } = require('./transfer');
  const request = { dest, head, task: 'example', source: 'source', attempt: require('node:crypto').randomUUID() };
  receive(request);
  receive({ ...request, withdraw: true });
  assert.throws(() => receive({ ...request, files: snapshot(dir) }), /ENOENT/);
  assert.equal(fs.existsSync(path.join(dest, '.crew-codex/example')), false);
});

function picker(question, id = 'call1') {
  return {
    tool_name: 'request_user_input',
    tool_use_id: id,
    tool_input: { questions: [{ id: 'crew_confirm', header: 'Crew', question, options: [{ label: 'Hold' }, { label: 'Confirm' }] }] },
  };
}
const answer = (tool, choice = 'Confirm') => ({
  ...tool,
  tool_response: JSON.stringify({ answers: { crew_confirm: { answers: [choice] } } }),
});
test('typed approval, worker responses, replays and a changed plan cannot authorize start', (t) => {
  const { prompt, write, event, pre } = fixture(t);
  prompt('$crew example');
  write('plan.md', PLAN);
  assert.match(prompt('approve start'), /request_user_input/);
  const spawn = () => pre('spawn_agent', { task_name: 'engineer_alex', ...workerSettings });
  const tool = picker('Start Crew task example?');
  assert.equal(spawn(), 'deny');
  event('PostToolUse', answer(tool));
  assert.equal(spawn(), 'deny');
  event('PreToolUse', tool);
  event('PostToolUse', { ...answer(tool), agent_id: 'other' });
  assert.equal(spawn(), 'deny');
  event('PostToolUse', answer(tool, 'Hold'));
  event('PostToolUse', answer(tool));
  assert.equal(spawn(), 'deny');
  event('PreToolUse', tool);
  write('plan.md', PLAN + '# revised');
  event('PostToolUse', answer(tool));
  assert.equal(spawn(), 'deny');
  event('PreToolUse', tool);
  event('PostToolUse', answer(tool));
  assert.equal(spawn(), undefined);
});
test('cleanup requires a matching native confirmation even in a new session', (t) => {
  const f = fixture(t);
  f.start();
  completeTask(f);
  f.event('PostToolUse', { tool_name: 'apply_patch' });
  const session = { session_id: 'other' };
  assert.match(f.prompt('$crew cleanup example confirm', session), /request_user_input/);
  assert.ok(fs.existsSync(f.dir));
  const tool = { ...picker('Delete Crew task example and its evidence?'), ...session };
  f.event('PreToolUse', tool);
  f.event('PostToolUse', answer(tool, 'Hold'));
  assert.ok(fs.existsSync(f.dir));
  f.prompt('$crew cleanup example', session);
  f.event('PreToolUse', tool);
  f.event('PostToolUse', answer(tool));
  assert.ok(!fs.existsSync(f.dir));
});
for (const choice of ['Hold', 'Confirm']) {
  test('Default mode waits for a matching async picker reply: ' + choice, (t) => {
    const { prompt, write, event, pre } = fixture(t);
    prompt('$crew example');
    write('plan.md', PLAN);
    const title = 'Start Crew task example?';
    const tool = {
      tool_name: 'request_user_input_async',
      tool_use_id: 'call_async',
      turn_id: 'current',
      tool_input: { questions: [{ title, options: ['Hold', 'Confirm'] }] },
    };
    const spawn = () => pre('spawn_agent', { task_name: 'engineer_alex', ...workerSettings });
    assert.equal(event('PreToolUse', tool).permissionDecision, undefined);
    event('PostToolUse', { ...tool, tool_response: '{"accepted":true}' });
    assert.equal(spawn(), 'deny');
    const reply = (call, answer, turn_id = 'current') =>
      prompt(
        '<send_user_message_question_reply>\n' +
          JSON.stringify([{ question: title, questionItemId: JSON.stringify([tool.tool_name, call, 0]), answer }]) +
          '\n</send_user_message_question_reply>',
        { turn_id },
      );
    reply('different', 'Confirm');
    reply('call_async', 'Confirm', 'wrong');
    assert.equal(spawn(), 'deny');
    reply('call_async', choice);
    if (choice === 'Hold') reply('call_async', 'Confirm');
    assert.equal(spawn(), choice === 'Hold' ? 'deny' : undefined);
  });
}
test('lead can confirm a proposed name in the picker without a typed command', (t) => {
  const { prompt, event, dir } = fixture(t);
  prompt('$crew improve performance on startup');
  const tool = picker('Name this Crew task example?');
  assert.equal(event('PreToolUse', tool).permissionDecision, undefined);
  event('PostToolUse', answer(tool));
  assert.ok(fs.existsSync(dir));
});
test('a stale question cannot authorize cleanup in another checkout', (t) => {
  const f = fixture(t);
  f.start();
  completeTask(f);
  f.event('PostToolUse', { tool_name: 'apply_patch' });
  const other = fixture(t);
  other.start();
  completeTask(other);
  other.event('PostToolUse', { tool_name: 'apply_patch' });
  const session = { session_id: 'other' };
  f.prompt('$crew cleanup example', session);
  const tool = { ...picker('Delete Crew task example and its evidence?'), ...session, cwd: other.cwd };
  f.event('PreToolUse', tool);
  f.event('PostToolUse', answer(tool));
  assert.ok(fs.existsSync(f.dir) && fs.existsSync(other.dir));
});

test('without a choice every Codex seat requires explicit Sol low, whatever the lead runs on', (t) => {
  const { start, write, prompt, pre } = fixture(t);
  start();
  const lead = { model: 'gpt-6.3-astra' };
  write('plan.md', 'Start: approved by the user\nEngineer: engineer-ben\nEngineer: engineer-cara\nEngineer: engineer-dan\nEngineer: engineer-emma\nQA: qa-tess\n');
  const spawn = (args) => pre('collaborationspawn_agent', { task_name: 'engineer_alex', ...args }, lead);
  assert.equal(spawn({ fork_turns: 'none' }), 'deny');
  assert.equal(spawn({ ...workerSettings, model: lead.model }), 'deny');
  assert.equal(spawn({ ...workerSettings, reasoning_effort: 'medium' }), 'deny');
  assert.equal(spawn({ ...workerSettings, reasoning_effort: undefined }), 'deny');
  assert.equal(spawn({ ...workerSettings, fork_turns: 'all' }), 'deny');
  assert.match(prompt('status', lead), /gpt-6\.2-sol.*low/);
  for (const task_name of ['engineer_alex', 'engineer_ben', 'engineer_cara', 'engineer_dan', 'engineer_emma', 'qa_quinn', 'qa_tess']) {
    assert.equal(spawn({ task_name, ...workerSettings }), undefined);
  }
  assert.equal(pre('Bash', { command: 'pwd' }, lead), undefined);
});

test('the plan\'s Teammates line decides the model and effort of Codex workers', (t) => {
  const { start, write, prompt, pre, env } = fixture(t);
  start();
  const plan = (line) => write('plan.md', 'Start: approved by the user\n' + line + '\nEngineer: engineer-ben\n');
  const spawn = (task_name, model, reasoning_effort) => pre('collaborationspawn_agent', { task_name, fork_turns: 'none', model, reasoning_effort });
  plan('Teammates: engineer gpt-6.3-astra high, qa gpt-6.2-sol medium');
  assert.match(prompt('status'), /Set model "gpt-6\.3-astra" and reasoning_effort "high" for engineer-alex, .*engineer-ben, model "gpt-6\.2-sol" and reasoning_effort "medium" for qa-quinn\./);
  assert.equal(spawn('engineer_alex', 'gpt-6.2-sol', 'low'), 'deny');
  assert.equal(spawn('engineer_alex', 'gpt-6.3-astra', 'high'), undefined);
  assert.equal(spawn('qa_quinn', 'gpt-6.2-sol', 'medium'), undefined);
  // Changed later: who runs goes on with what it has, the next spawn takes the new one.
  const file = path.join(env.CODEX_HOME, 'crew', 'lead1.json');
  const state = JSON.parse(fs.readFileSync(file));
  Object.assign(state.team.engineer_alex, { id: 'kid', active: false });
  fs.writeFileSync(file, JSON.stringify(state));
  plan('Teammates: gpt-6.3-astra low');
  assert.match(prompt('status'), /Set model "gpt-6\.3-astra" and reasoning_effort "low" for every Crew teammate\./);
  assert.equal(pre('followup_task', { target: 'kid', message: 'build' }), undefined);
  assert.equal(spawn('engineer_ben', 'gpt-6.3-astra', 'high'), 'deny');
  // A choice made for Claude Code, or half a line, is asked about again. It is never the default in silence.
  for (const line of ['opus high', 'not chosen', 'to decide', 'engineer opus', 'qa tess', 'gpt-6.2-sol low now', 'none', '']) {
    plan('Teammates: ' + line);
    assert.match(prompt('status'), /cannot be used in Codex\. Before any spawn ask the user once/);
    assert.equal(spawn('engineer_ben', 'gpt-6.2-sol', 'low'), 'deny');
  }
  // Half a choice: the default fills the rest.
  for (const [line, model, effort] of [['gpt-6.3-astra', 'gpt-6.3-astra', 'low'], ['high', 'gpt-6.2-sol', 'high'], ['engineer high', 'gpt-6.2-sol', 'high'], ['default', 'gpt-6.2-sol', 'low']]) {
    plan('Teammates: ' + line);
    assert.equal(spawn('engineer_ben', model, effort), undefined, line);
  }
  plan('');
  assert.equal(spawn('engineer_ben', 'gpt-6.2-sol', 'low'), undefined);
  prompt('$crew pause');
  assert.doesNotMatch(prompt('status'), /Set model/, 'nothing to spawn while paused');
});

test('the lead is told to settle the model only while the plan does not say it', (t) => {
  const { prompt, write } = fixture(t);
  prompt('$crew example');
  write('plan.md', PLAN);
  assert.match(prompt('go on'), /settle the teammates' model and effort with the user/);
  write('plan.md', PLAN.replace('\n', '\nTeammates: default\n'));
  assert.doesNotMatch(prompt('go on'), /settle the teammates/);
});

test('pre-upgrade workers can be interrupted but cannot receive new assignments', (t) => {
  const { start, env, pre } = fixture(t);
  start();
  const file = path.join(env.CODEX_HOME, 'crew', 'lead1.json');
  const state = JSON.parse(fs.readFileSync(file));
  state.team.engineer_alex = { id: 'old', name: 'engineer-alex', active: false, pending: 1 };
  fs.writeFileSync(file, JSON.stringify(state));
  assert.equal(pre('followup_task', { target: 'old', message: 'build' }), 'deny');
  assert.equal(pre('Bash', { command: 'pwd' }, { agent_id: 'old' }), 'deny');
  assert.equal(pre('interrupt_agent', { target: 'old' }), undefined);
});

test('1.5.0: the start needs a goal and a finish line, and the close needs every item of it', (t) => {
  const { prompt, event, patch, write, dir } = fixture(t);
  prompt('$crew example');
  write('plan.md', 'Start: not approved\n');
  const read = () => fs.readFileSync(path.join(dir, 'plan.md'), 'utf8');
  const tool = picker('Start Crew task example?');
  const asked = event('PreToolUse', tool);
  assert.equal(asked.permissionDecision, 'deny');
  assert.match(asked.permissionDecisionReason, /no "Goal:" line and no "## Done when" items/);
  event('PostToolUse', answer(tool));
  assert.match(read(), /^Start: not approved/);
  write('plan.md', PLAN.replace('[x]', '[ ]').replace('not approved', 'approved by the user'));
  assert.equal(patch('*** Add File: .crew-codex/example/done.md\n+Done: now'), 'deny');
});

test('1.5.0: Codex holds a change to the goal, shows the progress and names the Later list', (t) => {
  const { prompt, confirm, patch, write, start } = fixture(t);
  prompt('$crew example');
  write('plan.md', 'Start: not approved\n');
  // Typed on a plan without a goal: told at once, and the next try works.
  assert.match(prompt('approve start'), /no "Goal:" line/);
  write('plan.md', PLAN.replace('[x]', '[ ]'));
  assert.match(confirm('approve start'), /Start approved/);
  const change = (line) => patch(`*** Update File: .crew-codex/example/plan.md\n@@\n+## Change 1 (user, today): theme\n+${line}\n+dark`);
  assert.equal(change('QA: needed'), 'deny');
  assert.equal(change('For: 7'), 'deny');
  assert.equal(change('For: 1'), undefined);
  assert.equal(change('- [ ] 2. A dark theme\n+For: 2'), undefined, 'with its new item in the same patch');
  write('later.md', '- icons\n');
  assert.match(prompt('$crew status'), /Goal   x\nDone   0 of 1\nLeft   ☐ y\nWork   0 of 1 done\n[\s\S]*Later  1 idea/);
});
test('the doctor says what the notes of the task weigh and what each role reads of them', (t) => {
  const { prompt } = fixture(t);
  assert.doesNotMatch(prompt('$crew doctor'), /Notes: /);
  prompt('$crew example');
  assert.match(prompt('$crew doctor'), / Task example\. Notes: .* in the task folder\. Each role reads its brief instead of them: lead \d+ KB, engineer-alex \d+ KB, qa-quinn \d+ KB\./);
});
test('the brief command of the note prints the page for the lead and for each worker under its native name', (t) => {
  const { prompt, write, dir } = fixture(t);
  const note = prompt('$crew example');
  const [, command] = /^Brief command: (.+) <lead, or a name below>$/m.exec(note);
  const names = /^Native names: (.+)$/m.exec(note)[1].split(', ').map((pair) => pair.split(' = ')[1]);
  assert.ok(names.includes('engineer_alex') && names.includes('qa_quinn'), names.join());
  const run = (who) => execFileSync('sh', ['-c', command + ' ' + who], { encoding: 'utf8' });
  assert.match(run('lead'), /no plan\.md yet/);
  write('plan.md', PLAN);
  assert.match(run('lead'), /^# Brief for lead on task example/);
  for (const name of [...names, 'engineer_alex_2']) assert.match(run(name), new RegExp('^# Brief for ' + name.split('_')[0] + ' on task example'));
  assert.ok(run('engineer_alex').includes(dir));
});
test('1.8.0: $crew visualize gives the office lines, and no task takes that name', (t) => {
  const { start, env, cwd, transcript_path } = fixture(t);
  // CREW_REPORT=file: no page server is started from a test.
  const typed = (prompt) => handle({ session_id: 'lead1', cwd, transcript_path, hook_event_name: 'UserPromptSubmit', prompt }, { ...env, CREW_REPORT: 'file' })?.hookSpecificOutput?.additionalContext;
  typed('$crew visualize');
  assert.ok(!fs.existsSync(path.join(cwd, '.crew-codex', 'visualize')), 'visualize is a command, not a task name');
  start();
  assert.match(typed('$crew visualize'), /CREW OFFICE for task example\.\nOffice page:\nThe office needs the live page, and CREW_REPORT=file keeps pages off the network: there is no office with that setting\.\nGive the lines under "Office page:" unchanged/);
});
test('2.4.0: $crew tasks lists the tasks of both tools, also in a session that leads none', (t) => {
  const { start, env, cwd, root, transcript_path } = fixture(t);
  // Claude Code's records and the old shared home are read too: both lie inside the fixture.
  const e = { ...env, CLAUDE_CONFIG_DIR: path.join(root, 'claude'), CREW_HOME: path.join(root, 'crew-home') };
  const typed = (prompt) => handle({ session_id: 'lead1', cwd, transcript_path, hook_event_name: 'UserPromptSubmit', prompt }, e)?.hookSpecificOutput?.additionalContext;
  for (const [store, name] of [['.crew-codex', 'cx-task'], ['.crew', 'cc-task']]) {
    fs.mkdirSync(path.join(cwd, store, name), { recursive: true });
    fs.writeFileSync(path.join(cwd, store, name, 'plan.md'), 'Start: approved by the user\n');
  }
  const seen = (dir) =>
    fs.readdirSync(dir, { withFileTypes: true }).flatMap((f) => {
      const at = path.join(dir, f.name);
      return f.name === '.git' ? [] : [at + ' ' + fs.lstatSync(at).mtimeMs, ...(f.isDirectory() ? seen(at) : [])];
    });
  const before = seen(cwd);
  const note = typed('$crew tasks');
  assert.match(note, /^CREW TASKS: .*as it is, in a code block.*Take no role/);
  assert.match(note, /^Crew tasks on this machine: 2 in 1 repo$/m);
  assert.match(note, /^  cx-task +in progress +Codex /m);
  assert.match(note, /^  cc-task +in progress +Claude Code /m);
  assert.ok(note.length <= 9000);
  // The listing changed nothing in the repo, made no task of that name, and the session leads nothing.
  assert.deepEqual(seen(cwd), before);
  assert.ok(!fs.existsSync(path.join(cwd, '.crew-codex', 'tasks')), 'tasks is a command, not a task name');
  assert.ok(!fs.existsSync(path.join(env.CODEX_HOME, 'crew', 'lead1.json')));
  // From the session that leads a task: the same list, with that task and its running lead.
  start();
  const led = typed('$crew tasks');
  assert.match(led, /^Crew tasks on this machine: 3 in 1 repo$/m);
  assert.match(led, /^  example +in progress +Codex +lead running /m);
  assert.doesNotMatch(led, /CREW CODEX ACTIVE/);
  const skill = fs.readFileSync(path.join(__dirname, 'skills', 'crew', 'SKILL.md'), 'utf8').replace(/\s+/g, ' ');
  assert.match(skill, /On a doctor, listing, CREW TASKS note or CREW MIGRATE REPORT, pass it on without starting work/);
  assert.match(skill, /On tasks \(`\$crew tasks`, also in a session that leads no task\), give the list under the CREW TASKS note unchanged/);
});
test('2.3.0: a marked work area outside the checkout is the task\'s own, and the lead writes only its part and the mark', (t) => {
  const { start, dir, pre, root, event } = fixture(t);
  start();
  const child = { agent_id: 'eng', transcript_path: path.join(root, 'agent.jsonl') };
  fs.writeFileSync(child.transcript_path, JSON.stringify({ type: 'session_meta', payload: { id: 'eng', parent_thread_id: 'lead1', agent_path: '/root/engineer_alex' } }) + '\n');
  pre('spawn_agent', { task_name: 'engineer_alex', ...workerSettings });
  event('SubagentStart', child);
  const add = (file, who = {}) => event('PreToolUse', { tool_name: 'apply_patch', tool_input: { command: `*** Begin Patch\n*** Add File: ${file}\n+x\n*** End Patch` }, ...who });
  // tmp/ in the task folder: the lead's own part only; a worker anywhere, as before.
  assert.equal(add('.crew-codex/example/tmp/lead/note.txt').permissionDecision, undefined);
  assert.match(add('.crew-codex/example/tmp/engineer-alex/ws/main.c').permissionDecisionReason, /lead writes only its own part/);
  assert.equal(add('.crew-codex/example/tmp/engineer-alex/note.txt', child).permissionDecision, undefined);
  const out = path.join(fs.realpathSync(root), 'work', 'example');
  fs.appendFileSync(path.join(dir, 'plan.md'), `Work area: ${out}\n`);
  assert.equal(event('PreToolUse', { tool_name: 'apply_patch', tool_input: { command: `*** Begin Patch\n*** Add File: ${path.join(out, '.crew-task')}\n+${fs.realpathSync(dir)}\n*** End Patch` } }).permissionDecision, undefined);
  assert.match(add(path.join(out, 'engineer-alex', 'note.txt'), child).permissionDecisionReason, /\.crew-task with the one line/);
  fs.mkdirSync(out, { recursive: true });
  fs.writeFileSync(path.join(out, '.crew-task'), `${fs.realpathSync(dir)}\n`);
  assert.equal(add(path.join(out, 'engineer-alex', 'note.txt'), child).permissionDecision, undefined);
  assert.equal(add(path.join(out, 'lead', 'note.txt')).permissionDecision, undefined);
  // The mark is the lead's: a worker that wrote another line into it would lock the task out of its own folder.
  assert.match(add(path.join(out, '.crew-task'), child).permissionDecisionReason, /Only the lead writes the mark of the work area/);
  assert.match(add(path.join(out, 'engineer-alex', 'note.txt')).permissionDecisionReason, /lead writes only its own part/);
  assert.match(add(path.join(path.dirname(out), 'other.txt'), child).permissionDecisionReason, /Outside this checkout/);
});
test('2.3.1: a Codex worker\'s patch to workspace code waits for its checklist', (t) => {
  const { root, dir, pre, event, start, write } = fixture(t);
  start();
  const child = { agent_id: 'eng', transcript_path: path.join(root, 'eng') };
  fs.writeFileSync(child.transcript_path, JSON.stringify({ type: 'session_meta', payload: { id: 'eng', parent_thread_id: 'lead1', agent_path: '/root/engineer_alex' } }) + '\n');
  pre('spawn_agent', { task_name: 'engineer_alex', ...workerSettings });
  event('SubagentStart', child);
  const add = (file) => event('PreToolUse', { tool_name: 'apply_patch', tool_input: { command: `*** Begin Patch\n*** Add File: ${file}\n+x\n*** End Patch` }, ...child });
  // The task folder lies in the fixture's git repo: that alone makes nothing in it a workspace.
  const part = '.crew-codex/example/tmp/engineer-alex';
  fs.mkdirSync(path.join(dir, 'tmp', 'engineer-alex', 'ws', '.git'), { recursive: true });
  // A marked work area outside the checkout.
  const out = path.join(fs.realpathSync(root), 'work', 'example');
  fs.mkdirSync(path.join(out, 'engineer-alex', 'ws', '.git'), { recursive: true });
  const code = [`${part}/ws/src/a.c`, path.join(out, 'engineer-alex', 'ws', 'src', 'a.c')];
  const logs = [`${part}/build.log`, path.join(out, 'engineer-alex', 'build.log')];
  const outside = () => {
    fs.writeFileSync(path.join(out, '.crew-task'), `${fs.realpathSync(dir)}\n`);
    fs.appendFileSync(path.join(dir, 'plan.md'), `Work area: ${out}\n`);
  };
  // tmp/ in the task folder first, then the folder outside it.
  for (const [i, file] of code.entries()) {
    if (i) outside();
    assert.equal(add(file).permissionDecisionReason, 'Checklist review required.', file);
    assert.equal(add(logs[i]).permissionDecision, undefined, logs[i]);
    assert.equal(add(file.replace(/src\/a\.c$/, '.git/config')).permissionDecisionReason, 'Separate task or repository records.', file);
  }
  write('impl-checklist.md', '## Review 1 by lead\nVerdict: approved\n');
  assert.equal(add(code[1]).permissionDecision, undefined);
  assert.equal(add(code[1].replace(/src\/a\.c$/, '.git/config')).permissionDecisionReason, 'Separate task or repository records.');
  // Back in tmp/: the plan names no folder outside any more.
  fs.writeFileSync(path.join(dir, 'plan.md'), fs.readFileSync(path.join(dir, 'plan.md'), 'utf8').replace(`Work area: ${out}\n`, ''));
  assert.equal(add(code[0]).permissionDecision, undefined);
  assert.equal(add(`${part}/ws/.git/config`).permissionDecisionReason, 'Separate task or repository records.');
  // A workspace's file is no record of the task, whatever its name: the rules for the task's own records do not reach it.
  const NAMES = ['.gitignore', 'docs/plan.md', 'done.md', 'cleanup-old.js', 'impl-checklist-view.tsx', 'qa-report.md'];
  for (const name of NAMES) assert.equal(add(`${part}/ws/${name}`).permissionDecision, undefined, name);
  // A clone beside tmp/ in the task folder counts like one in it.
  fs.mkdirSync(path.join(dir, 'clone', '.git'), { recursive: true });
  assert.equal(add('.crew-codex/example/clone/src/a.c').permissionDecision, undefined);
  write('impl-checklist.md', '## Review 1 by lead\nVerdict: rejected\n');
  for (const file of ['.crew-codex/example/clone/src/a.c', `${part}/ws/.gitignore`, `${part}/ws/docs/plan.md`]) assert.equal(add(file).permissionDecisionReason, 'Checklist review required.', file);
});
test('2.3.0: a Codex lead writes the mark of a fresh folder before the plan names it, and never over another task\'s mark', (t) => {
  const { start, dir, root, event } = fixture(t);
  start();
  const add = (file, text = fs.realpathSync(dir)) => event('PreToolUse', { tool_name: 'apply_patch', tool_input: { command: `*** Begin Patch\n*** Add File: ${file}\n+${text}\n*** End Patch` } });
  const out = path.join(fs.realpathSync(root), 'work', 'example');
  assert.equal(add(path.join(out, '.crew-task')).permissionDecision, undefined);
  assert.match(add(path.join(path.dirname(out), 'other', '.crew-task')).permissionDecisionReason, /lead can only edit its own task/);
  // The mark's line is the task folder: another text would lock the task out of its own folder.
  assert.match(add(path.join(out, '.crew-task'), 'example').permissionDecisionReason, /first line is the task folder's full path/);
  // A folder that holds something already is not the lead's to mark.
  const used = path.join(fs.realpathSync(root), 'used', 'example');
  fs.mkdirSync(path.join(used, '2019'), { recursive: true });
  const no = add(path.join(used, '.crew-task')).permissionDecisionReason;
  assert.match(no, /holds 1 entry already \(2019\)/);
  assert.match(no, /Take a fresh folder/);
  assert.match(no, /Only the user can give this one to the task, by writing .*\.crew-task themself/);
  fs.mkdirSync(out, { recursive: true });
  fs.writeFileSync(path.join(out, '.crew-task'), '/somewhere/.crew-codex/older\n');
  for (const line of [false, true]) {
    if (line) fs.appendFileSync(path.join(dir, 'plan.md'), `Work area: ${out}\n`);
    const taken = add(path.join(out, '.crew-task')).permissionDecisionReason;
    assert.match(taken, /carries the mark of another task \(\/somewhere\/\.crew-codex\/older\)/, String(line));
    assert.match(taken, /Take another folder/);
  }
  fs.writeFileSync(path.join(out, '.crew-task'), `${fs.realpathSync(dir)}\n`);
  assert.equal(add(path.join(out, '.crew-task')).permissionDecision, undefined);
  // A line that names a folder around the task folder (written past the hook): the lead can still take it out of its plan.
  const around = path.dirname(path.dirname(fs.realpathSync(dir)));
  fs.writeFileSync(path.join(dir, 'plan.md'), fs.readFileSync(path.join(dir, 'plan.md'), 'utf8').replace(`Work area: ${out}\n`, `Work area: ${around}\n`));
  assert.ok(fs.readFileSync(path.join(dir, 'plan.md'), 'utf8').includes(`Work area: ${around}\n`));
  const cut = event('PreToolUse', { tool_name: 'apply_patch', tool_input: { command: `*** Begin Patch\n*** Update File: .crew-codex/example/plan.md\n@@\n-Work area: ${around}\n*** End Patch` } });
  assert.equal(cut.permissionDecision, undefined, cut.permissionDecisionReason);
});

test('2.3.0: a worker\'s done line and QA\'s pass wait for its part of the work area', (t) => {
  const { start, dir, write, pre, root, event } = fixture(t);
  start();
  const worker = (id, seat) => {
    const child = { agent_id: id, transcript_path: path.join(root, `${id}.jsonl`) };
    fs.writeFileSync(child.transcript_path, JSON.stringify({ type: 'session_meta', payload: { id, parent_thread_id: 'lead1', agent_path: `/root/${seat}` } }) + '\n');
    pre('spawn_agent', { task_name: seat, ...workerSettings });
    event('SubagentStart', child);
    return child;
  };
  const eng = worker('eng', 'engineer_alex');
  const qa = worker('qa', 'qa_quinn');
  const by = (who, body) => event('PreToolUse', { tool_name: 'apply_patch', tool_input: { command: `*** Begin Patch\n${body}\n*** End Patch` }, ...who });
  const put = (file, text = '') => (fs.mkdirSync(path.dirname(path.join(dir, file)), { recursive: true }), fs.writeFileSync(path.join(dir, file), text));
  write('impl-checklist.md', '- [x] parser\n\n## Review 1 by lead\nVerdict: approved\n');
  const done = '*** Update File: .crew-codex/example/impl-checklist.md\n@@\n+## Implementation done';
  assert.equal(by(eng, done).permissionDecision, undefined);
  // A Codex worker's part carries its full name.
  put('tmp/engineer-alex/c1.log');
  assert.match(by(eng, done).permissionDecisionReason, /engineer-alex has not cleaned up: 1 entry in .*tmp\/engineer-alex that cleanup-engineer\.md does not name: c1\.log\./);
  assert.equal(by(eng, '*** Update File: .crew-codex/example/impl-checklist.md\n@@\n+- [x] lexer').permissionDecision, undefined);
  write('cleanup-engineer.md', 'Cleaned: 2026-12-31 10:00 by engineer-alex\n## Kept\n- `c1.log`: 1 KB; the log of the first build; until the close\n');
  assert.equal(by(eng, done).permissionDecision, undefined);
  // The report: a new first line "Verdict: pass" and a change's pass are held, a fail is not.
  put('tmp/qa-quinn/out.log');
  assert.match(by(qa, '*** Add File: .crew-codex/example/qa-report.md\n+Verdict: pass').permissionDecisionReason, /qa-quinn has not cleaned up: 1 entry/);
  assert.equal(by(qa, '*** Add File: .crew-codex/example/qa-report.md\n+Verdict: fail').permissionDecision, undefined);
  write('qa-report.md', 'Verdict: fail\n');
  assert.match(by(qa, '*** Update File: .crew-codex/example/qa-report.md\n@@\n-Verdict: fail\n+Verdict: pass').permissionDecisionReason, /qa-quinn has not cleaned up/);
  assert.match(by(qa, '*** Update File: .crew-codex/example/qa-report.md\n@@\n+Change 1: pass').permissionDecisionReason, /qa-quinn has not cleaned up/);
});
test('2.3.0: a Codex close names who owes a clean-up, then what no Keep line covers, then the measured line', (t) => {
  const { patch, write, start, dir, event } = fixture(t);
  start();
  const close = (more = '') => event('PreToolUse', { tool_name: 'apply_patch', tool_input: { command: `*** Begin Patch\n*** Add File: .crew-codex/example/done.md\n+Done: now${more}\n*** End Patch` } });
  write('impl-checklist.md', '## Review 1 by lead\nVerdict: approved\n## Implementation done\n');
  write('test-checklist.md', '## Review 1 by lead\nVerdict: approved\n');
  write('qa-report.md', 'Verdict: pass\n');
  assert.match(close().permissionDecisionReason, /Cleanup owed: engineer-alex, qa-quinn\./);
  for (const r of ['engineer', 'qa']) write('cleanup-' + r + '.md', 'Cleaned: now\n');
  assert.equal(close().permissionDecision, undefined);
  const ws = path.join(fs.realpathSync(dir), 'tmp', 'engineer-alex', 'ws');
  fs.mkdirSync(ws, { recursive: true });
  assert.match(close().permissionDecisionReason, /Cleanup owed: engineer-alex\./);
  write('cleanup-engineer.md', 'Cleaned: now\n## Kept\n- `ws`: 12 GB; my one workspace; until the close\n');
  assert.match(close().permissionDecisionReason, /1 entry of the work area .* is covered by no "Keep:" line of plan\.md: .*tmp\/engineer-alex\/ws\./);
  fs.appendFileSync(path.join(dir, 'plan.md'), `Keep: ${ws}; 12 GB; the user wants the tree\n`);
  for (const f of ['qa-report.md', 'impl-checklist.md', 'cleanup-engineer.md', 'cleanup-qa.md']) fs.utimesSync(path.join(dir, f), new Date(), new Date());
  assert.match(close().permissionDecisionReason, /lacks the line "On the drive: <size> in /);
  assert.equal(close(`\n+On the drive: 12 GB in ${path.dirname(path.dirname(ws))}`).permissionDecision, undefined);
  assert.equal(patch('*** Add File: .crew-codex/example/done.md\n+Done: now'), 'deny');
});
test('2.3.0: a task that moves to another host or tool leaves its work area behind', (t) => {
  const { start, dir, write } = fixture(t);
  start();
  fs.mkdirSync(path.join(dir, 'tmp', 'engineer-alex', 'ws'), { recursive: true });
  fs.writeFileSync(path.join(dir, 'tmp', 'engineer-alex', 'ws', 'big.o'), 'x');
  fs.mkdirSync(path.join(dir, 'evidence'));
  fs.writeFileSync(path.join(dir, 'evidence', 'shot.txt'), 'x');
  write('impl-checklist.md', '- [x] parser\n');
  const files = Object.keys(require('./transfer').snapshot(dir));
  assert.ok(files.includes('impl-checklist.md') && files.includes(path.join('evidence', 'shot.txt')), files.join(' '));
  assert.ok(!files.some((f) => f.startsWith('tmp')), files.join(' '));
});
