// The goal of a task, its finish line, the Later list and the progress block (goal.js), and the hooks that hold them.
require('./test-tmp.js');
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const { handle, readState } = require('./role-hook.js');
const { parse, ideas, refusal, progress } = require('./goal.js');
const status = require('./status.js');
const report = require('./report.js');
const cleanup = require('./cleanup.js');

const HEAD = 'Start: approved by the user\nBase commit: none\nUncommitted at start: clean\nTeammates: default\n';
const GOAL = `${HEAD}Goal: The watch face shows the weather.\n\n## Done when\n- [x] 1. It builds.\n- [ ] 2. It reads the weather.\n- [ ] 3. Battery under 1% an hour.\n\n## Task\nx\n`;

let count = 0;
// A team lead with a task folder, as /crew makes it.
function lead(plan) {
  const root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'crew-goal-')));
  const repo = path.join(root, 'repo');
  fs.mkdirSync(repo);
  execFileSync('git', ['init', '-q', repo]);
  const env = { HOME: root, PATH: process.env.PATH, CLAUDE_CONFIG_DIR: path.join(root, '.claude'), CLAUDE_CODE_EXPERIMENTAL_AGENT_TEAMS: '1', CREW_REPORT: 'file' };
  const id = `90a1${String(++count).padStart(4, '0')}-aaaa-4bbb-8ccc-000000000000`;
  const send = (event, more = {}) => {
    const out = handle({ hook_event_name: event, session_id: id, cwd: repo, ...more }, env);
    return out ? JSON.parse(out) : {};
  };
  const say = (prompt) => (send('UserPromptSubmit', { prompt }).hookSpecificOutput || {}).additionalContext || '';
  say('/crew weather');
  const { dir } = readState(id, env);
  const put = (name, text) => fs.writeFileSync(path.join(dir, name), text);
  if (plan) put('plan.md', plan);
  const write = (tool, input) => (send('PreToolUse', { tool_name: tool, tool_input: { file_path: path.join(dir, 'plan.md'), ...input } }).hookSpecificOutput || {}).permissionDecisionReason || '';
  return { root, repo, env, id, dir, send, say, put, write };
}

test('the goal, its finish line and the Later list are read in the forms a lead writes them', () => {
  const g = parse(GOAL);
  assert.equal(g.goal, 'The watch face shows the weather.');
  assert.deepEqual(g.items.map((i) => [i.n, i.done, i.text]), [[1, true, 'It builds.'], [2, false, 'It reads the weather.'], [3, false, 'Battery under 1% an hour.']]);
  assert.deepEqual(parse('**Goal:** a b\n\n## Done when:\n* [X] first\n* [ ] second\n## Task\n- [ ] no item\n').items.map((i) => [i.n, i.done]), [[1, true], [2, false]]);
  assert.equal(parse('**Goal:** a b\n').goal, 'a b');
  assert.equal(parse('Start: not approved\n\n## Task\nGoal: in the text\n').goal, '', 'only above the first heading');
  assert.deepEqual(parse(null), { goal: '', items: [] });
  const { dir, put } = lead();
  assert.deepEqual(ideas(dir), []);
  put('later.md', '# Later\n- dark mode (user, 2026-12-23)\n- store page\n');
  assert.deepEqual(ideas(dir), ['dark mode (user, 2026-12-23)', 'store page']);
});

test('the start is not approved without a goal and a finish line; a task that runs already is not held', () => {
  const none = HEAD.replace('approved by the user', 'not approved') + '\n## Task\nx\n';
  const { write, put } = lead(none);
  const approve = { old_string: 'Start: not approved', new_string: 'Start: approved by the user' };
  assert.match(write('Edit', approve), /no "Goal:" line and no "## Done when" items/);
  assert.match(write('Write', { content: HEAD }), /no "Goal:" line/);
  put('plan.md', none.replace('\n## Task', 'Goal: x\n\n## Task'));
  assert.match(write('Edit', approve), /no "## Done when" items/);
  assert.equal(write('MultiEdit', { edits: [approve, { old_string: '## Task', new_string: '## Done when\n- [ ] 1. y\n\n## Task' }] }), '');
  put('plan.md', GOAL.replace('approved by the user', 'not approved'));
  assert.equal(write('Edit', approve), '');
  put('plan.md', `${HEAD}\n## Task\nx\n`);
  assert.equal(write('Edit', { old_string: '## Task', new_string: '## Change 1 (user, 2026-12-23)\nx\n\n## Task' }), '', 'approved before goals existed');
});

