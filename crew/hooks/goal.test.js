// The goal of a task, its finish line, the Later list and the progress block (goal.js), and the hooks that hold them.
require('./test-tmp.js');
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const { handle, readState } = require('./role-hook.js');
const { userDocs } = require('./test-docs.js');
const { parse, ideas, refusal, progress } = require('./goal.js');
const status = require('./status.js');
const report = require('./report.js');
const cleanup = require('./cleanup.js');

const HEAD = 'Start: approved by the user\nBase commit: none\nUncommitted at start: clean\nTeammates: default\n';
const GOAL = `${HEAD}Goal: The watch face shows the weather.\n\n## Done when\n- [x] 1. It builds.\n- [ ] 2. It reads the weather.\n- [ ] 3. Battery under 1% an hour.\n\n## Task\nx\n`;

let count = 0;
// A team lead with a task folder, as /crew makes it.
function lead(plan, command = '/crew weather') {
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
  // The note for the model, or what the plugin shows the user by itself (/crew:status since 1.9.0).
  const say = (prompt) => {
    const out = send('UserPromptSubmit', { prompt });
    return out.continue === false ? out.systemMessage : (out.hookSpecificOutput || {}).additionalContext || '';
  };
  say(command);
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

const NOT = (plan) => plan.replace('approved by the user', 'not approved');
const Q = 'Start Crew task weather?';
const OPTS = [{ label: 'Start (Recommended)' }, { label: 'Not yet' }];
const ask = (l, questions, more = {}) => (l.send('PreToolUse', { tool_name: 'AskUserQuestion', tool_input: { questions }, ...more }).hookSpecificOutput || {}).permissionDecisionReason || '';
const answer = (l, answers, more = {}) =>
  (l.send('PostToolUse', { tool_name: 'AskUserQuestion', tool_input: { questions: Object.keys(answers).map((question) => ({ question, options: OPTS })) }, tool_response: { answers }, ...more }).hookSpecificOutput || {}).additionalContext || '';
const first = (l) => fs.readFileSync(path.join(l.dir, 'plan.md'), 'utf8').split('\n')[0];

test('the start: the plugin writes the approval after the user picks Start, and the lead cannot write it', () => {
  const l = lead(NOT(GOAL));
  const approve = { old_string: 'Start: not approved', new_string: 'Start: approved by the user' };
  assert.match(l.write('Edit', approve), /Start Crew task weather\?/);
  assert.match(l.write('Write', { content: GOAL }), /Start Crew task weather\?/);
  assert.match(l.write('MultiEdit', { edits: [approve, { old_string: '## Task', new_string: '## Notes\ny\n\n## Task' }] }), /the plugin writes that line/);
  assert.equal(ask(l, [{ question: Q, options: OPTS }]), '');
  assert.equal(answer(l, { [Q]: 'Not yet' }), '');
  assert.equal(answer(l, { [Q]: 'Start tomorrow' }), '', 'typed text is no approval');
  assert.equal(answer(l, { [Q]: 'Start' }, { agent_id: 'a1', agent_type: 'general-purpose' }), '', 'a subagent approves nothing');
  assert.equal(first(l), 'Start: not approved');
  assert.match(answer(l, { 'Which model for the teammates?': 'Opus medium', [Q]: 'Start (Recommended)' }), /^CREW START: the user approved/);
  assert.equal(first(l), 'Start: approved by the user');
  assert.equal(fs.readFileSync(path.join(l.dir, 'plan.md'), 'utf8'), GOAL, 'only the first line changed');
  assert.match(ask(l, [{ question: Q, options: OPTS }]), /approved already/);
  assert.equal(answer(l, { [Q]: 'Start' }), '', 'nothing to write twice');
  assert.equal(l.write('Edit', { old_string: '## Task\nx\n', new_string: '## Task\ny\n' }), '', 'an approved plan is edited as before');
  // A task that was approved before goals existed is not held.
  const old = lead(`${HEAD}\n## Task\nx\n`);
  assert.equal(old.write('Edit', { old_string: '## Task', new_string: '## Change 1 (user, 2026-12-23)\nx\n\n## Task' }), '');
});

test('the start is not asked while it cannot be approved, or in a form the plugin cannot read', () => {
  const none = NOT(HEAD) + '\n## Task\nx\n';
  const l = lead(none);
  const start = [{ question: Q, options: OPTS }];
  assert.match(ask(l, start), /no "Goal:" line and no "## Done when" items/);
  l.put('plan.md', none.replace('\n## Task', 'Goal: x\n\n## Task'));
  assert.match(ask(l, start), /no "## Done when" items/);
  l.put('plan.md', NOT(GOAL));
  assert.equal(ask(l, start), '');
  assert.equal(ask(l, [{ question: 'Which model for the teammates?', options: [{ label: 'Opus' }] }]), '', 'another dialog is not held');
  assert.match(ask(l, [{ question: 'Start Crew task wether?', options: OPTS }]), /exactly "Start Crew task weather\?"/);
  assert.match(ask(l, [{ question: Q, options: [{ label: 'Go' }, { label: 'Not yet' }] }]), /"Start" and "Not yet"/);
  // A start asked in other words would lose the user's click: it is sent back to the exact form too.
  assert.match(ask(l, [{ question: 'Approve the start of weather?', options: [{ label: 'Approve' }, { label: 'Not yet' }] }]), /exactly "Start Crew task weather\?"/);
  assert.match(ask(l, [{ question: 'Ready?', options: OPTS }]), /exactly "Start Crew task weather\?"/);
  assert.equal(ask(l, start, { agent_id: 'a1', agent_type: 'general-purpose' }), '', 'a subagent is not the lead');
  // The dialog had the start question and its answer did not come back with it: the lead hears that, and writes nothing.
  assert.match((l.send('PostToolUse', { tool_name: 'AskUserQuestion', tool_input: { questions: start }, tool_response: {} }).hookSpecificOutput || {}).additionalContext || '', /^CREW START: not written[\s\S]*no answer/);
  // The plan loses its goal while the dialog is open: nothing is written, and the lead is told why.
  l.put('plan.md', none);
  assert.match(answer(l, { [Q]: 'Start' }), /^CREW START: not written[\s\S]*no "Goal:" line/);
  assert.equal(first(l), 'Start: not approved');
  fs.rmSync(path.join(l.dir, 'plan.md'));
  assert.match(ask(l, start), /plan\.md/);
  // A task that still runs under its working name is named first.
  fs.mkdirSync(path.join(l.dir, 'idle'), { recursive: true });
  fs.writeFileSync(path.join(l.dir, 'idle', 'unnamed'), '');
  l.put('plan.md', NOT(GOAL));
  assert.match(ask(l, start), /name/);
});

test('once the start is approved, a dialog that only looks like a start is not held', () => {
  const l = lead(GOAL);
  assert.equal(ask(l, [{ question: 'Start the 24 h soak test now?', options: [{ label: 'Start' }, { label: 'Later' }] }]), '');
  assert.equal(ask(l, [{ question: 'Do you approve the start of the staging deploy?', options: [{ label: 'Yes' }, { label: 'No' }] }]), '');
  assert.match(ask(l, [{ question: Q, options: OPTS }]), /approved already/);
  // Before the approval such a dialog is sent back, and the refusal says how another question is worded.
  const open = lead(NOT(GOAL));
  assert.match(ask(open, [{ question: 'Start the 24 h soak test now?', options: [{ label: 'Start' }, { label: 'Later' }] }]), /exactly "Start Crew task weather\?"[\s\S]*not about the start[\s\S]*no option labelled "Start"/);
});

test('the goal is asked for whatever blank stands before the first line, and on a task that came from another host', () => {
  const none = NOT(HEAD) + '\n## Task\nx\n';
  const start = [{ question: Q, options: OPTS }];
  for (const blank of [' ', '\t', '\uFEFF']) {
    const l = lead(blank + none);
    assert.match(ask(l, start), /no "Goal:" line/, JSON.stringify(blank));
    assert.match(answer(l, { [Q]: 'Start' }), /^CREW START: not written[\s\S]*no "Goal:" line/);
    assert.equal(first(l).trim(), 'Start: not approved');
  }
  // On Claude Code the lead could never approve such a plan, transferred or not: that stays.
  const moved = lead(none);
  fs.writeFileSync(path.join(moved.dir, '.transferred'), '');
  assert.match(ask(moved, start), /no "Goal:" line/);
});

test('a start question that comes with its answer filled in is refused: the user gives the answer', () => {
  const l = lead(NOT(GOAL));
  const start = [{ question: Q, options: OPTS }];
  assert.match(ask(l, start, { tool_input: { questions: start, answers: { [Q]: 'Start' } } }), /no "answers"/);
  assert.equal(ask(l, start, { tool_input: { questions: start, answers: {} } }), '');
});

test('on an onboarded task the start note holds the spawn until the old terminals are closed', () => {
  const l = lead(NOT(GOAL), '/crew:onboard weather');
  assert.equal(readState(l.id, l.env).adopt, true);
  const note = answer(l, { [Q]: 'Start' });
  assert.match(note, /^CREW START: the user approved/);
  assert.match(note, /Spawn nobody yet[\s\S]*old sessions' terminals are closed/);
  assert.doesNotMatch(note, /then spawn the engineer and then QA with/);
});

test('the rules and the role texts tell the lead to ask the start in the dialog, and never to write the approval', () => {
  const text = (...p) => fs.readFileSync(path.join(__dirname, '..', ...p), 'utf8').replace(/\s+/g, ' ');
  const texts = [text('RULES.md'), text('skills', 'crew', 'SKILL.md'), text('skills', 'lead', 'SKILL.md'), text('hooks', 'role-hook.js')];
  for (const t of texts.slice(0, 2)) assert.match(t, /exactly `Start Crew task <task>\?`[^.]*`Start` and `Not yet`/);
  assert.match(texts[2], /ask the start \("The flow", step 1\)/);
  for (const t of texts) assert.doesNotMatch(t, /change the (first )?line to `Start: approved|write that line as the first line|record the approval/);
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

test('done.md does not close a task while a clean-up file is owed, however it was written; an older close stays', () => {
  const { stage, uncleaned } = require('./continue.js');
  const l = lead(GOAL.replace(/- \[ \]/g, '- [x]'));
  l.put('impl-checklist.md', '- [x] 1. a\n\n## Review 1 by lead\nVerdict: approved\n## Implementation done\n');
  l.put('test-checklist.md', '- [x] T1\n\n## Review 1 by lead\nVerdict: approved\n');
  l.put('qa-report.md', 'Verdict: pass\n');
  l.put('done.md', 'Done: now by the lead\n');
  assert.deepEqual(uncleaned(l.dir), ['engineer-alex', 'qa-quinn']);
  assert.equal(stage(l.dir).passed, true);
  assert.equal(stage(l.dir).closed, false);
  assert.match(stage(l.dir).text, /not closed by the lead \(clean-up owed: engineer-alex, qa-quinn\)/);
  assert.match(l.say('where are we'), /CREW CLOSE: [\s\S]*done\.md is there[\s\S]*clean-up/);
  // Closed before the rule: read as before.
  const old = new Date(Date.UTC(2026, 11, 23, 12));
  fs.utimesSync(path.join(l.dir, 'done.md'), old, old);
  for (const f of ['qa-report.md', 'plan.md']) fs.utimesSync(path.join(l.dir, f), new Date(old - 60000), new Date(old - 60000));
  assert.equal(stage(l.dir).closed, true);
  // From the release on: the files close it, with no new done.md.
  const now = new Date();
  fs.utimesSync(path.join(l.dir, 'done.md'), now, now);
  assert.equal(stage(l.dir).closed, false);
  l.put('cleanup-engineer.md', 'Cleaned: 2026-12-24 10:00 by engineer\n');
  l.put('cleanup-qa.md', 'Cleaned: 2026-12-24 10:01 by qa\n');
  assert.equal(stage(l.dir).closed, true);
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

// The lead's team as Claude Code records it: who works now (true) and who sits still (false).
const teamOf = ({ env, id }, members) => {
  const file = path.join(env.CLAUDE_CONFIG_DIR, 'teams', `session-${id.slice(0, 8)}`, 'config.json');
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, JSON.stringify({ members: [{ name: 'team-lead' }, ...Object.entries(members).map(([name, isActive], i) => ({ name, isActive, tmuxPaneId: `%${i + 1}` }))] }));
};
const STEPS = '- [ ] 1. a\n- [ ] 2. b\n';
const CASES = '- [ ] T1 a\n\n## Review 1 by lead\nVerdict: approved\n';
let clock = Date.now();
// Written a second after the last one: a step is told apart by the time of its file.
const later = (l, name, text) => {
  l.put(name, text);
  clock += 1000;
  fs.utimesSync(path.join(l.dir, name), clock / 1000, clock / 1000);
};

test('a lead that stops on a question without an answer is sent back, once for each state of the file', () => {
  const l = lead(GOAL);
  teamOf(l, { 'engineer-alex': true, 'qa-quinn': false });
  l.put('impl-checklist.md', BUILD);
  l.put('test-checklist.md', CASES);
  later(l, 'questions-engineer.md', '## Question 1\nQuestion: a or b?\n');
  const out = l.send('Stop');
  assert.equal(out.decision, 'block', 'also while the asker works on');
  assert.match(out.reason, /^CREW: this turn does not end yet\. On task weather a step of yours is open, an answer: engineer-alex has a question without an answer in questions-engineer\.md\./);
  assert.match(out.reason, /ask the user with AskUserQuestion[\s\S]*never the engineer's or QA's[\s\S]*not sent back twice for the same step\.$/);
  assert.equal(out.systemMessage, undefined);
  assert.match(l.send('Stop').systemMessage, /^Goal {3}The watch/m, 'the same step again: the turn ends, with the progress block');
  assert.deepEqual(l.send('Stop'), {});
  later(l, 'questions-engineer.md', '## Question 1\nQuestion: a or b?\nAnswer 1: a, from the plan\n\n## Question 2\nQuestion: c?\n');
  assert.equal(l.send('Stop').decision, 'block', 'a new question');
  later(l, 'questions-engineer.md', '## Question 1\nAnswer 1: a\n\n## Question 2\nAnswer 2: c\n');
  assert.equal(l.send('Stop').decision, undefined);
  // A question that stays open, because it waits for the user, does not take the other steps along.
  later(l, 'questions-qa.md', '## Question 1\nQuestion: d?\n');
  assert.match(l.send('Stop').reason, /an answer: qa-quinn/);
  later(l, 'impl-checklist.md', `${BUILD}\n## Implementation done\n`);
  later(l, 'plan.md', `${GOAL}\n## Change 1 (user, 2026-12-23): icons\nFor: 2\ny\n`);
  later(l, 'impl-checklist.md', `${BUILD}\n## Implementation done\n\n## Change 1\n- [ ] icons\n`);
  assert.equal(l.send('Stop').decision, undefined, 'the engineer works');
  teamOf(l, { 'engineer-alex': false, 'qa-quinn': false });
  assert.match(l.send('Stop').reason, /a review: engineer-alex waits for your review of impl-checklist\.md/, 'the question is still open');
  assert.equal(l.send('Stop').decision, undefined, 'both were named once');
  assert.equal(fs.readFileSync(path.join(l.dir, 'idle', 'owed'), 'utf8').split('\n').length, 2);
});

test('a lead is sent back to a review only when the author sits still, for steps, cases and the cases of a change', () => {
  const l = lead(GOAL);
  l.put('impl-checklist.md', STEPS);
  assert.equal(l.send('Stop').decision, undefined, 'in three terminals nobody is known to sit still');
  teamOf(l, { 'engineer-alex': true, 'qa-quinn': true });
  assert.equal(l.send('Stop').decision, undefined, 'the engineer may still be writing them');
  teamOf(l, { 'engineer-alex': false, 'qa-quinn': true });
  assert.match(l.send('Stop').reason, /a review: engineer-alex waits for your review of impl-checklist\.md\. Read it against plan\.md, append your verdict and send the notice\./);
  assert.equal(l.send('Stop').decision, undefined);
  later(l, 'impl-checklist.md', `${STEPS}\n## Review 1 by lead\nVerdict: rejected\n`);
  assert.equal(l.send('Stop').decision, undefined, 'rejected: the next step is the engineer\'s');
  later(l, 'impl-checklist.md', BUILD);
  later(l, 'test-checklist.md', '- [ ] T1 a\n');
  assert.equal(l.send('Stop').decision, undefined, 'QA works');
  teamOf(l, { 'engineer-alex': true, 'qa-quinn': false });
  assert.match(l.send('Stop').reason, /a review: qa-quinn waits for your review of test-checklist\.md\./);
  later(l, 'test-checklist.md', CASES);
  assert.equal(l.send('Stop').decision, undefined);
  // The change: the engineer's steps, then QA's cases, each with a review of its own.
  teamOf(l, { 'engineer-alex': false, 'qa-quinn': false });
  l.put('plan.md', `${GOAL}\n## Change 1 (user, 2026-12-23): icons\nFor: 2\nQA: needed\ny\n`);
  assert.equal(l.send('Stop').decision, undefined, 'a change nobody has written steps for');
  later(l, 'impl-checklist.md', `${BUILD}\n## Implementation done\n\n## Change 1\n- [ ] icons\n`);
  assert.match(l.send('Stop').reason, /engineer-alex waits for your review of impl-checklist\.md/);
  later(l, 'impl-checklist.md', `${BUILD}\n## Implementation done\n\n## Change 1\n- [ ] icons\n\n## Review 2 by lead (Change 1)\nVerdict: approved\n`);
  assert.equal(l.send('Stop').decision, undefined);
  later(l, 'test-checklist.md', `${CASES}\n## Change 1\n- [ ] T2 icons\n`);
  assert.match(l.send('Stop').reason, /qa-quinn waits for your review of test-checklist\.md/);
  later(l, 'test-checklist.md', `${CASES}\n## Change 1\n- [ ] T2 icons\n\n## Review 2 by lead (Change 1)\nVerdict: approved\n`);
  assert.equal(l.send('Stop').decision, undefined);
});

test('a lead that closed through the shell and stopped its team is sent back to the close when its turn ends', () => {
  for (const team of [{}, null]) {
    const l = lead(GOAL.replace(/- \[ \]/g, '- [x]'));
    if (team) teamOf(l, team);
    l.put('impl-checklist.md', `${BUILD}\n## Implementation done\n`);
    l.put('test-checklist.md', CASES);
    later(l, 'qa-report.md', 'Verdict: pass\n');
    // Written past the file tools, with both clean-up files owed: the task is not closed, and nobody is at work on them.
    later(l, 'done.md', 'Done: now by the lead\n');
    assert.equal(status.status(l.dir).stage, 'passed, not closed');
    assert.match(l.send('Stop').reason || '', /the close:/, team ? 'both stopped' : 'no team left');
  }
});

test('a lead is sent back to a run QA could not make and to the close, and waits while a clean-up is written', () => {
  const l = lead(GOAL.replace(/- \[ \]/g, '- [x]'));
  teamOf(l, { 'engineer-alex': false, 'qa-quinn': false });
  l.put('impl-checklist.md', `${BUILD}\n## Implementation done\n`);
  l.put('test-checklist.md', CASES);
  later(l, 'qa-report.md', 'Verdict: blocked\nNo test command.\n');
  assert.match(l.send('Stop').reason, /a blocked run: qa-quinn could not run the tests \(qa-report\.md says what it tried\)\. Take it to the user with AskUserQuestion, then tell qa-quinn what they said\./);
  assert.equal(l.send('Stop').decision, undefined, 'asked once: QA runs again with the answer');
  later(l, 'qa-report.md', 'Verdict: fail\nT1 fails.\n');
  assert.equal(l.send('Stop').decision, undefined, 'a failed run goes to the engineer');
  later(l, 'qa-report.md', 'Verdict: pass\n');
  assert.match(l.send('Stop').reason, /the close: QA has passed and no change is open\. Do the clean-up and the close \("Clean up" and "Close", in the rules\)\./);
  assert.equal(l.send('Stop').decision, undefined);
  // The same report: the teammates write their clean-up files, and then the close itself is due.
  teamOf(l, { 'engineer-alex': true, 'qa-quinn': false });
  assert.equal(l.send('Stop').decision, undefined, 'the engineer cleans up');
  later(l, 'cleanup-engineer.md', 'Cleaned: now\n');
  later(l, 'cleanup-qa.md', 'Cleaned: now\n');
  teamOf(l, { 'engineer-alex': false, 'qa-quinn': false });
  assert.match(l.send('Stop').reason, /the close:/, 'everything is there for the close');
  assert.equal(l.send('Stop').decision, undefined);
  later(l, 'done.md', 'Done: all of it\n');
  assert.equal(status.status(l.dir).stage, 'done');
  later(l, 'questions-qa.md', '## Question 1\nQuestion: left open?\n');
  assert.equal(l.send('Stop').decision, undefined, 'closed: an old question holds nobody');
});

test('a lead is never sent back while the task is paused, moved or led by another session, nor before the start', () => {
  const open = (plan = GOAL) => {
    const l = lead(plan);
    teamOf(l, { 'engineer-alex': false, 'qa-quinn': false });
    l.put('impl-checklist.md', STEPS);
    return l;
  };
  assert.equal(open().send('Stop').decision, 'block', 'the case itself');
  const paused = open();
  require('./pause.js').mark(paused.dir);
  assert.equal(paused.send('Stop').decision, undefined, '/crew:pause, and with it /crew:restart, /crew:handoff and /crew:migrate');
  const moved = open();
  moved.put('teleported.md', 'Teleported to builder 2026-12-23 10:00\n');
  assert.equal(moved.send('Stop').decision, undefined);
  assert.deepEqual(open(GOAL.replace('approved by the user', 'not approved')).send('Stop'), {});
  const sub = open();
  assert.equal(handle({ hook_event_name: 'Stop', session_id: sub.id, cwd: sub.repo, agent_id: 'a1' }, sub.env), '', 'a subagent of the lead');
  // Another session took the task over: the older lead is left alone, the newer one is held.
  const two = open();
  const next = '90a19999-aaaa-4bbb-8ccc-000000000000';
  const record = (id) => path.join(two.env.CLAUDE_CONFIG_DIR, 'crew-roles', `${id}.json`);
  fs.copyFileSync(record(two.id), record(next));
  fs.utimesSync(record(next), (Date.now() + 60000) / 1000, (Date.now() + 60000) / 1000);
  assert.equal(two.send('Stop').decision, undefined, 'not the live lead');
  teamOf({ env: two.env, id: next }, { 'engineer-alex': false, 'qa-quinn': false });
  assert.equal(JSON.parse(handle({ hook_event_name: 'Stop', session_id: next, cwd: two.repo }, two.env)).decision, 'block');
  // Whatever goes wrong in the check, the turn ends as before.
  const odd = open();
  fs.mkdirSync(path.join(odd.dir, 'idle', 'owed'), { recursive: true });
  assert.equal(odd.send('Stop').decision, undefined);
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
  // 1.9.0: the second template of a change stands with the rules for more than one engineer (rules/more-roles.md).
  const more = text('rules', 'more-roles.md');
  assert.doesNotMatch(rules + more, /every new wish is a plan change/);
  for (const t of [rules, more]) assert.equal(t.match(/^ *For: <number of the Done when item> \| fix of/gm).length, 1, 'both templates');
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
  // Each role that worked has cleaned up: a close is read with its clean-up files (1.8.1).
  put({ 'plan.md': plan('x'), 'cleanup-engineer.md': 'Cleaned: 2026-12-23 09:58 by engineer\n', 'cleanup-qa.md': 'Cleaned: 2026-12-23 09:59 by qa\n', 'done.md': 'Done: now by the lead\n' });
  assert.equal(stage(dir).closed, true);
  // A change that says no item, until its engineer has steps for it.
  put({ 'plan.md': `${plan('x')}\n## Change 1 (user, today): dark theme\nQA: needed\nx\n` });
  assert.match(focusLine(dir), /^FOCUS: Change 1 has no "For:" line/);
  put({ 'plan.md': `${plan('x')}\n## Change 1 (user, today): b again\nFor: 2\nx\n` });
  assert.equal(focusLine(dir), '');
});

test('1.8.2: a wish the user types to a teammate is not built there, and reaches the lead in the user\'s words', () => {
  const text = (...p) => fs.readFileSync(path.join(__dirname, '..', ...p), 'utf8').replace(/\s+/g, ' ');
  const rules = text('RULES.md');
  assert.match(rules, /\*\*A wish typed to a teammate\.\*\*/);
  assert.match(rules, /"stop" or "wait" is obeyed at once/);
  assert.match(rules, /not built from there, also when it is small, looks harmless and the user asks for it directly/);
  // The entry says by itself who decides it, and "Questions" names the exception: the plan never answers such a wish.
  assert.match(rules, /`Question: the user typed to me: "<their words>"`, `Options: the lead confirms it with the user`/);
  assert.match(rules, /asks the user whether the wish is theirs, always: a teammate's report is not the user's word/);
  assert.match(rules, /A wish the user typed to a teammate \("Plan changes"\) is the exception: the plan never decides it/);
  for (const role of ['engineer', 'qa']) {
    const agent = text('agents', `${role}.md`);
    assert.match(agent, /A wish the user types to you directly is not (built|built or tested) from here/, role);
    assert.ok(agent.includes(`questions-${role}.md\` in their own words`), role);
    assert.match(agent, /the user's own rule for this team/, role);
    assert.match(agent, /obey "stop" or "wait" at once/, role);
    // Review of 1.8.2. A run is a wish too, and showing what is there is an answer.
    assert.match(agent, /neither is a run your approved (steps|cases) do not have/, role);
    // The entry itself tells the lead to ask: a teammate that has only this text left still writes the line.
    assert.ok(agent.includes('with `Options: the lead confirms it with the user`'), role);
    // A hold has an end, and no notice is it.
    assert.match(agent, /Then hold until the user says to go on, to you or through `team-lead`: no other notice lifts it\. Tell `team-lead` once that the user holds you/, role);
    // The role text is all a three-terminal teammate keeps after a restore: it carries both halves.
    const skill = text('skills', role, 'SKILL.md');
    assert.match(skill, /A wish the user types to you directly, or a run your approved (steps|cases) do not have, goes through the lead by the user's own rule/, role);
    assert.match(skill, /You still answer their questions, and "stop" or "wait" holds until they say go on/, role);
  }
  assert.match(text('agents', 'qa.md'), /not built or tested from here/);
  assert.match(text('skills', 'qa', 'SKILL.md'), /do not build or test it/);
  assert.match(rules, /showing or explaining what is already there changes nothing/);
  assert.match(rules, /A run that the approved steps do not have \(a build, a flash, a capture, a measurement\) is such a wish/);
  assert.match(rules, /The hold lasts until the user says to go on, to the teammate or through the lead: no other notice lifts it, and the teammate tells the lead in one line that the user holds it/);
  assert.match(rules, /The lead leaves a held teammate alone/);
  assert.match(userDocs().replace(/\s+/g, ' '), /"stop" or "wait" holds it until you say go on/);
});

test('1.8.2: a small request gets one line about a plain session, once, and the README says both lessons', () => {
  const text = (...p) => fs.readFileSync(path.join(__dirname, '..', ...p), 'utf8').replace(/\s+/g, ' ');
  const crew = text('skills', 'crew', 'SKILL.md');
  assert.match(crew, /\*\*A small job gets one line\.\*\*/);
  assert.match(crew, /a typo, a rename, a one-line fix/);
  // The skill's own argument is the request sentence: the name comes from the note.
  assert.match(crew, /`\/crew:cleanup <task>` \(the name of the folder in the note's `Task folder:` line\), then `\/clear`/);
  assert.match(crew, /Say it once, and do not wait for an answer to it/);
  // Seen live: said in a note between tool calls, the line is gone from the screen when the first question shows.
  for (const skill of [crew, text('skills', 'new-task', 'SKILL.md')]) assert.match(skill, /as the first line of the text directly above your first question to them, not in a note between tool calls/);
  assert.match(text('skills', 'new-task', 'SKILL.md'), /A small job gets its one line first/);
  // Codex has no /clear: the hint stands in the two Claude skills only.
  for (const f of ['RULES.md', ...fs.readdirSync(path.join(__dirname, '..', 'rules')).map((n) => path.join('rules', n))]) assert.doesNotMatch(text(f), /A small job gets/, f);
  const readme = userDocs().replace(/\s+/g, ' ');
  assert.match(readme, /\*\*When not to use Crew\.\*\*/);
  assert.match(readme, /\*\*When you type to a teammate\.\*\*/);
  assert.match(readme, /Not building a wish that you type to a teammate\./);
});

test('1.8.1: the README says who holds the start and the close, and the keys of Claude Code 2.1.358', () => {
  const root = path.join(__dirname, '..', '..');
  const readme = userDocs();
  const flat = readme.replace(/\s+/g, ' ');
  assert.ok(!/Shift\+Down/.test(readme + fs.readFileSync(path.join(__dirname, 'role-hook.js'), 'utf8') + fs.readFileSync(path.join(__dirname, 'doctor.js'), 'utf8')));
  assert.match(flat, /press Down, then Up and Down to select one and Enter to open it/);
  assert.match(flat, /`Start Crew task <task>\?`/);
  assert.match(flat, /the plugin writes `Start: approved by the user`/);
  assert.match(flat, /does not close the task[^.]*clean-up/);
  assert.match(flat, /held by the roles' instructions/);
  assert.match(flat, /two teams at work in one repo/);
  assert.match(flat, /`\/crew:status` costs no turn of the lead: the plugin answers it/);
  assert.doesNotMatch(flat, /Only you approve the start\./);
  for (const f of ['crew/.claude-plugin/plugin.json', 'crew/.codex-plugin/plugin.json']) assert.equal(JSON.parse(fs.readFileSync(path.join(root, f), 'utf8')).version, '2.4.0');
});

// --- 1.9.0: three calls of the lead that did nothing on a small task (measured on 1.8.1) ---
test('1.9.0: the lead is not woken for nothing', () => {
  const flat = (s) => s.replace(/\s+/g, ' ');
  const text = (...p) => fs.readFileSync(path.join(__dirname, '..', ...p), 'utf8');
  const rules = flat(text('RULES.md'));
  const eng = flat(text('skills', 'engineer', 'SKILL.md'));
  const agent = flat(text('agents', 'engineer.md'));
  const more = flat(text('rules', 'more-roles.md'));
  // "Implementation done" starts QA's run and no step of the lead.
  assert.match(rules, /appends `## Implementation done` to `impl-checklist\.md` and notifies QA\. The lead has no step then: it reads the fact in the file when QA reports\./);
  assert.match(eng, /append `## Implementation done` to `impl-checklist\.md`, then notify QA, and not the lead: it has no step then\./);
  assert.match(agent, /append `## Implementation done` and notify `qa-quinn`, not `team-lead`: it has no step then\./);
  assert.doesNotMatch(rules + more + eng + agent, /notif(y|ies) (QA|`qa-quinn`) and (the lead|`team-lead`)\.|the QA of its part and `team-lead`/);
  // With more than one engineer it is the same: the lead decides who is busy from the files.
  assert.match(more, /An engineer that finishes notifies `qa-quinn` and the QA of its part; `qa-quinn` opens its brief/);
  // A plan change still tells the lead: it reviews the diff and closes the change.
  assert.match(rules, /notifies the lead, and QA when it is needed/);
  // The two tools are loaded once, with the first reads, not one by one in the middle of a step.
  assert.match(rules, /\*\*The lead's two tools\.\*\* .*loads both in one lookup, together with its first reads/);
  // The date for done.md comes with the last look at the tree, not in a call of its own.
  assert.match(rules, /runs `git status --short` once more, with `date` in the same command/);
});

test('2.3.0: a plan whose Work area line is not the task\'s own folder is refused, in both tools', () => {
  const goal = require('./goal.js');
  const dir = path.join(fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'wa-'))), '.crew', 'alpha');
  fs.mkdirSync(dir, { recursive: true });
  const plan = (line) => `Goal: g\n${line}\n## Done when\n- [ ] 1. one\n- [ ] 2. two\n- [ ] 3. three\n`;
  const bad = goal.refusal('', plan('Work area: /data/shared'), dir);
  assert.match(bad, /last part.*alpha/);
  // The refusal says what the line and the mark look like, and where the rules stand.
  assert.ok(bad.includes(`.crew-task with the one line ${dir}`) && bad.includes(path.join('rules', 'cleanup.md')), bad);
  // A good line adds nothing, and without the task folder the line is not looked at.
  assert.equal(goal.refusal('', plan('Work area: /data/work/alpha'), dir), goal.refusal('', plan('Work area: /data/work/alpha')));
  assert.equal(goal.refusal('', plan('Work area: /data/shared')), goal.refusal('', plan('Work area: /data/work/alpha')));
  // A folder that carries another task's mark: the refusal sends the lead to another folder, not to the mark.
  const taken = path.join(path.dirname(path.dirname(dir)), 'drive', 'alpha');
  fs.mkdirSync(taken, { recursive: true });
  fs.writeFileSync(path.join(taken, '.crew-task'), '/x/.crew/older\n');
  const no = goal.refusal('', plan(`Work area: ${taken}`), dir);
  assert.match(no, /carries the mark of another task \(\/x\/\.crew\/older\)/);
  assert.match(no, /Take another folder/);
  assert.match(no, /Only the user can give this one to the task, by removing .*\.crew-task themself/);
  assert.doesNotMatch(no, /the lead makes that folder and writes/);
  fs.writeFileSync(path.join(dir, 'plan.md'), plan(''));
  assert.match(goal.patchRefusal(dir, '*** Update File: plan.md\n+Work area: relative/alpha\n'), /full path/);
  // A line that is refused (written past the hook) can be taken out or put right by a patch: the plan is judged as the patch leaves it.
  fs.writeFileSync(path.join(dir, 'plan.md'), plan('Work area: /data/shared'));
  assert.equal(goal.patchRefusal(dir, '*** Update File: plan.md\n@@\n-Work area: /data/shared\n'), '');
  assert.equal(goal.patchRefusal(dir, '*** Update File: plan.md\n@@\n-Work area: /data/shared\n+Work area: /data/work/alpha\n'), '');
  assert.match(goal.patchRefusal(dir, '*** Update File: plan.md\n@@\n-Work area: /data/shared\n+Work area: /data/other\n'), /last part.*alpha/);
  // A patch elsewhere leaves the line in, and says what is wrong with it.
  assert.match(goal.patchRefusal(dir, '*** Update File: plan.md\n@@\n+A note.\n'), /last part.*alpha/);
});
