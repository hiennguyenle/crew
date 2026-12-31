# Crew 2.3.0: Builds and Workspaces Do Not Pile Up — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A task's work area holds one workspace and one build folder per configuration for each role, a role cannot report a change done or passed while its part holds an entry it has not named, and a task does not close while its work area holds something no `Keep:` line covers.

**Architecture:** One new module, `crew/hooks/area.js`, reads the drive and the texts (work area, parts, `## Kept` lines, `Keep:` cover) and requires only `fs` and `path`. `continue.js` turns it into the three answers both tools ask for (who owes a clean-up, may this finish line be written, may the task close), and the Claude Code hooks and the Codex guards call those. The clean-up steps move from `RULES.md` to an on-demand rules file.

**Tech Stack:** Node built-ins only (`node:fs`, `node:path`, `node:test`, `node:assert/strict`). No new dependency.

**Spec:** `docs/superpowers/specs/2026-12-31-crew-storage-design.md`

## Global Constraints

- A hook has seconds: a folder is listed one level deep, at most 500 entries, and no size is measured in a hook.
- The default work area is `<task folder>/tmp`; an outside one is named by `Work area: <full path>` in `plan.md`, is absolute, ends in the task's name, and carries the mark file `.crew-task` whose first line is the task folder's full path.
- A role's part is `<work area>/<key>`, where `<key>` is the role's file key (`engineer`, `qa`, or its name) or its full name; the lead's is `<work area>/lead`.
- A `## Kept` line names an entry only in the form ``- `<name>`: <size>; <why>; until <when>``.
- A `Keep:` line covers work-area entries only when its first field is an absolute path that is the work area or inside it: `Keep: <full path>; <size>; <why>`.
- `done.md` of a task whose work area still holds an entry carries the line `On the drive: <size> in <work area>`.
- A task whose `done.md` is older than `STORAGE_SINCE = Date.UTC(2027, 0, 1)` is judged as before this release.
- `crew/RULES.md` stays under 50,000 characters and ends up shorter than 47,942.
- No host, project, device or person name in code, tests, rules or docs. No attribution lines in commits.
- Suite: `node --test crew/hooks/*.test.js crew/codex/*.test.js` (691 passing before Task 1). Also `claude plugin validate crew` and `claude plugin validate .`.
- Nothing is pushed, opened as a pull request or merged without the user's go-ahead.

## Review Focus

1. **A part with more than 500 entries.** The role owes its clean-up and the refusal says "more than 500 entries"; the check never passes because the listing was cut. (Task 1)
2. **Names that are prefixes of each other, and the mark.** A kept `a-ws` does not name `a-ws2`; `.crew-task` is never an entry. (Task 1)
3. **A `Keep:` line that must not cover.** A path above the work area or elsewhere, and a line in prose from an older plan (`Keep: the export in dist/`), cover nothing. (Task 1)
4. **A task folder reached through a link.** The mark is compared by real path, so the work area is still the task's. (Task 1)
5. **Record first, then the finish line.** The record is then older than the checklist; at the task's pass that role owes its clean-up once more, as today, and the per-change check does not look at file times. (Task 4)

## Rulings made while planning

- The lead writes inside the work area only in `<work area>/lead` and the mark file. Today it may write anywhere in `tmp/`; a teammate's part now holds a workspace with product code, and the lead writes no code.
- A QA that writes no report (a second QA) is held at `## Tests written` in its checklist.
- A role's part is found under its file key and under its full name, so a first engineer that names its folder by its own name is still checked.
- A `Keep:` path outside the work area covers nothing there, whatever "above it" would give.
- A teammate may write in its part before its checklist is approved, as in `tmp/` today. A workspace there is product code; that gap is named in the README's limits.
- A `Work area:` line the plugin would refuse (written through the shell) gives a work area without a mark: every check that needs the work area then refuses and says why. It never falls back to `tmp/`.
- The mark file can be written anew by the lead. A folder with another task's mark is refused as a `Work area:` line and at every check; the hook does not stop a lead that overwrites that mark. Named in the README's limits, and the rules say: ask the user first.
- `/crew:doctor`'s conversion of a task from an old layout (`crew/hooks/migrate.js`) is not changed: it copies the folder whole and removes the original after the compare, so leaving `tmp/` out there would delete it with the original.
- `brief.js` already stops weighing a folder at 5,000 files: not changed.

---

### Task 1: The work area module

**Files:**
- Create: `crew/hooks/area.js`
- Test: `crew/hooks/area.test.js`

