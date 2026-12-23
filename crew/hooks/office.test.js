// The office (/crew:visualize): what a session record tells (activity.js), the scene the server builds
// (office.js), its page and routes (report.js), the command, and what moves between two scenes (office.client.js).
require('./test-tmp.js');
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const { handle, readState } = require('./role-hook.js');
const { activity } = require('./activity.js');
const status = require('./status.js');

const T0 = Date.parse('2026-12-23T08:00:00Z');
const at = (s) => new Date(T0 + s * 1000).toISOString();
const use = (s, id, name, input) => JSON.stringify({ type: 'assistant', timestamp: at(s), message: { content: [{ type: 'tool_use', id, name, input }] } });
const result = (s, id, more = {}) => JSON.stringify({ type: 'user', timestamp: at(s), message: { content: [{ type: 'tool_result', tool_use_id: id, ...more }] } });
const record = (lines) => {
  const f = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'crew-office-')), 's.jsonl');
  fs.writeFileSync(f, lines.join('\n') + '\n');
  return f;
};
const NAMES = ['engineer-alex', 'qa-quinn', 'lead', 'user'];

const HEAD = 'Start: approved by the user\nBase commit: none\nUncommitted at start: clean\nTeammates: default\n';
const PLAN = `${HEAD}Goal: The watch face shows the weather.\n\n## Done when\n- [x] 1. It builds.\n- [ ] 2. It reads the weather.\n\n## Task\nx\n`;
let count = 0;
// A team lead with a task folder, as /crew makes it (goal.test.js has the same helper).
function lead(plan) {
  const root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'crew-office-')));
  const repo = path.join(root, 'repo');
  fs.mkdirSync(repo);
  execFileSync('git', ['init', '-q', repo]);
  const env = { HOME: root, PATH: process.env.PATH, CLAUDE_CONFIG_DIR: path.join(root, '.claude'), CLAUDE_CODE_EXPERIMENTAL_AGENT_TEAMS: '1', CREW_REPORT: 'file' };
  const id = `0ff1${String(++count).padStart(4, '0')}-aaaa-4bbb-8ccc-000000000000`;
  const send = (event, more = {}) => {
    const out = handle({ hook_event_name: event, session_id: id, cwd: repo, ...more }, env);
    return out ? JSON.parse(out) : {};
  };
  const say = (prompt) => (send('UserPromptSubmit', { prompt }).hookSpecificOutput || {}).additionalContext || '';
  say('/crew weather');
  const { dir } = readState(id, env);
  const put = (name, text) => fs.writeFileSync(path.join(dir, name), text);
  if (plan) put('plan.md', plan);
  return { root, repo, env, id, dir, send, say, put };
}
const teamOf = ({ env, id }, members) => {
  const file = path.join(env.CLAUDE_CONFIG_DIR, 'teams', `session-${id.slice(0, 8)}`, 'config.json');
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, JSON.stringify({ members: [{ name: 'team-lead' }, ...Object.entries(members).map(([name, isActive], i) => ({ name, isActive, tmuxPaneId: `%${i + 1}` }))] }));
};

test('activity: notices are the SendMessage calls, once each, with the text a person would read', () => {
  const long = 'x'.repeat(80);
  const f = record([
    use(1, 'a1', 'SendMessage', { to: 'team-lead', summary: 'Change 12 steps ready for review', message: '[crew] task=t from=engineer to=lead\nfile: /x\nask: review' }),
    // The same call again on a record without a time: skipped.
    JSON.stringify({ type: 'assistant', message: { content: [{ type: 'tool_use', id: 'a1', name: 'SendMessage', input: { to: 'team-lead', summary: 'again' } }] } }),
    result(2, 'a1'),
    use(3, 'a2', 'SendMessage', { to: 'qa-quinn', message: '[crew] task=t from=engineer to=qa\nfile: /x\nask: run the suite' }),
    use(4, 'a3', 'SendMessage', { to: 'qa-quinn', message: 'first line\nsecond' }),
    use(5, 'a4', 'SendMessage', { to: 'qa-quinn', summary: long }),
    use(6, 'a5', 'SendMessage', { to: 'qa-quinn', summary: 'refused' }),
    result(7, 'a5', { is_error: true }),
    use(8, 'a6', 'SendMessage', { summary: 'no receiver' }),
    use(9, 'a7', 'SendMessage', { to: 'qa-quinn', summary: 7 }),
    '{half a line',
  ]);
  const a = activity(f, NAMES, T0 + 60_000);
  assert.deepEqual(a.notices.map((n) => [n.id, n.to, n.text]), [
    ['a1', 'lead', 'Change 12 steps ready for review'],
    ['a2', 'qa-quinn', 'run the suite'],
    ['a3', 'qa-quinn', 'first line'],
    ['a4', 'qa-quinn', `${'x'.repeat(59)}…`],
  ]);
  assert.equal(a.notices[0].at, T0 + 1000);
  assert.equal(a.at, T0 + 9000);
});

test('activity: asking is a last AskUserQuestion without its result', () => {
  const ask = use(1, 'q1', 'AskUserQuestion', { questions: [] });
  assert.equal(activity(record([ask]), NAMES, T0).asking, true);
  assert.equal(activity(record([ask, result(2, 'q1')]), NAMES, T0).asking, false);
  assert.equal(activity(record([ask, result(2, 'q1'), use(3, 'b1', 'Bash', { command: 'ls' })]), NAMES, T0).asking, false);
  assert.equal(activity(record([]), NAMES, T0).asking, false);
});

test('current: hands over each teammate\'s activity and the lead\'s own', () => {
  const l = lead(PLAN);
  teamOf(l, { 'engineer-alex': true, 'qa-quinn': false });
  const project = path.join(l.env.CLAUDE_CONFIG_DIR, 'projects', l.repo.replace(/[^A-Za-z0-9]/g, '-'));
  fs.mkdirSync(project, { recursive: true });
  fs.writeFileSync(path.join(project, `${l.id}.jsonl`), use(1, 'L1', 'SendMessage', { to: 'engineer-alex', summary: 'steps approved' }) + '\n');
  const head = JSON.stringify({ teamName: `session-${l.id.slice(0, 8)}`, agentName: 'engineer-alex' });
  fs.writeFileSync(path.join(project, 'e.jsonl'), [head, use(2, 'E1', 'SendMessage', { to: 'team-lead', summary: 'done' })].join('\n') + '\n');
  const st = status.current(l.dir, l.id, l.env);
  assert.deepEqual(st.lead.notices.map((n) => n.to), ['engineer-alex']);
  assert.deepEqual(st.acts.get('engineer-alex').notices.map((n) => n.text), ['done']);
  assert.ok(Array.isArray(st.rows));
  assert.equal(status.current(l.dir, null, { ...l.env, CREW_CODEX: '1' }).lead, null);
});