test('a new plan change says which "Done when" item it is for, or that it is a fix', () => {
  const { write } = lead(GOAL);
  const add = (body) => write('Edit', { old_string: '## Task\nx\n', new_string: `## Task\nx\n\n## Change 1 (user, 2026-12-23)\n${body}\n` });
  assert.match(add('QA: needed\nx'), /Change 1 has no "For:" line[\s\S]*later\.md/);
  assert.match(add('For: 9\nx'), /"For: 9"/);
  assert.match(add('For: dark mode\nx'), /"For: dark mode"/);
  assert.equal(add('For: 2\nx'), '');
  assert.equal(add('For: 2, 3\nx'), '');
  assert.equal(add('For: fix of part 1\nx'), '');
  // The change may bring its own item, when the user wants it in this task.
  assert.equal(write('Write', { content: GOAL.replace('\n## Task', '- [ ] 4. Dark mode.\n\n## Task') + '\n## Change 1 (user, 2026-12-23)\nFor: 4\nx\n' }), '');
  // One that is in the plan already is not asked again.
  assert.equal(refusal(`${GOAL}\n## Change 1 (user, x)\nold\n`, `${GOAL}\n## Change 1 (user, x)\nold, edited\n`), '');
});

test('the task is not closed while an item of its finish line is open', () => {
  const { send, put, dir } = lead(GOAL);
  const close = () => (send('PreToolUse', { tool_name: 'Write', tool_input: { file_path: path.join(dir, 'done.md'), content: 'Done: now' } }).hookSpecificOutput || {}).permissionDecisionReason || '';
  assert.match(close(), /2 "Done when" items are open: 2\. It reads the weather\., 3\. Battery/);
  put('plan.md', GOAL.replace(/- \[ \]/g, '- [x]'));
  assert.equal(close(), '');
});

test('a running task without a goal: each message of the user asks the lead to agree on one, until there is one', () => {
  const { say, put } = lead(`${HEAD}\n## Task\nx\n`);
  assert.match(say('add a dark mode'), /FOCUS: this task has no goal/);
  assert.match(say('/crew:continue'), /FOCUS: this task has no goal/);
  put('plan.md', `${HEAD}Goal: none\n\n## Task\nx\n`);
  assert.doesNotMatch(say('go on'), /FOCUS/, 'the user wants none');
  put('plan.md', GOAL);
  assert.doesNotMatch(say('go on'), /FOCUS/);
  put('plan.md', `${HEAD.replace('approved by the user', 'not approved')}\n## Task\nx\n`);
  assert.doesNotMatch(say('go on'), /FOCUS/, 'the start asks for it');
});

const BUILD = '- [x] 1. a\n- [ ] 2. b\n\n## Review 1 by lead\nVerdict: approved\n';

test('the progress block: goal, what is done, left, now, next and later', () => {
  const { dir, put } = lead(`${GOAL}\n## Change 1 (user, 2026-12-23): offline cache\nFor: 2\nx\n\n## Change 2 (user, 2026-12-23): icons\nFor: 2\ny\n`);
  put('impl-checklist.md', BUILD);
  put('later.md', '- dark mode\n- store page\n');
  const text = progress(dir);
  assert.match(text, /^Goal {3}The watch face shows the weather\.$/m);
  assert.match(text, /^Done {3}1 of 3 · ✓ It builds\.$/m);
  assert.match(text, /^Left {3}☐ It reads the weather\. · ☐ Battery under 1% an hour\.$/m);
  assert.match(text, /^Work {3}0 of 3 done$/m);
  assert.match(text, /^Now {4}the first build: building 1\/2 \(engineer-alex\)$/m);
  assert.match(text, /^Next {3}change 1 offline cache · change 2 icons$/m);
  assert.match(text, /^Later {2}2 ideas, not in this task$/m);
  put('impl-checklist.md', `${BUILD}\n## Implementation done\n\n## Change 1\n- [x] a\n\n## Change 1 done\n`);
  put('qa-report.md', 'Verdict: pass\nChange 1: pass\n');
  assert.match(progress(dir), /^Work {3}2 of 3 done$/m);
});

test('a turn of the lead ends with the progress block when it changed, and only then', () => {
  const { dir, put, send, env, repo } = lead(GOAL.replace('approved by the user', 'not approved'));
  assert.deepEqual(send('Stop'), {}, 'nothing before the start');
  put('plan.md', GOAL);
  assert.match(send('Stop').systemMessage, /^Goal {3}The watch/m);
  assert.deepEqual(send('Stop'), {}, 'nothing changed');
  put('impl-checklist.md', BUILD);
  assert.match(send('Stop').systemMessage, /building 1\/2/);
  assert.deepEqual(send('Stop'), {});
  assert.equal(handle({ hook_event_name: 'Stop', session_id: '99999999-aaaa-4bbb-8ccc-000000000000', cwd: repo }, env), '', 'a session with no role');
  assert.ok(fs.existsSync(path.join(dir, 'idle', 'progress')));
});