**Interfaces:**
- Produces, all exported from `area.js`:
  - `MARK = '.crew-task'`, `CAP = 500`
  - `areaLine(plan: string|null): string|null` — the path of the first `Work area:` line.
  - `lineRefusal(dir: string, plan: string|null): string` — `''`, or why this plan's line is refused.
  - `area(dir: string): { path: string, external: boolean, marked: boolean }`
  - `entries(folder: string): { names: string[], more: boolean }` — sorted, never `MARK`, at most `CAP`.
  - `kept(record: string|null): Set<string>`
  - `keeps(dir: string, plan: string|null): string[]` — the absolute `Keep:` paths that are the work area or inside it.
  - `covered(p: string, keepPaths: string[]): boolean` — a keep path is `p`, inside `p`, or above `p`.
  - `unnamed(dir: string, keys: string[], record: string|null): string[]` — entry names of the parts `keys` that are neither kept nor covered; `['more than 500 entries']` when a listing was cut.
  - `uncovered(dir: string, partNames: string[]): string[]` — full paths, directly in the work area or directly in a folder of it that `partNames` names, that no `Keep:` line covers.
  - `measured(done: string|null): boolean` — the text has a line `On the drive: <size> in <path>`.
  - `finishes(base: string, before: string|null, after: string): boolean`

- [ ] **Step 1: Write the failing tests**

```js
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
  assert.equal(f('test-checklist.md', '', '## Tests written\n'), false);
  assert.equal(f('plan.md', '', '## Change 3 done\n'), false);
});
```

- [ ] **Step 2: Run them and see them fail**

Run: `node --test crew/hooks/area.test.js`
Expected: FAIL, `Cannot find module './area.js'`.

- [ ] **Step 3: Write `crew/hooks/area.js`**

Only `fs` and `path`. `area(dir)`, `unnamed` and `uncovered` read `plan.md` in `dir` themselves. A path is "inside" another by `path.relative`, never by string prefix. Real paths through `fs.realpathSync` in a `try`, the path itself when it does not exist. `kept` reads only the lines between `## Kept` and the next `## `, with `` /^- `([^`\n]+)`: [^;\n]+; [^;\n]+; until \S/ ``. `uncovered` lists the work area one level, and one level into each folder whose name is in `partNames`; an empty part is no entry. `finishes` compares the sets of matching lines in `before` and `after`.

- [ ] **Step 4: Run them and see them pass**

Run: `node --test crew/hooks/area.test.js`
Expected: PASS, 9 tests.

- [ ] **Step 5: Commit**

```bash
git add crew/hooks/area.js crew/hooks/area.test.js
git commit -m "feat: the work area module: parts, Kept lines, Keep cover"
```

---

### Task 2: The `Work area:` line, the mark and who may write in the work area

**Files:**
- Modify: `crew/hooks/goal.js` (`refusal`, `patchRefusal`), `crew/hooks/role-hook.js` (`onWrite`, the `own` list), `crew/hooks/mates.js` (`gate`), `crew/codex/guards.js` (`checkFile`)
- Test: `crew/hooks/goal.test.js`, `crew/hooks/role-hook.test.js`, `crew/hooks/mates.test.js`, `crew/codex/hook.test.js`

**Interfaces:**
- Consumes: `area.lineRefusal`, `area.area`, `area.MARK`.
- Produces: `goal.refusal(before, after, dir?)` — with `dir`, the answer of `area.lineRefusal(dir, after)` comes first; `patchRefusal(dir, patch)` passes its `dir`.

- [ ] **Step 1: Write the failing tests**

In `goal.test.js`, beside the tests of `refusal`:

```js
test('2.3.0: a plan whose Work area line is not the task\'s own folder is refused, in both tools', () => {
  const dir = path.join(fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'wa-'))), '.crew', 'alpha');
  fs.mkdirSync(dir, { recursive: true });
  const plan = (line) => `Goal: g\n${line}\n## Done when\n- [ ] 1. one\n- [ ] 2. two\n- [ ] 3. three\n`;
  assert.match(goal.refusal('', plan('Work area: /data/shared'), dir), /last part.*alpha/);
  // A good line adds nothing, and without the task folder the line is not looked at.
  assert.equal(goal.refusal('', plan('Work area: /data/work/alpha'), dir), goal.refusal('', plan('Work area: /data/work/alpha')));
  assert.equal(goal.refusal('', plan('Work area: /data/shared')), goal.refusal('', plan('Work area: /data/work/alpha')));
  fs.writeFileSync(path.join(dir, 'plan.md'), plan(''));
  assert.match(goal.patchRefusal(dir, '*** Update File: plan.md\n+Work area: relative/alpha\n'), /full path/);
});
```

In `role-hook.test.js`, modelled on `'0.49.0: done.md waits …'` (same `ctx`, `tprompt`, `stateOf`, `pre`, and its `why`):

```js
test('2.3.0: the lead writes in the work area only in its own part and the mark', () => {
  const C = '23232323-aaaa-4bbb-8ccc-000000000230';
  ctx(tprompt('/crew wa23', C));
  const dir = stateOf(C).dir;
  const why = (file) => {
    const out = pre('Write', { session_id: C }, { file_path: file, content: 'x' });
    return out ? JSON.parse(out).hookSpecificOutput.permissionDecisionReason : '';
  };
  assert.equal(why(path.join(dir, 'tmp', 'lead', 'notes.txt')), '');
  assert.match(why(path.join(dir, 'tmp', 'engineer', 'ws', 'main.c')), /engineer-alex's part of the work area/);
  assert.match(why(path.join(dir, 'tmp', 'loose.txt')), /the lead writes only .*tmp\/lead and the mark/);
  const out = path.join(fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'wa-out-'))), 'wa23');
  fs.writeFileSync(path.join(dir, 'plan.md'), `Start: approved by the user\nWork area: ${out}\n`);
  assert.equal(why(path.join(out, '.crew-task')), '');
  // Not this task's folder until the mark says so.
  assert.match(why(path.join(out, 'lead', 'notes.txt')), /\.crew-task/);
  fs.mkdirSync(out, { recursive: true });
  fs.writeFileSync(path.join(out, '.crew-task'), `${dir}\n`);
  assert.equal(why(path.join(out, 'lead', 'notes.txt')), '');
  assert.match(why(path.join(out, 'qa', 'run.log')), /qa-quinn's part of the work area/);
});
```

In `mates.test.js`, beside the gate tests (same `team`, `pane`, `record`, `pre`): a pane engineer whose checklist is not approved writes `<outside work area>/engineer/run.log` — refused while the folder carries no mark of the task (the reason names the mark file), allowed once `.crew-task` names the task folder.

In `codex/hook.test.js`, with `fixture(t)` after `start()`: `plan.md` gets `Work area: <root>/work/example`, the folder gets its mark; a worker's `apply_patch` adding `<work area>/<its key>/note.txt` is not answered `Outside this checkout.`; one adding `<work area>/<another role>/note.txt` is denied with `/Another role's part/`.

