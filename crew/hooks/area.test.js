// The work area of a task: what area.js reads from the drive and from the task's texts.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const A = require('./area.js');

const tmp = () => fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'area-')));
const task = (name = 'alpha') => {
  const dir = path.join(tmp(), '.crew', name);
  fs.mkdirSync(dir, { recursive: true });
  return dir;
};
const put = (file, text = '') => (fs.mkdirSync(path.dirname(file), { recursive: true }), fs.writeFileSync(file, text));
const KEPT = (...names) => `Cleaned: 2026-12-31 10:00 by engineer\n## Kept\n${names.map((n) => `- \`${n}\`: 3.1 GB; in use; until the close`).join('\n')}\n## Stopped\n`;

test('the work area is tmp in the task folder unless plan.md names a marked folder', () => {
  const dir = task();
  assert.deepEqual(A.area(dir), { path: path.join(dir, 'tmp'), external: false, marked: true });
  const out = path.join(tmp(), 'work', 'alpha');
  put(path.join(dir, 'plan.md'), `Goal: x\nWork area: ${out}\n`);
  assert.deepEqual(A.area(dir), { path: out, external: true, marked: false });
  put(path.join(out, A.MARK), `${dir}\n`);
  assert.equal(A.area(dir).marked, true);
  // A line the plugin would refuse never falls back to tmp: no mark, so every check refuses.
  put(path.join(dir, 'plan.md'), 'Work area: rel/alpha\n');
  assert.deepEqual(A.area(dir), { path: 'rel/alpha', external: true, marked: false });
});

test('a Work area line is refused unless it is absolute, ends in the task name, lies outside the task folder and carries no other mark', () => {
  const dir = task();
  const base = tmp();
  const no = (p) => A.lineRefusal(dir, `Work area: ${p}\n`);
  assert.equal(A.lineRefusal(dir, 'Goal: x\n'), '');
  assert.equal(no(path.join(base, 'alpha')), '');
  assert.match(no('work/alpha'), /full path/);
  assert.match(no(path.join(base, 'shared')), /last part.*alpha/);
  assert.match(no(path.join(dir, 'alpha')), /outside the task folder/);
  put(path.join(base, 'alpha', A.MARK), '/some/other/.crew/alpha\n');
  assert.match(no(path.join(base, 'alpha')), /another task/);
});

test('the mark is compared by real path', () => {
  const dir = task();
  const link = path.join(tmp(), 'link');
  fs.symlinkSync(dir, link);
  const out = path.join(tmp(), 'alpha');
  put(path.join(dir, 'plan.md'), `Work area: ${out}\n`);
  put(path.join(out, A.MARK), `${link}\n`);
  assert.equal(A.area(dir).marked, true);
});

test('entries: one level, sorted, never the mark, cut at 500', () => {
  const f = tmp();
  for (const n of ['b', 'a', A.MARK]) put(path.join(f, n));
  fs.mkdirSync(path.join(f, 'dir', 'deep'), { recursive: true });
  assert.deepEqual(A.entries(f), { names: ['a', 'b', 'dir'], more: false });
  assert.deepEqual(A.entries(path.join(f, 'none')), { names: [], more: false });
  for (let i = 0; i < 520; i++) put(path.join(f, `n${i}`));
  const cut = A.entries(f);
  assert.equal(cut.names.length, 500);
  assert.equal(cut.more, true);
});

test('a Kept line names its entry only with a size, a reason and an until', () => {
  const rec = 'Cleaned: x\n## Kept\n- `ws`: 12 GB; my one workspace; until the close\n- `logs`: old\n- `b-*`: 1 GB; builds; until the close\n## Stopped\n- `late`: 1 MB; x; until y\n';
  assert.deepEqual([...A.kept(rec)], ['ws', 'b-*']);
  assert.deepEqual([...A.kept(null)], []);
});