test('the status bar, the board, /crew:status and the dashboard carry the goal', () => {
  const { dir, put, say } = lead(GOAL);
  put('impl-checklist.md', BUILD);
  put('later.md', '- dark mode\n');
  const st = status.status(dir);
  assert.match(status.line(st), /^weather building · goal 1\/3/);
  assert.match(status.board(st), /\nGoal {3}The watch face shows the weather\.\nDone {3}1 of 3/);
  const data = report.board(dir);
  assert.equal(data.goal, 'The watch face shows the weather.');
  assert.deepEqual(data.items.map((i) => i.done), [true, false, false]);
  assert.deepEqual(data.later, ['dark mode']);
  assert.match(report.report(dir), /id="goal"/);
  assert.match(say('/crew:status'), /^Progress:\nGoal {3}The watch[\s\S]*^Later {2}1 idea, not in this task$/m);
  put('plan.md', `${HEAD}\n## Task\nx\n`);
  assert.doesNotMatch(status.line(status.status(dir)), /goal/);
  assert.doesNotMatch(status.board(status.status(dir)), /^Goal/m);
});

test('the Later list goes along to the next task, and a clean-up says that it would be lost', () => {
  const { dir, put, say, id, env, repo } = lead(GOAL.replace(/- \[ \]/g, '- [x]'));
  put('later.md', '- dark mode\n');
  put('impl-checklist.md', `${BUILD}\n## Implementation done\n`);
  put('qa-report.md', 'Verdict: pass\n');
  put('cleanup-engineer.md', 'Cleaned: now\n');
  put('cleanup-qa.md', 'Cleaned: now\n');
  assert.match(say('go on'), /CREW CLOSE[\s\S]*1 idea in later\.md/);
  put('done.md', 'Done: now\n');
  assert.match(cleanup.note(repo, 'weather', id, env), /Later list: 1 idea/);
  const note = say('/crew:new-task dark-mode');
  const next = readState(id, env).dir;
  assert.notEqual(next, dir);
  assert.equal(fs.readFileSync(path.join(next, 'later.md'), 'utf8'), '- dark mode\n');
  assert.match(note, /later\.md/);
});

test('the "For:" line of a change is never its title', () => {
  const { titleOf } = require('./report.js');
  assert.equal(titleOf(' (user, 2026-12-23)', 'For: 3\nQA: needed\nKeep the last weather.\n'), 'Keep the last weather.');
});

test('the rules, the role texts and the Codex prompt carry the goal', () => {
  const text = (...p) => fs.readFileSync(path.join(__dirname, '..', ...p), 'utf8');
  const rules = text('RULES.md');
  for (const part of ['\n## The goal\n', '## Done when', 'later.md', '## Noticed', '## Later (was change <n>)', 'Goal: none']) assert.ok(rules.includes(part), part);
  assert.doesNotMatch(rules, /every new wish is a plan change/);
  assert.equal(rules.match(/^ *For: <number of the Done when item> \| fix of/gm).length, 2, 'both templates');
  for (const f of [['skills', 'lead', 'SKILL.md'], ['skills', 'crew', 'SKILL.md'], ['skills', 'continue', 'SKILL.md'], ['codex', 'skills', 'crew', 'SKILL.md']]) assert.match(text(...f), /later\.md/, f.join('/'));
  for (const role of ['engineer', 'qa']) assert.match(text('agents', `${role}.md`), /under `## Noticed`/, role);
});

test('while QA tests, the progress block names QA', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'goal-qa-'));
  fs.writeFileSync(path.join(dir, 'plan.md'), 'Start: approved by the user\n');
  fs.writeFileSync(path.join(dir, 'impl-checklist.md'), '- [x] 1. a\n\n## Review 1 by lead\nVerdict: approved\n\n## Implementation done\n');
  fs.writeFileSync(path.join(dir, 'test-checklist.md'), '- [ ] T1\n\n## Review 1 by lead\nVerdict: approved\n');
  assert.match(progress(dir), /^Now    the first build: QA testing.*\(qa-quinn\)$/m);
});