- [ ] **Step 2: Run them and see them fail**

Run: `node --test --test-name-pattern='2\.3\.0' crew/hooks/goal.test.js crew/hooks/role-hook.test.js crew/hooks/mates.test.js crew/codex/hook.test.js`
Expected: FAIL: the outside line is accepted; the lead's write in `tmp/engineer` is allowed; the outside work area is refused to everyone.

- [ ] **Step 3: Implement**

- `goal.refusal(before, after, dir)`: first statement returns the work-area refusal when `dir` is given and there is one. Refusal text: `plan.md names a work area that is not this task's own: <why>. The line is "Work area: <full path that ends in /<task>>"; the lead makes that folder and writes <path>/.crew-task with the one line <task folder> (<rules file cleanup>).`
- `onWrite`: pass `state.dir` to `goal.refusal`. Add `area(state.dir).path` to `own` when it is external. Before the plan checks: a file inside the work area that is neither inside `<work area>/lead` nor the mark is denied: `<file> is in <name>'s part of the work area: the lead writes only <work area>/lead and the mark. Send <name> what you need changed.` (`<file> is in the work area: the lead writes only …` when the file is in no part; `<name>` is the role's full name). An outside work area without this task's mark: only the mark file may be written, and the refusal is the mark text.
- `mates.gate`: beside `inside(mate.dir)`, a file inside the task's external work area is let through when the area is marked, and refused with the mark text when it is not.
- `guards.checkFile`: before `Outside this checkout.`, a file inside the marked external work area is allowed for a worker in a folder named by its key or its name, for the lead in `lead` and the mark; otherwise `Another role's part of the work area.`

- [ ] **Step 4: Run the tests, then the whole suite**

Run: `node --test crew/hooks/*.test.js crew/codex/*.test.js`
Expected: PASS. A test that wrote into `tmp/engineer` as the lead is changed to write into `tmp/lead`; name each such test in the commit message.

- [ ] **Step 5: Commit**

```bash
git add -A crew
git commit -m "feat: a task's work area can sit outside the task folder, marked as its own"
```

---

### Task 3: A "done" or a pass waits for the role's part

**Files:**
- Modify: `crew/hooks/continue.js` (new `ownerOf`, `partKeys`, `finishRefusal`; exports), `crew/hooks/role-hook.js` (`onWrite`, ahead of `mates.gate`; export `written`), `crew/codex/guards.js` (`checkFile`)
- Test: `crew/hooks/role-hook.test.js`, `crew/hooks/mates.test.js`, `crew/codex/hook.test.js`

**Interfaces:**
- Consumes: `area.finishes`, `area.unnamed`, `area.area`, `area.entries`.
- Produces, from `continue.js`:
  - `ownerOf(base: string): string|null` — `impl-checklist.md` → the first engineer's name; `impl-checklist-<name>.md` → `<name>` when it is an engineer's; `qa-report.md` → the first QA's name; `test-checklist-<name>.md` → `<name>` when it is a QA's; else `null`.
  - `partKeys(name: string): string[]` — `[fileKey(name), name]` without repeats.
  - `finishRefusal(dir: string, base: string, before: string|null, after: string): string`

- [ ] **Step 1: Write the failing tests**

`role-hook.test.js`, modelled as in Task 2:

```js
test('2.3.0: a done line and a pass wait while the role\'s part holds an entry its record does not name', () => {
  const { finishRefusal, ownerOf, partKeys } = require('./continue.js');
  assert.equal(ownerOf('impl-checklist.md'), 'engineer-alex');
  assert.equal(ownerOf('impl-checklist-engineer-ben.md'), 'engineer-ben');
  assert.equal(ownerOf('qa-report.md'), 'qa-quinn');
  assert.equal(ownerOf('test-checklist-qa-tess.md'), 'qa-tess');
  assert.equal(ownerOf('test-checklist.md'), null);
  assert.deepEqual(partKeys('engineer-alex'), ['engineer', 'engineer-alex']);
  const C = '23232323-aaaa-4bbb-8ccc-000000000231';
  ctx(tprompt('/crew fin23', C));
  const dir = stateOf(C).dir;
  const put = (f, t) => (fs.mkdirSync(path.dirname(path.join(dir, f)), { recursive: true }), fs.writeFileSync(path.join(dir, f), t));
  put('plan.md', 'Start: approved by the user\n## Change 1\nEngineer: engineer-alex\n');
  put('impl-checklist.md', '- [x] one\n## Implementation done\n## Change 1\n- [x] a\n');
  for (const n of ['ws', 'build-debug', 'c1.log', 't1', 't2', 't3', 't4']) put(`tmp/engineer/${n}/x`, '');
  const done = '- [x] one\n## Implementation done\n## Change 1\n- [x] a\n## Change 1 done\n';
  const no = finishRefusal(dir, 'impl-checklist.md', '- [x] one\n## Implementation done\n## Change 1\n- [x] a\n', done);
  assert.match(no, /engineer-alex has not cleaned up: 7 entries in .*tmp\/engineer that cleanup-engineer\.md does not name: build-debug, c1\.log, t1, t2, t3 \(and 2 more\)/);
  assert.match(no, /- `<name>`: <size>; <why>; until <when>/);
  assert.ok(no.includes(path.join('rules', 'cleanup.md')));
  // The hook holds whoever writes the file.
  const edit = (who) => {
    const out = pre('Edit', who, { file_path: path.join(dir, 'impl-checklist.md'), old_string: '- [x] a\n', new_string: '- [x] a\n## Change 1 done\n' });
    return out ? JSON.parse(out).hookSpecificOutput.permissionDecisionReason : '';
  };
  assert.match(edit({ session_id: C }), /has not cleaned up: 7 entries/);
  // An edit that adds no finish line is not held.
  assert.equal(JSON.stringify(pre('Edit', { session_id: C }, { file_path: path.join(dir, 'impl-checklist.md'), old_string: '- [x] a\n', new_string: '- [x] a\n- [ ] b\n' }) || ''), '""');
  for (const n of ['c1.log', 't1', 't2', 't3', 't4']) fs.rmSync(path.join(dir, 'tmp', 'engineer', n), { recursive: true });
  put('cleanup-engineer.md', 'Cleaned: 2026-12-31 10:00 by engineer\n## Kept\n- `ws`: 12 GB; my one workspace; until the close\n- `build-debug`: 3 GB; the debug build, built in place; until the close\n');
  assert.equal(finishRefusal(dir, 'impl-checklist.md', '- [x] one\n## Implementation done\n## Change 1\n- [x] a\n', done), '');
  // QA's pass, and a fail that is never held.
  put('tmp/qa/out.log', '');
  assert.match(finishRefusal(dir, 'qa-report.md', 'Verdict: fail\n', 'Verdict: pass\nChange 1: pass\n'), /qa-quinn has not cleaned up: 1 entry in .*tmp\/qa/);
  assert.equal(finishRefusal(dir, 'qa-report.md', 'Verdict: pass\n', 'Verdict: fail\nChange 1: fail\n'), '');
});
```

`mates.test.js`: a pane engineer (seated through its brief, checklist approved) and an in-process teammate each get the same refusal for the `## Change 1 done` edit of their own checklist while `tmp/<key>/x.log` is there, and none once the record names it. A role in the three-terminal mode (`/crew:engineer <task>` in its own terminal, as the existing three-terminal tests start one) gets it too.

`codex/hook.test.js`, with `fixture(t)`, after `start()` and an approved checklist: `write('tmp/engineer/c1.log', '')` (create the folder first); a worker's `patch` that adds `+## Implementation done` to its checklist is denied with `/has not cleaned up: 1 entry/`; after the record names `c1.log` it is not denied. `qa-quinn`'s patch adding `+Verdict: pass` to `qa-report.md` is denied while `tmp/qa/out.log` is unnamed.

- [ ] **Step 2: Run them and see them fail**

Run: `node --test --test-name-pattern='2\.3\.0' crew/hooks/role-hook.test.js crew/hooks/mates.test.js crew/codex/hook.test.js`
Expected: FAIL, `finishRefusal is not a function`.

- [ ] **Step 3: Implement**

- `finishRefusal`: `''` unless `area.finishes(base, before, after)` and `ownerOf(base)`. An outside work area without the task's mark: the mark text of Task 2. Else `left = area.unnamed(dir, partKeys(owner), read(dir, 'cleanup-<key>.md'))`; `''` when empty. Text: `<owner> has not cleaned up: <n> entr(y|ies) in <part path> that cleanup-<key>.md does not name: <first five, comma separated>[ (and <n-5> more)]. Before this line is written: remove what no open or planned work needs, copy what a report cites to evidence/, and write <record path> anew, its "## Kept" with one line an entry: - \`<name>\`: <size>; <why>; until <when> (<rules file cleanup>). Then write the line again.` The part path is the first of the role's folders that exists.
- `onWrite`, first statement, for every session: the file's folder holds a `plan.md` and its base name has an owner → `before` is the file's text, `after = written(call, before || '')` → `deny(finishRefusal(...))` when there is one. No session record is read for this.
- `guards.checkFile`: for a task file with an owner, `before` is the file's text and `after` is `before` plus the patch's added lines (as `patchRefusal` builds them); return `finishRefusal(...)` when there is one.

- [ ] **Step 4: Run the tests, then the whole suite**

Run: `node --test crew/hooks/*.test.js crew/codex/*.test.js`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add -A crew
git commit -m "feat: a change is not done or passed while the role's part holds an unnamed entry"
```

---

### Task 4: The task's pass and the close

**Files:**
- Modify: `crew/hooks/continue.js` (`uncleaned`, `closedIn`, new `STORAGE_SINCE`, `closeRefusal`), `crew/hooks/role-hook.js` (`cleanAsk`, `cleanNotices`, `closeNote`, the `done.md` branch of `onWrite`), `crew/codex/guards.js` (`ready`, the `done.md` branch of `checkFile`)
- Test: `crew/hooks/role-hook.test.js`, `crew/hooks/goal.test.js`, `crew/codex/hook.test.js`

**Interfaces:**
- Consumes: `area.unnamed`, `area.uncovered`, `area.measured`, `area.area`, `area.entries`, `partKeys`.
- Produces, from `continue.js`:
  - `STORAGE_SINCE = Date.UTC(2027, 0, 1)`
  - `uncleaned(dir, { drive = true } = {}): string[]` — as today, and with `drive` also a role whose part holds an unnamed entry.
  - `closeRefusal(dir: string, done: string): string` — `''`, or why a `done.md` with this text does not close the task: the work area has no mark; entries no `Keep:` line covers (first five full paths and the count); or the missing `On the drive:` line.
- From `role-hook.js`: `cleanAsk(part: string, closing: boolean): string`, `cleanNotices(state, names, closing = false)`.

- [ ] **Step 1: Write the failing tests**

`role-hook.test.js`, modelled on the 0.49.0 test (task `cl23`, same `put`, `why`):

```js
// after: plan approved, impl-checklist with "## Implementation done", test-checklist, qa-report "Verdict: pass"
put('cleanup-engineer.md', 'Cleaned: 2026-12-31 10:00 by engineer\n');
put('cleanup-qa.md', 'Cleaned: 2026-12-31 10:01 by qa\n');
assert.deepEqual(uncleaned(dir), []);
// An entry in a part that the record does not name: that role owes its clean-up again.
put('tmp/engineer/ws/x', '');
assert.deepEqual(uncleaned(dir), ['engineer-alex']);
assert.deepEqual(uncleaned(dir, { drive: false }), []);
const note = ctx(tprompt('where are we', C)).additionalContext;
assert.ok(note.includes(`ask: clean up: the task passed. Stop what you started; review ${path.join(dir, 'tmp', 'engineer')}: remove what no open or planned change needs`));
put('cleanup-engineer.md', 'Cleaned: 2026-12-31 10:05 by engineer\n## Kept\n- `ws`: 12 GB; my one workspace; until the close\n');
assert.deepEqual(uncleaned(dir), []);
// The close: named is not enough, a Keep line or nothing.
const close = why('done.md');
assert.match(close, /1 entry of the work area .*tmp is covered by no "Keep:" line of plan\.md: .*tmp\/engineer\/ws/);
assert.ok(close.includes('ask: clean up: the task closes.') && close.includes('remove everything in'));
put('plan.md', `${fs.readFileSync(path.join(dir, 'plan.md'), 'utf8')}Keep: ${path.join(dir, 'tmp', 'engineer', 'ws')}; 12 GB; the user wants the tree\n`);
// what stays is measured
const done = (text) => { const out = pre('Write', { session_id: C }, { file_path: path.join(dir, 'done.md'), content: text }); return out ? JSON.parse(out).hookSpecificOutput.permissionDecisionReason : ''; };
assert.match(done('Done: 2026-12-31 11:00 by the lead\n'), /lacks the line "On the drive: <size> in /);
assert.equal(done(`Done: 2026-12-31 11:00 by the lead\nOn the drive: 12 GB in ${path.join(dir, 'tmp')}\n`), '');
// an empty work area needs no line
fs.rmSync(path.join(dir, 'tmp'), { recursive: true });
assert.equal(done('Done: 2026-12-31 11:00 by the lead\n'), '');
```

`goal.test.js`, beside `'done.md does not close a task while a clean-up file is owed …'`: a `done.md` written through the shell, dated after `STORAGE_SINCE` (set the times with `fs.utimesSync` to 2027-01-02 on `done.md`, and to 2027-01-01 12:00 on `plan.md` and `qa-report.md`), does not close the task (`stage(dir).closed === false`) while `tmp/engineer/ws` is uncovered or the line is missing, and closes it once both hold. The same folder with all three files dated 2026-12-30 is closed whatever `tmp/` holds.

`role-hook.test.js`, Review Focus 5: record written, then the checklist gets `## Change 1 done` one minute later (`utimesSync`): `finishRefusal` is `''` (part all named) and `uncleaned(dir)` names the engineer.

`codex/hook.test.js`, in `'closure requires a pass and cleanup …'` or beside it: with a pass and both records, `tmp/engineer/ws/x` on the drive, the lead's patch that adds `done.md` is denied with `/Cleanup owed: engineer-alex/`; with the record naming `ws`, denied with `/covered by no "Keep:" line/`; with the `Keep:` line and the `On the drive:` line in the patch, not denied.

- [ ] **Step 2: Run them and see them fail**

Run: `node --test --test-name-pattern='2\.3\.0|closure requires|done\.md does not close' crew/hooks/role-hook.test.js crew/hooks/goal.test.js crew/codex/hook.test.js`
Expected: FAIL: `uncleaned` is `[]` with the unnamed entry; `done.md` is allowed.

- [ ] **Step 3: Implement**

- `uncleaned`: after today's test, with `drive`, a role also owes when `area.unnamed(dir, partKeys(name), record).length`.
- `closedIn`: `recent = done.mtimeMs >= STORAGE_SINCE`; the call becomes `uncleaned(dir, { drive: recent })`, and with `recent` the task is closed only when `closeRefusal(dir, <done.md text>)` is `''`.
- `closeRefusal`: part names for `area.uncovered` are `partKeys` of every staffed name, laid off or not, and `lead`. The `On the drive:` line is asked for only when the work area holds an entry.
- `cleanAsk(part, closing)`: the pass form begins `ask: clean up: the task passed. Stop what you started; review <part>: remove what no open or planned change needs, keep your one workspace and one build folder for each configuration; delete only the paths your ## Leftovers marks new and git ignores;` and the closing form begins `ask: clean up: the task closes. Stop what you started; remove everything in <part> that no "Keep:" line of plan.md names (a workspace only when nothing is only there), and the paths your ## Leftovers marks new and git ignores;`. Both go on as today from `never the task's work` and end `(<rules file cleanup>)`.
- `closeNote` sends the pass form. The `done.md` branch: today's refusal for `uncleaned` (pass form), then `closeRefusal(state.dir, written(call, ''))`; when it lists uncovered entries, the closing notices of the roles whose parts hold them follow, and for entries of a role that is gone or of the lead: `The lead removes <path> itself, by its full path.` The sentence `remove what is left of <tmp>` in `closeNote` names the work area.
- `guards`: `ready(s)` uses `uncleaned(s.dir)` as today (now with the drive). The `done.md` branch answers `Cleanup owed: <names>. Each writes cleanup-<key>.md after it cleaned its part (<rules file cleanup>).` when `uncleaned` is not empty, then `closeRefusal(s.dir, <the patch's added lines>)`, then today's sentence for the rest.

- [ ] **Step 4: Run the tests, then the whole suite**

Run: `node --test crew/hooks/*.test.js crew/codex/*.test.js`
Expected: PASS. The 0.49.0 test's pinned notice text changes with `cleanAsk`; nothing else in it does.

- [ ] **Step 5: Commit**

```bash
git add -A crew
git commit -m "feat: the pass and the close read the work area, and the close needs a measured line"
```

---

### Task 5: What walks or copies a task folder, and `/crew:status`

**Files:**
- Modify: `crew/hooks/cleanup.js` (`filesIn`, `inspect`, `describe`, `remove`), `crew/hooks/teleport.js` (the `tar` at 202 and the text of its answer), `crew/hooks/status.js` (`status`, and the text of `note` and `shown`)
- Test: `crew/hooks/role-hook.test.js` (the cleanup, teleport and status tests live there), `crew/codex/hook.test.js`

**Interfaces:**
- Consumes: `area.area`, `area.entries`, `partKeys`.
- Produces: `inspect(...)` gains `area: { path, external, marked, entries: number }`; `status(dir, …)` gains `parts: [{ name: string, entries: number, more: boolean }]`.

- [ ] **Step 1: Write the failing tests**

- `/crew:cleanup wa`: with `tmp/engineer/ws/` holding 3 files, the description names `tmp/` once as `work area: <path>, 1 entry (not measured)` and lists none of the 3 files; `remove` deletes the folder with the task. With an outside marked work area: the description names its path, and `remove` deletes it; an outside folder whose mark names another task folder is not deleted and not named.
- Teleport: the `tar` arguments hold `--exclude`, `<task>/tmp` (model on the test that reads the `spawnSync` arguments or the packed list today), and the answer says that the work area stayed on this host and goes with `/crew:cleanup` here.
- Codex transfer (`crew/codex/transfer.js` `snapshot`): a task folder with `tmp/engineer-alex/ws/x` travels without it. This one passes from the start (the code skips `tmp` today); it pins the behaviour.
- `/crew:status`: with `tmp/engineer` holding 4 entries and `tmp/qa` 2, the answer has the line `Work area <path>: engineer-alex 4 entries, qa-quinn 2 entries`; with an empty work area the line is absent.

- [ ] **Step 2: Run them and see them fail**

Run: `node --test --test-name-pattern='2\.3\.0' crew/hooks/role-hook.test.js crew/codex/hook.test.js`
Expected: FAIL: the files of `tmp/` are listed; `tmp/` is packed; no status line. The Codex transfer test passes.

- [ ] **Step 3: Implement**

`filesIn` skips the top-level `tmp` of a task folder. `remove` deletes an outside work area only when `area(dir)` is external and marked. Status counts through `area.entries(path.join(area.path, key))` for each key of each staffed name that is not laid off.

- [ ] **Step 4: Run the tests, then the whole suite**

Run: `node --test crew/hooks/*.test.js crew/codex/*.test.js`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add -A crew
git commit -m "feat: clean-up and teleport leave the work area's files unread; status counts its entries"
```

---

### Task 6: The rules, the role texts and the README

**Files:**
- Create: `crew/rules/cleanup.md`
- Modify: `crew/RULES.md` (the section "Clean up"; the flow's steps 7 and 8; the task-folder table; "Plan changes"), `crew/rules/more-roles.md` (the second QA's `## Tests written`; parts by name), `crew/codex/skills/crew/SKILL.md` (lines 75 and 105 to 117), `README.md`, and the nine strings that cite `("Clean up", in the rules)`: `crew/hooks/continue.js:65,277,300`, `crew/hooks/goal.js:153`, `crew/hooks/role-hook.js:1365,1881,1886,1977,1990`
- Test: `crew/hooks/role-hook.test.js` (beside the three tests that check `rules.length < 50000`)

**Interfaces:**
- Consumes: `rulesFile('cleanup')`.

- [ ] **Step 1: Write the failing test**

```js
test('2.3.0: the rules say how a task keeps its work area small, and the clean-up steps are read on demand', () => {
  const rules = readPlugin('RULES.md');
  const flat = rules.replace(/\s+/g, ' ');
  assert.ok(rules.length < 47942, `RULES.md: ${rules.length} characters`);
  for (const text of [
    'One workspace for the whole task',
    'One build folder for each configuration',
    'named for the configuration, never for a change, a date or a run',
    'Keep the result, not the tree',
    'whether the project\'s compiler or build cache is on, has room and is shared between folders',
    'at the same time as the others',
    'Clean up before you report a change done or passed',
    '- `<name>`: <size>; <why>; until <when>',
    '"Nobody has decided" is not a reason',
    'Work area: <full path>',
    '.crew-task',
    'a subfolder of your part',
    'Keep: <full path>; <size>; <why>',
    'rules/cleanup.md',
  ]) assert.ok(flat.includes(text), text);
  assert.doesNotMatch(flat, /On it you do this, in this order/);
  const steps = readPlugin('rules', 'cleanup.md').replace(/\s+/g, ' ');
  for (const text of [
    'On it you do this, in this order',
    '**Never deleted**',
    '**Never run**',
    'git worktree remove',
    'on a branch that exists outside the workspace',
    'A branch inside a clone is inside the workspace and does not count',
    'On the drive: <size> in <work area>',
    'A sum taken from the records is not a measurement',
    'the task closes',
  ]) assert.ok(steps.includes(text), text);
});
```

- [ ] **Step 2: Run it and see it fail**

Run: `node --test --test-name-pattern='the rules say how a task keeps' crew/hooks/role-hook.test.js`
Expected: FAIL, `rules/cleanup.md` does not exist.

- [ ] **Step 3: Write the texts**

Character sum for `RULES.md`: 47,942 today. Out: "Clean up" from `**After the pass**` to its end, about 3,650. In: the work area and its mark, the part, the five reuse rules, the line on cleaning up before a "done" or a pass, the `## Kept` line and the `Keep:` line, about 2,500. Result: about 46,800.

- `RULES.md`, "Clean up": the introduction; **While you work** with today's bullets, where the scratch bullet becomes the work area and the part (everything directly in the part; `TMPDIR` of a long build is a subfolder of your part), then the reuse rules of the spec's section 2 in its words; **What the plan keeps** with `Keep: <full path>; <size>; <why>` beside today's form; **Clean up before you report a change done or passed** (three sentences: what to do, the `## Kept` line, "Nobody has decided" is not a reason: ask the lead); one closing line naming `rules/cleanup.md` for the steps.
- `rules/cleanup.md`: everything that left `RULES.md`, in today's words, and the new parts of the spec's section 3: the two notices, a role's own workspace (the user's decision, in the spec's words), the lead's measurement before the close and the `done.md` line, the gone role's part, `/crew:cleanup` and the outside work area.
- The flow's steps and "Plan changes": the engineer's "done" and QA's pass each get the half sentence "after it cleaned up its part".
- The nine strings: those that send a role to the steps cite `rulesFile('cleanup')`; a comment keeps its words.
- `README.md`: a section "Storage" (what a task holds, the check at every change, the close, `Work area:` and the mark, what the plugin does not see: one level deep, outside the part, no sizes, a shell write, a teammate's write in its part before its checklist is approved, a lead that writes another task's mark anew; a running task whose builds lie elsewhere gets the `Work area:` line and the mark from its lead; after a teleport or a switch between Claude Code and Codex the work area did not come along).

- [ ] **Step 4: Run the whole suite**

Run: `node --test crew/hooks/*.test.js crew/codex/*.test.js`
Expected: PASS. A test that pins a sentence that moved now reads it from `rules/cleanup.md`.

- [ ] **Step 5: Commit**

```bash
git add -A crew README.md
git commit -m "docs: the rules of the work area, and the clean-up steps as their own file"
```

---

### Task 7: Release 2.3.0

**Files:**
- Modify: `crew/.claude-plugin/plugin.json`, `crew/.codex-plugin/plugin.json`, `README.md`, and every test that pins `'2.2.1'` (`grep -rn -F "'2.2.1'" crew`)

- [ ] **Step 1:** Change the pinned version in the tests to `'2.3.0'`; run the suite; expected FAIL on the version tests only.
- [ ] **Step 2:** Set `"version": "2.3.0"` in both manifests; add the README's release line.
- [ ] **Step 3:** Run `node --test crew/hooks/*.test.js crew/codex/*.test.js`, `claude plugin validate crew`, `claude plugin validate .`. Expected: all pass.
- [ ] **Step 4:** Commit: `git commit -am "release: bump Crew to 2.3.0"`.

---

### Task 8: A live run with a scratch team

**Files:** none in the repo. A scratch repo and a scratch settings folder in the session's scratchpad, a private tmux server, the plugin loaded from this worktree.

- [ ] **Step 1:** Start a lead with one engineer and one QA on a tiny task whose engineer makes a folder in its part. Expected: the engineer's `## Implementation done` is refused with the entry's name, the engineer writes its record and the line then goes through, without a word from the lead.
- [ ] **Step 2:** QA's `Verdict: pass` with a log in its part. Expected: refused, then through after its record.
- [ ] **Step 3:** The lead's `done.md` with the engineer's folder still there. Expected: refused with the entry and the closing notice; after the removal, and with nothing left, `done.md` is written without the `On the drive:` line.
- [ ] **Step 4:** A second scratch task whose `Work area:` names a folder that carries the first task's mark. Expected: `plan.md` is refused with "another task".
- [ ] **Step 5:** In the scratch repo, a task folder whose `done.md`, `plan.md` and `qa-report.md` are dated 2026-12-30, with a folder in `tmp/engineer`. Expected: `/crew:continue` with no name lists it as closed.
- [ ] **Step 6:** Remove the scratch repo, the settings folder and the tmux server, each by its full path, and report what was seen with the pane texts.
