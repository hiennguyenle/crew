// The office (/crew:visualize): what a session record tells (activity.js), the scene the server builds
// (office.js), its page and routes (report.js), the command, and what moves between two scenes (office.client.js).
require('./test-tmp.js');
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { activity } = require('./activity.js');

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
