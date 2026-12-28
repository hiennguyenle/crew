// The brief (brief.js): one page per role in place of the task folder, whatever size the folder has, and the hook that
// builds it when it is opened and refuses a large task file read whole.
require('./test-tmp.js');
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const { handle, readState } = require('./role-hook.js');
const { build, CAP, BIG } = require('./brief.js');
const { sections } = require('./report.js');

const PLAN = 'Start: approved by the user\nBase commit: none\nUncommitted at start: clean\nTeammates: default\nGoal: The slate runs.\n\n## Done when\n- [x] 1. It boots.\n- [ ] 2. Audio plays.\n\n## Design\nThe codec sits on I2C bus 4.\n\n';
const REVIEW = (n) => `## Review ${n + 1} by lead (Change ${n})\nVerdict: approved\n\n`;
const log = (bytes) => 'kernel: codec status 0x3acd7033\n'.repeat(Math.ceil(bytes / 32));

const folder = (files) => {
  const dir = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'crew-brief-')), '.crew', 'slate');
  for (const [name, text] of Object.entries(files)) {
    fs.mkdirSync(path.dirname(path.join(dir, name)), { recursive: true });
    fs.writeFileSync(path.join(dir, name), text);
  }
  return dir;
};
// Weeks of work: every change of `n` is built and passed but the last two. 44 failed QA, 45 waits for its review.
function weeks(n = 45, bytes = 60_000) {
  let plan = PLAN;
  let impl = `- [x] 1. first step\n\n## Review 1 by lead\nVerdict: approved\n\n## Implementation done\nbuilt\n\n`;
  let tests = `- [x] T1 boots\n\n## Review 1 by lead\nVerdict: approved\n\n`;
  let qa = `Verdict: fail\n\nLast run: change ${n - 1} fails.\n\n`;
  for (let i = 1; i <= n; i++) {
    plan += `## Change ${i}: Piece ${i}\nEngineer: ${i === n ? 'engineer-ben' : 'engineer-alex'}\nWANTED-${i} in the driver.\n\n`;
    if (i < n) {
      impl += `## Change ${i}\n- [x] step ${i}\n\n${REVIEW(i)}## Change ${i} done\nBUILT-${i}\n\`\`\`\n${log(bytes)}\`\`\`\n\n`;
      tests += `## Change ${i}\n- [x] T${i}\n\n${REVIEW(i)}`;
    }
    if (i < n) qa += `## Run ${i} (Change ${i})\nChange ${i}: ${i === n - 1 ? 'fail\nUNDERRUN-7731 at 1.2 s' : 'pass'}\n\n`;
  }
  return folder({
    'plan.md': plan,
    'impl-checklist.md': impl,
    'impl-checklist-engineer-ben.md': `## Change ${n}\n- [ ] BEN-STEP\n`,
    'test-checklist.md': tests,
    'qa-report.md': qa,
    'questions-engineer.md': '## Question 1\nQuestion: OLD-ONE?\n\nAnswer 1: yes\n\n## Question 2\nQuestion: MIC-A or MIC-B?\n',
    'evidence/run.log': log(1_000_000),
    'tmp/qa/x.log': log(1000),
  });
}

test('the brief of a task of weeks is one page: the open work, and each finished change as one line with its place', () => {
  const dir = weeks();
  const brief = Object.fromEntries(['lead', 'engineer', 'engineer-ben', 'qa'].map((who) => [who, build(dir, who)]));
  for (const [who, text] of Object.entries(brief)) {
    assert.ok(text.length <= CAP, `${who}: ${text.length}`);
    assert.match(text, /evidence\/: 1 files, 1\.0 MB, not to be read through/);
    assert.match(text, /The slate runs\./);
    assert.ok(!text.includes('WANTED-12 '), 'a finished change is not repeated');
    assert.ok(text.split('0x3acd7033').length < 40, 'pasted output shows its ends only');
  }
  for (const who of ['lead', 'engineer', 'qa']) for (const part of ['WANTED-44', 'BUILT-44', 'UNDERRUN-7731']) assert.ok(brief[who].includes(part), `${who}: ${part}`);
  // An engineer has its own open work, the lead and QA all of it.
  assert.ok(!brief.engineer.includes('BEN-STEP') && !brief.engineer.includes('WANTED-45'));
  assert.ok(brief['engineer-ben'].includes('BEN-STEP') && !brief['engineer-ben'].includes('WANTED-44'));
  assert.ok(brief.lead.includes('BEN-STEP'));
  assert.ok(brief.lead.includes('MIC-A') && brief.engineer.includes('MIC-A') && !brief.lead.includes('OLD-ONE') && !brief['engineer-ben'].includes('MIC-A'));
  // The lines a finished change is said to be on are the lines it is on.
  const line = brief.engineer.split('\n').find((l) => l.startsWith('- 12 Piece 12: '));
  const [, a, b] = /impl-checklist\.md (\d+)-(\d+)/.exec(line);
  const lines = fs.readFileSync(path.join(dir, 'impl-checklist.md'), 'utf8').split('\n').slice(a - 1, b);
  assert.equal(lines[0], '## Change 12');
  assert.ok(lines.includes('BUILT-12') && !lines.includes('## Change 13'));
});