test('unnamed: what a part holds beyond its Kept lines and the Keep lines, by exact name', () => {
  const dir = task();
  for (const n of ['a-ws', 'a-ws2', 'run.log']) put(path.join(dir, 'tmp', 'engineer', n, 'x'));
  put(path.join(dir, 'tmp', 'engineer-alex', 'more', 'x'));
  assert.deepEqual(A.unnamed(dir, ['engineer', 'engineer-alex'], null), ['a-ws', 'a-ws2', 'more', 'run.log']);
  assert.deepEqual(A.unnamed(dir, ['engineer', 'engineer-alex'], KEPT('a-ws', 'more')), ['a-ws2', 'run.log']);
  put(path.join(dir, 'plan.md'), `Keep: ${path.join(dir, 'tmp', 'engineer', 'a-ws2')}; 2 GB; the user wants it\nKeep: the export in dist/\nKeep: ${path.dirname(dir)}; 1 GB; too wide\n`);
  assert.deepEqual(A.unnamed(dir, ['engineer'], KEPT('a-ws')), ['run.log']);
  for (let i = 0; i < 520; i++) put(path.join(dir, 'tmp', 'qa', `n${i}`));
  assert.deepEqual(A.unnamed(dir, ['qa'], null), ['more than 500 entries']);
});

test('uncovered: at the close every entry of the work area and of each part needs a Keep line', () => {
  const dir = task();
  const w = path.join(dir, 'tmp');
  put(path.join(w, 'engineer', 'ws', 'x'));
  put(path.join(w, 'lead', 'note.txt'));
  put(path.join(w, 'loose-build', 'x'));
  fs.mkdirSync(path.join(w, 'qa'), { recursive: true });
  const parts = ['engineer', 'qa', 'lead'];
  assert.deepEqual(A.uncovered(dir, parts), [path.join(w, 'engineer', 'ws'), path.join(w, 'lead', 'note.txt'), path.join(w, 'loose-build')]);
  put(path.join(dir, 'plan.md'), `Keep: ${path.join(w, 'engineer')}; 9 GB; the user closes with it\nKeep: ${path.join(w, 'loose-build', 'x')}; 1 MB; cited\n`);
  assert.deepEqual(A.uncovered(dir, parts), [path.join(w, 'lead', 'note.txt')]);
  put(path.join(dir, 'plan.md'), `Keep: ${w}; 10 GB; all of it, on the user's word\n`);
  assert.deepEqual(A.uncovered(dir, parts), []);
});

test('measured: done.md says what is on the drive', () => {
  assert.equal(A.measured('Done: x\nOn the drive: 9.4 GB in /data/work/alpha\n'), true);
  assert.equal(A.measured('Done: x\nOn the drive: a lot\n'), false);
  assert.equal(A.measured(null), false);
});

test('finishes: the lines that report work finished', () => {
  const f = A.finishes;
  assert.equal(f('impl-checklist.md', '- [x] a\n', '- [x] a\n## Implementation done\n'), true);
  assert.equal(f('impl-checklist-engineer-ben.md', '## Change 3\n', '## Change 3\n## Change 3 done\n'), true);
  assert.equal(f('impl-checklist.md', '## Change 3 done\n', '## Change 3 done\nmore\n'), false);
  assert.equal(f('qa-report.md', 'Verdict: fail\n', 'Verdict: pass\n'), true);
  assert.equal(f('qa-report.md', 'Verdict: pass\n', 'Verdict: pass\nChange 4: pass\n'), true);
  assert.equal(f('qa-report.md', 'Verdict: pass\n', 'Verdict: fail\nChange 4: fail\n'), false);
  assert.equal(f('test-checklist-qa-tess.md', '- [x] t\n', '- [x] t\n## Tests written\n'), true);
  // A second QA's line for a plan change (rules/more-roles.md).
  assert.equal(f('test-checklist-qa-tess.md', '## Tests written\n', '## Tests written\n## Change 2 tests written\n'), true);
  assert.equal(f('test-checklist.md', '', '## Tests written\n'), false);
  assert.equal(f('plan.md', '', '## Change 3 done\n'), false);
});

test('holds and under: whether the work area holds anything, and where below it a path lies', () => {
  const dir = task();
  const w = path.join(dir, 'tmp');
  assert.equal(A.holds(dir, ['engineer']), false);
  fs.mkdirSync(path.join(w, 'engineer'), { recursive: true });
  assert.equal(A.holds(dir, ['engineer']), false);
  // The same folder when it is no part: an entry of its own.
  assert.equal(A.holds(dir, ['qa']), true);
  put(path.join(w, 'engineer', 'ws', 'x'));
  assert.equal(A.holds(dir, ['engineer']), true);
  assert.deepEqual(A.under(dir, path.join(w, 'engineer', 'ws')), ['engineer', 'ws']);
  assert.deepEqual(A.under(dir, path.join(w, 'loose')), ['loose']);
});