test('what a lead writes a little differently is read the same', () => {
  const plan = (goal, items) => `Start: not approved\n${goal}\n\n## Done when\n${items}\n`;
  // A goal and an item that go on over the next line, and a detail box under an item.
  const p = parse(plan('Goal: The face shows the weather\nalso without the phone.\nTeammates: default', '- [x] 1. It reads\n  the weather\n  - [ ] sunny\n- [ ] 2. Battery'));
  assert.equal(p.goal, 'The face shows the weather also without the phone.');
  assert.deepEqual(p.items, [{ n: 1, done: true, text: 'It reads the weather' }, { n: 2, done: false, text: 'Battery' }]);
  assert.deepEqual(parse(plan('Goal: x', '- [ ] 1.5 s cold start\n- [ ] 24:00 rollover')).items.map((i) => i.text), ['1.5 s cold start', '24:00 rollover']);
  // Other numbers on the "For:" line are not items.
  const before = plan('Goal: x', '- [ ] 1. a\n- [ ] 2. b');
  for (const ok of ['2', '1, 2', '2 (user, 2026-12-23)', '2. It reads in 500 ms', 'item 2', '1 and 2', 'fix of change 9']) assert.equal(refusal(before, `${before}\n## Change 1\nFor: ${ok}\n`), '', ok);
  assert.equal(refusal(before, `${before}\n## Change 1\n**For:** 2\n`), '');
  for (const no of ['dark mode v2', '3', '1, 7']) assert.match(refusal(before, `${before}\n## Change 1\nFor: ${no}\n`), /names no "Done when" item/, no);
});

test('a paused task says so, a goal without items is asked about, and a failed change is not the first build', () => {
  const { focusLine } = require('./goal.js');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'goal-more-'));
  const put = (files) => { for (const [n, t] of Object.entries(files)) fs.writeFileSync(path.join(dir, n), t); };
  const OK = '\n## Review 1 by lead\nVerdict: approved\n\n';
  put({ 'plan.md': 'Start: approved by the user\nGoal: x\n', 'impl-checklist.md': `- [x] 1. a\n${OK}## Implementation done\n` });
  assert.match(focusLine(dir), /no "Done when" items/);
  put({ 'plan.md': 'Start: approved by the user\nGoal: none\n' });
  assert.equal(focusLine(dir), '');
  put({
    'plan.md': 'Start: approved by the user\n\n## Change 1: cache\nx\n',
    'impl-checklist.md': `- [x] 1. a\n${OK}## Implementation done\n\n## Change 1\n- [x] a\n- [x] b\n\n## Review 2 by lead (Change 1)\nVerdict: approved\n\n## Change 1 done\n`,
    'test-checklist.md': `- [ ] T1\n${OK}## Change 1\n- [ ] T2\n- [ ] T3\n\n## Review 2 by lead (Change 1)\nVerdict: approved\n`,
  });
  assert.match(progress(dir), /change 1 cache: QA testing \(qa-quinn\)/, 'no count of the engineer\'s steps while QA tests');
  put({ 'qa-report.md': 'Verdict: fail\n' });
  const later = Date.now() / 1000 + 60;
  fs.utimesSync(path.join(dir, 'qa-report.md'), later, later);
  assert.match(progress(dir), /^Work {3}0 of 2 done/m, 'nothing says that the first build ever passed');
  put({ 'cleanup-engineer.md': 'Cleaned: now\n' });
  assert.match(progress(dir), /^Work {3}1 of 2 done\nNow {4}change 1 cache: QA failed/m);
  assert.match(focusLine(dir), /^FOCUS/);
  put({ 'paused.md': 'Paused: now\n' });
  assert.equal(focusLine(dir), '');
  assert.match(progress(dir), /^Paused \/crew:continue goes on$/m);
});

test('files written through the shell, past the check of the file tools, are held by what they say', () => {
  const { focusLine } = require('./goal.js');
  const { stage } = require('./continue.js');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'goal-shell-'));
  const put = (files) => { for (const [n, t] of Object.entries(files)) fs.writeFileSync(path.join(dir, n), t); };
  const OK = '\n## Review 1 by lead\nVerdict: approved\n\n';
  const plan = (box) => `Start: approved by the user\nGoal: x\n\n## Done when\n- [x] 1. a\n- [${box}] 2. b\n`;
  put({ 'plan.md': plan(' '), 'impl-checklist.md': `- [x] 1. a\n${OK}## Implementation done\n`, 'test-checklist.md': `- [ ] T1\n${OK}`, 'qa-report.md': 'Verdict: pass\n', 'done.md': 'Done: now by the lead\n' });
  assert.equal(stage(dir).passed, true);
  assert.equal(stage(dir).closed, false, 'an open item: done.md does not close it');
  assert.match(stage(dir).text, /not closed by the lead \("Done when" items open\)/);
  put({ 'plan.md': plan('x'), 'done.md': 'Done: now by the lead\n' });
  assert.equal(stage(dir).closed, true);
  // A change that says no item, until its engineer has steps for it.
  put({ 'plan.md': `${plan('x')}\n## Change 1 (user, today): dark theme\nQA: needed\nx\n` });
  assert.match(focusLine(dir), /^FOCUS: Change 1 has no "For:" line/);
  put({ 'plan.md': `${plan('x')}\n## Change 1 (user, today): b again\nFor: 2\nx\n` });
  assert.equal(focusLine(dir), '');
});