test('no shape of the files gets the brief past its limit', () => {
  const change = '## Change 1: One\nx\n';
  const shapes = {
    'a section of 5 MB': { 'plan.md': `${PLAN}${change}${'word word word\n'.repeat(350_000)}` },
    'a line of 2 MB': { 'plan.md': `${PLAN}${change}`, 'impl-checklist.md': `## Change 1\n${'x'.repeat(2_000_000)}\n` },
    'a line of 2 MB in a block of output': { 'plan.md': `${PLAN}${change}`, 'impl-checklist.md': `## Change 1\n\`\`\`\n${`${'x'.repeat(200_000)}\n`.repeat(20)}\`\`\`\n` },
    'an endless heading': { 'plan.md': `${PLAN}## Change 1: ${'h'.repeat(500_000)}\nx\n` },
    '400 open changes': { 'plan.md': PLAN + Array.from({ length: 400 }, (_, i) => `## Change ${i + 1}: ${'t'.repeat(200)}\n${'w '.repeat(300)}\n`).join('') },
    '300 questions': { 'plan.md': `${PLAN}${change}`, 'questions-engineer.md': Array.from({ length: 300 }, (_, i) => `## Question ${i + 1}\n${'q '.repeat(500)}\n`).join('') },
    '900 files': { 'plan.md': PLAN + log(40_000), ...Object.fromEntries(Array.from({ length: 900 }, (_, i) => [`note-${i}-${'n'.repeat(80)}.md`, 'x'.repeat(100)])) },
    'a goal of 100 KB': { 'plan.md': PLAN.replace('The slate runs.', 'g'.repeat(100_000)) },
  };
  for (const [what, files] of Object.entries(shapes)) {
    const dir = folder(files);
    for (const who of ['lead', 'engineer', 'qa']) {
      const text = build(dir, who);
      assert.ok(text.length <= CAP, `${what}, ${who}: ${text.length}`);
      assert.match(text, /^# Brief for /, what);
    }
  }
});

test('after a notice the first part is enough: the open work is in it, the plan and the old changes are not', () => {
  const text = build(weeks(), 'engineer');
  const [, n] = /^- After a notice, read lines 1-(\d+) only/m.exec(text);
  const lines = text.split('\n');
  const first = lines.slice(0, n).join('\n');
  assert.ok(first.includes('UNDERRUN-7731') && first.includes('MIC-A') && first.includes('WANTED-44'));
  assert.equal(lines.slice(n).find((l) => l), '# The plan');
  assert.equal(lines.findIndex((l) => l.startsWith('- After a notice')), 1);
});

test('what else the folder holds is named with its size', () => {
  const dir = folder({ 'plan.md': PLAN, 'dump.log': log(3000), 'notes/a.md': 'NOTES', '.owner.json': '{}', 'idle/x': '' });
  assert.match(build(dir, 'lead'), /- dump\.log: 4 KB\n- notes\/: 1 files, 1 KB, not to be read through$/);
});

test('before there is a plan the page is there all the same', () => {
  const { dir, send, read, text } = team();
  assert.ok(!fs.existsSync(path.join(dir, 'plan.md')));
  assert.match(text('brief-lead.md'), /no plan\.md yet/);
  fs.rmSync(path.join(dir, 'idle', 'brief-lead.md'));
  send({ hook_event_name: 'SessionStart', source: 'compact' });
  assert.match(text('brief-lead.md'), /no plan\.md yet/);
  read('idle/brief-qa.md', { ...PANE, agent_type: 'crew:qa' });
  assert.match(text('brief-qa.md'), /^# Brief for qa /);
});

test('a young task is in the brief whole', () => {
  const dir = folder({ 'plan.md': PLAN, 'impl-checklist.md': '- [ ] 1. first\n' });
  const text = build(dir, 'engineer');
  assert.ok(text.includes(PLAN.trim()) && text.includes('- [ ] 1. first'));
});

test('a section knows its lines', () => {
  const text = 'top\n\n## A\none\n## B\n\n## C\nlast';
  assert.deepEqual(sections(text).map((s) => [s.heading, s.from, s.to]), [['', 1, 2], ['A', 3, 4], ['B', 5, 6], ['C', 7, 8]]);
  assert.deepEqual(sections('## A\nx\n').map((s) => [s.from, s.to]), [[1, 2]]);
});

// A team lead, and the reads of the sessions around it.
function team() {
  const root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'crew-brief-team-')));
  const repo = path.join(root, 'repo');
  fs.mkdirSync(repo);
  execFileSync('git', ['init', '-q', repo]);
  const env = { HOME: root, PATH: process.env.PATH, CLAUDE_CONFIG_DIR: path.join(root, '.claude'), CLAUDE_CODE_EXPERIMENTAL_AGENT_TEAMS: '1', CREW_REPORT: 'file' };
  const id = '90a20001-aaaa-4bbb-8ccc-000000000000';
  const send = (more) => JSON.parse(handle({ session_id: id, cwd: repo, ...more }, env) || '{}').hookSpecificOutput || {};
  send({ hook_event_name: 'UserPromptSubmit', prompt: '/crew slate' });
  const { dir } = readState(id, env);
  const read = (file, more = {}, input = {}) =>
    send({ hook_event_name: 'PreToolUse', tool_name: 'Read', tool_input: { file_path: path.join(dir, file), ...input }, ...more }).permissionDecisionReason || '';
  return { dir, send, read, put: (name, text) => fs.writeFileSync(path.join(dir, name), text), text: (name) => fs.readFileSync(path.join(dir, 'idle', name), 'utf8') };
}
const PANE = { session_id: 'own-session-of-the-mate', agent_type: 'crew:engineer' };

