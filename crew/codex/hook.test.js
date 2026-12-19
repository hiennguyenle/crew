const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs'),
  os = require('node:os'),
  path = require('node:path');
const { execFileSync } = require('node:child_process');
const { handle } = require('./hook');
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
  const pre = (tool_name, tool_input, extra) => event('PreToolUse', { tool_name, tool_input, ...extra }).permissionDecision;
  const patch = (body, extra) => pre('apply_patch', { command: '*** Begin Patch\n' + body + '\n*** End Patch' }, extra);
  const write = (name, content) => fs.writeFileSync(path.join(dir, name), content);
  const start = () => {
    prompt('$crew example');
    write('plan.md', 'Start: not approved\n');
    prompt('approve start');
  };
  return { event, prompt, pre, patch, start, write, cwd, env, dir, root, transcript_path };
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
test('a written approval is insufficient. Only the lead prompt unlocks named workers', (t) => {
  const { prompt, pre, write, dir } = fixture(t);
  prompt('$crew example');
  const spawn = (task_name) => pre('collaborationspawn_agent', { task_name, fork_turns: 'none' });
  write('plan.md', 'Start: approved by the user\n');
  assert.equal(spawn('engineer_alex'), 'deny');
  write('plan.md', 'Start: not approved\n');
  prompt('approve start');
  assert.match(fs.readFileSync(path.join(dir, 'plan.md'), 'utf8'), /^Start: approved by the user/);
  assert.equal(spawn('engineer_ben'), 'deny');
  assert.equal(spawn('unrelated'), 'deny');
  assert.equal(spawn('engineer_alex'), undefined);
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
  pre('spawn_agent', { task_name: 'engineer_alex', fork_turns: 'none' });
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
  assert.equal(pre('spawn_agent', { task_name: 'qa_quinn', fork_turns: 'none' }), 'deny');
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
  pre('spawn_agent', { task_name: 'engineer_alex', fork_turns: 'none' });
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
  pre('spawn_agent', { task_name: 'engineer_alex', fork_turns: 'none' });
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
  assert.equal(pre('spawn_agent', { task_name: 'engineer_alex', fork_turns: 'none' }), 'deny');
});
test('unrelated missing session events are inert', () => {
  assert.equal(handle({ hook_event_name: 'PreToolUse', tool_name: 'Bash' }), undefined);
});
test('user confirmation is required for remote import and start approval is separate', (t) => {
  const { dir, prompt, write, pre } = fixture(t);
  fs.mkdirSync(dir, { recursive: true });
  write('.incoming.json', '{"source":"host"}');
  write('plan.md', 'Start: approved by the user\n');
  write('paused.md', 'paused');
  assert.match(prompt('$crew continue example'), /STOP/);
  assert.match(prompt('$crew import example confirm'), /ACTIVE/);
  assert.equal(pre('spawn_agent', { task_name: 'engineer_alex', fork_turns: 'none' }), 'deny');
  assert.match(prompt('approve start'), /Start approved/);
});
test('handoff requires explicit destination confirmation and rejects symlinks and mismatched code', (t) => {
  const { prompt, dir, start, cwd, root } = fixture(t);
  start();
  assert.match(prompt('$crew teleport build /tmp/project'), /confirm/);
  assert.match(prompt('$crew teleport build /tmp/project confirm'), /transfer.js/);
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
  const { cwd, dir, start, prompt, write } = fixture(t);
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
  assert.match(prompt('$crew cleanup example confirm'), /Deleted only/);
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
  pre('spawn_agent', { task_name: 'engineer_alex', fork_turns: 'none' });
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
test('a failed native dispatch allows retry after confirmed failure', (t) => {
  const { pre, event, start } = fixture(t);
  start();
  const tool_name = 'collaborationspawn_agent',
    tool_input = { task_name: 'engineer_alex', fork_turns: 'none' };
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
  assert.equal(pre('spawn_agent', { task_name: 'qa_tess', fork_turns: 'none' }), undefined);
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
  assert.match(prompt('$crew continue ' + name, { session_id: 'fresh' }), /crew name/);
});
test('explicit restart releases the task even when both leads share an app server', (t) => {
  const { start, prompt, pre } = fixture(t);
  start();
  assert.match(prompt('$crew restart'), /Restart/);
  assert.match(prompt('$crew continue example', { session_id: 'new' }), /Start approved/);
  assert.equal(pre('spawn_agent', { task_name: 'engineer_alex', fork_turns: 'none' }), 'deny');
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
test('1.0.0 packages keep distinct hook and skill entry points', () => {
  const codex = require('../.codex-plugin/plugin.json');
  const claude = require('../.claude-plugin/plugin.json');
  assert.equal(codex.version, '1.0.0');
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
  const { cwd, env, dir, start, write, prompt, event } = fixture(t);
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
  assert.match(prompt('$crew cleanup example confirm'), /Deleted only/);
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
    const { start, pre, prompt, event, root, transcript_path } = fixture(t);
    start();
    const spawn = { task_name: 'engineer_alex', fork_turns: 'none' };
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
    assert.match(prompt('$crew restart'), /engineer-alex.*restart example confirm/);
    assert.match(prompt('$crew restart other confirm'), /STOP/);
    assert.match(prompt('$crew restart example confirm'), /released.*engineer-alex/i);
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
  assert.match(f.prompt('$crew cleanup'), /cleanup example confirm/);
  assert.equal(f.patch('*** Update File: .crew-codex/example/plan.md\n@@\n+## Change 1'), 'deny');
  assert.match(f.prompt('$crew continue example', { session_id: 'other' }), /closed/i);
  assert.match(f.prompt('$crew cleanup example confirm', { session_id: 'other' }), /Deleted only/);
  assert.equal(f.pre('Bash', {}), undefined);
});
test('after restart only an explicit missing-worker record substitutes for cleanup', (t) => {
  const f = fixture(t);
  f.start();
  f.write('impl-checklist.md', 'Verdict: approved\n## Implementation done\n');
  f.write('test-checklist.md', 'Verdict: approved\n');
  f.write('qa-report.md', 'Verdict: pass\n');
  f.prompt('$crew restart');
  const fresh = { session_id: 'other' };
  f.prompt('$crew continue example', fresh);
  const add = '*** Add File: .crew-codex/example/cleanup-engineer.md\n+Cleaned: ';
  assert.equal(f.patch(add + 'fake', fresh), 'deny');
  assert.equal(f.patch(add + '2026-12-19 12:00 by the lead: not cleaned, engineer-alex is gone', fresh), undefined);
});

for (const failure of ['before delivery', 'lost acknowledgement', 'unreachable']) {
  test('transfer recovery: ' + failure, (t) => {
    const { cwd, dir, env, start, prompt, pre, root } = fixture(t);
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
    assert.match(prompt(command), /transfer.js/);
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
      assert.match(prompt(command), /transfer.js/);
      transfer('lead1', env, send);
      assert.ok(fs.existsSync(path.join(dest, '.crew-codex/example/.incoming.json')));
      assert.match(prompt('$crew teleport cancel example confirm'), /STOP/);
    } else {
      assert.ok(fs.existsSync(marker));
      assert.equal(pre('Bash', {}), 'deny');
      assert.match(prompt('$crew teleport cancel'), /confirm/);
      assert.match(prompt('$crew teleport cancel other confirm'), /STOP/);
      if (failure === 'unreachable') {
        assert.match(prompt('$crew teleport cancel example confirm'), /paused/);
        assert.match(prompt('$crew continue'), /Start approved/);
      }
    }
  });
}
test('confirmed restart after closure directs the user to cleanup or a new task', (t) => {
  const f = fixture(t);
  f.start();
  f.pre('spawn_agent', { task_name: 'engineer_alex', fork_turns: 'none' });
  completeTask(f);
  assert.match(f.prompt('$crew restart example confirm'), /cleanup example confirm/);
  assert.match(f.prompt('$crew cleanup example confirm', { session_id: 'other' }), /Deleted only/);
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