test('the brief is built again at the moment it is opened, by whoever opens it', () => {
  const { dir, read, put, text } = team();
  put('plan.md', PLAN);
  assert.equal(read('idle/brief-engineer.md', PANE), '');
  assert.ok(!text('brief-engineer.md').includes('NEW-STEP'));
  put('impl-checklist.md', '- [ ] NEW-STEP\n');
  assert.equal(read('idle/brief-engineer.md', PANE), '');
  assert.ok(text('brief-engineer.md').includes('NEW-STEP'));
  read('idle/brief-engineer-ben.md', { agent_id: 'a1', agent_type: 'engineer-ben' });
  assert.match(text('brief-engineer-ben.md'), /^# Brief for engineer-ben /);
  // Only a role's brief, in a task folder that is there.
  read('idle/brief-../x.md');
  read('idle/brief-other.md');
  assert.deepEqual(fs.readdirSync(path.join(dir, 'idle')).filter((f) => /x|other/.test(f)), []);
  read('../none/idle/brief-lead.md');
  assert.ok(!fs.existsSync(path.join(dir, '..', 'none')));
});

test('a brief opened with a shell command is built again too', () => {
  const { dir, read, put, text, send } = team();
  put('plan.md', PLAN);
  const shell = (command, more) => send({ hook_event_name: 'PreToolUse', tool_name: 'Bash', tool_input: { command }, ...more });
  read('idle/brief-engineer.md', PANE);
  for (const [i, who] of [PANE, {}, { agent_id: 'a1', agent_type: 'engineer-alex' }].entries()) {
    put('impl-checklist.md', `- [ ] SHELL-${i}\n`);
    assert.deepEqual(shell('ls -la', who), {});
    assert.ok(!text('brief-engineer.md').includes(`SHELL-${i}`));
    assert.deepEqual(shell('tail -n 8 plan.md; cat idle/brief-engineer.md | sed -n 8,30p', who), {});
    assert.ok(text('brief-engineer.md').includes(`SHELL-${i}`));
  }
  // Nothing is made for a name that has no brief here.
  shell('cat idle/brief-qa-tess.md', PANE);
  assert.ok(!fs.existsSync(path.join(dir, 'idle', 'brief-qa-tess.md')));
});

test('a large task file is refused whole to a crew session, and open by its lines', () => {
  const { dir, read, put } = team();
  put('plan.md', PLAN);
  put('impl-checklist.md', log(BIG * 2));
  fs.mkdirSync(path.join(dir, 'evidence'));
  put('evidence/run.log', log(BIG * 2));
  put('evidence/shot.png', log(BIG * 2));
  for (const who of [{}, PANE, { agent_id: 'a1', agent_type: 'engineer-ben' }]) {
    for (const file of ['impl-checklist.md', 'evidence/run.log']) {
      assert.match(read(file, who), /is never read whole\. Open your brief/, file);
      assert.match(read(file, who, { limit: 5000 }), /never read whole/);
      assert.equal(read(file, who, { offset: 40, limit: 200 }), '');
    }
    assert.equal(read('plan.md', who), '');
    assert.equal(read('evidence/shot.png', who), '');
    assert.equal(read('none.md', who), '');
  }
  // The refusal names the brief of the one who reads. In its own pane a teammate's name is not known to the hook.
  assert.match(read('impl-checklist.md'), /idle\/brief-lead\.md: /);
  assert.match(read('impl-checklist.md', { agent_id: 'a1', agent_type: 'engineer-ben' }), /idle\/brief-engineer-ben\.md: /);
  assert.match(read('impl-checklist.md', PANE), /idle\/brief-engineer\.md \(with your own name/);
  // A session without a role reads what it wants, and so does the lead's own helper.
  assert.equal(read('impl-checklist.md', { session_id: 'someone-else' }), '');
  assert.equal(read('impl-checklist.md', { agent_id: 'a2', agent_type: 'Explore' }), '');
});

test('the hook runs only for reads below a .crew folder', () => {
  const entry = JSON.parse(fs.readFileSync(path.join(__dirname, 'hooks.json'), 'utf8')).hooks.PreToolUse.filter((h) => /Read/.test(h.matcher));
  assert.equal(entry.length, 1);
  assert.equal(entry[0].hooks[0].if, 'Read(//**/.crew/**)');
});

test('a restored lead and a new teammate are sent to a brief that is there', () => {
  const { dir, send, put } = team();
  put('plan.md', PLAN);
  assert.match(send({ hook_event_name: 'SessionStart', source: 'compact' }).additionalContext, /your brief, idle\/brief-lead\.md in the task folder/);
  assert.ok(fs.existsSync(path.join(dir, 'idle', 'brief-lead.md')));
  const prompt = 'You are the engineer.\nName on the team: engineer-alex\n';
  const spawn = send({ hook_event_name: 'PreToolUse', tool_name: 'Agent', tool_input: { name: 'engineer-alex', subagent_type: 'crew:engineer', effort: 'medium', prompt } });
  assert.notEqual(spawn.permissionDecision, 'deny', spawn.permissionDecisionReason);
  assert.ok(fs.existsSync(path.join(dir, 'idle', 'brief-engineer.md')));
});

test('no text of the plugin sends an agent through the task folder', () => {
  const root = path.join(__dirname, '..');
  const texts = ['RULES.md', ...['agents', 'skills', 'hooks', 'codex'].flatMap((d) => fs.readdirSync(path.join(root, d), { recursive: true }).map((f) => path.join(d, f)))];
  const all = /every (?:other )?file (?:in|of) the task folder|read (?:the|your|its) (?:rules and the )?(?:whole |task )folder(?! through)|then the task (?:folder|files)|re-reads? the (?:task )?(?:folder|files)/i;
  for (const file of texts.filter((f) => /\.(md|js)$/.test(f) && !/\.test\.js$/.test(f))) {
    const found = all.exec(fs.readFileSync(path.join(root, file), 'utf8').replace(/\s+/g, ' '));
    assert.equal(found && found[0], null, file);
  }
});

test('node brief.js prints the page, for a host without the hook', () => {
  const dir = folder({ 'plan.md': PLAN });
  const run = (...args) => execFileSync(process.execPath, [path.join(__dirname, 'brief.js'), ...args], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
  assert.equal(run(dir, 'qa-tess'), `${build(dir, 'qa-tess')}\n`);
  assert.throws(() => run(dir, 'nobody'), /usage: node brief\.js/);
  assert.throws(() => run(path.join(dir, 'none'), 'lead'), /usage: node brief\.js/);
  assert.equal(run(dir, 'engineer_ben_2'), run(dir, 'engineer-ben'), 'the name Codex gives a worker');
});

// --- 1.9.0: parts of the rules are read on demand; the brief names those that the task's state calls for ---
test('1.9.0: the brief names the parts of the rules that the state of the task needs', () => {
  const rule = (name) => path.join(__dirname, '..', 'rules', `${name}.md`);
  const LINE = /^Rules this task needs beyond RULES\.md, each read once and again after a compaction: (.+)$/m;
  const named = (dir, who = 'engineer-alex') => ((LINE.exec(build(dir, who)) || [])[1] || '').split(', ').filter(Boolean);
  const PAUSED = 'Paused 2026-12-24 10:00 by the user\n';
  const PARTS = `${PLAN}\n## Part 1: audio\nEngineer: engineer-alex\nQA: qa-quinn\nFiles: a.c\n\n## Part 2: boot\nEngineer: engineer-ben\nQA: qa-quinn\nFiles: b.c\n`;
  // A plain team task of two needs none: a restored, spawned or continued role reads RULES.md alone.
  assert.deepEqual(named(folder({ 'plan.md': PLAN })), []);
  assert.doesNotMatch(build(folder({ 'plan.md': PLAN }), 'lead'), /Rules this task needs/);
  assert.deepEqual(named(folder({ 'plan.md': PLAN, 'paused.md': PAUSED })), [rule('pause')]);
  assert.deepEqual(named(folder({ 'plan.md': PLAN, 'before-crew-engineer.md': '# Before crew: engineer on slate\n' })), [rule('onboard')]);
  assert.deepEqual(named(folder({ 'plan.md': PLAN, 'handover.md': '# Handover\n' }), 'lead'), [rule('onboard')]);
  assert.deepEqual(named(folder({ 'plan.md': PARTS }), 'engineer-ben'), [rule('more-roles')]);
  // Parts that all belong to the first pair name nobody else: the plan is worked as RULES.md says.
  assert.deepEqual(named(folder({ 'plan.md': `${PLAN}\n## Part 1: audio\nEngineer: engineer-alex\nQA: qa-quinn\nFiles: a.c\n` })), []);
  // A change given to one more engineer, without parts.
  assert.deepEqual(named(folder({ 'plan.md': `${PLAN}\n## Change 1 (user, 2026-12-24): x\nEngineer: engineer-ben\nFiles: b.c\n` }), 'qa-quinn'), [rule('more-roles')]);
  assert.deepEqual(named(folder({ 'plan.md': PLAN, 'sessions.md': 'lead: slate-lead [abc123] session x\n' }), 'engineer'), [rule('three-terminals')]);
  // All of them, in one fixed order, for the lead too.
  assert.deepEqual(named(folder({ 'plan.md': PARTS, 'paused.md': PAUSED, 'before-crew-qa.md': 'x\n' }), 'lead'), [rule('pause'), rule('onboard'), rule('more-roles')]);
  // A task too big for the page keeps the line (its last change is engineer-ben's).
  const big = weeks();
  fs.writeFileSync(path.join(big, 'paused.md'), PAUSED);
  assert.deepEqual(named(big, 'engineer'), [rule('pause'), rule('more-roles')]);
});

// --- 2.0.0: the lead works a new task out by rules of their own, and shows pages the brief leaves out ---
test("2.0.0: the lead's brief names the requirements rules while the task has no plan", () => {
  const rule = (name) => path.join(__dirname, '..', 'rules', `${name}.md`);
  const LINE = /^Rules this task needs beyond RULES\.md, each read once and again after a compaction: (.+)$/m;
  const named = (dir, who) => ((LINE.exec(build(dir, who)) || [])[1] || '').split(', ').filter(Boolean);
  // A task folder that is there and has no plan yet (folder() makes the folder with its first file).
  const young = () => folder({ 'notes.md': 'a frog face\n' });
  assert.deepEqual(named(young(), 'lead'), [rule('requirements')]);
  assert.deepEqual(named(young(), 'engineer'), []);
  assert.deepEqual(named(folder({ 'plan.md': PLAN }), 'lead'), []);
});

test('2.0.0: the brief does not list the folder of the pages', () => {
  const dir = folder({ 'plan.md': PLAN });
  fs.mkdirSync(path.join(dir, '.superpowers', 'brainstorm', '12-34', 'content'), { recursive: true });
  fs.writeFileSync(path.join(dir, '.superpowers', 'brainstorm', '12-34', 'content', 'design.html'), '<h2>x</h2>');
  fs.mkdirSync(path.join(dir, 'evidence'));
  const text = build(dir, 'engineer');
  assert.doesNotMatch(text, /\.superpowers/);
  assert.match(text, /- evidence\//);
});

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
