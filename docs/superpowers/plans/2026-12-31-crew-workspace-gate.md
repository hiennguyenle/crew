# Crew 2.3.1: Workspace Gate Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A teammate's write to a file of a git checkout inside the task folder or the task's work area waits for the approved checklist, as product code in the task's own checkout does.

**Architecture:** One function in `crew/hooks/area.js` says whether a file lies in a checkout below a root. The Claude Code gate (`crew/hooks/mates.js`) stops treating such a file as free and lets it fall through to the checklist checks it already has. The Codex guard (`crew/codex/guards.js`) decides such a file before its work-area block, because its later checks would refuse it for good.

**Tech Stack:** Node.js (no dependencies), `node --test`.

**Spec:** `docs/superpowers/specs/2026-12-31-crew-workspace-gate-design.md`

## Global Constraints

- Suite: `node --test crew/hooks/*.test.js crew/codex/*.test.js` (727 passing at the start). Then `claude plugin validate crew` and `claude plugin validate .`.
- Nothing is held before the start is approved, and nothing changes for the lead.
- What is no checkout stays free: logs, build folders, downloads and scratch in a role's part.
- A hook starts no process for this check: file lookups only.
- Every refusal of the Claude Code gate still ends with "the change is not made through the shell either."
- `crew/RULES.md` grows by less than 200 characters.
- Tests and docs hold no host names, project names or personal paths.
- Version `2.3.1` in `crew/.claude-plugin/plugin.json` and `crew/.codex-plugin/plugin.json`.

## Review Focus

1. A log in `tmp/<role>/` of a task folder that itself lies inside a git repo (every Codex task folder does): it stays free. Pinned in Task 1 (unit) and Task 2 (Codex).
2. A new file in a folder that is not on the drive yet, and a path given through a link: still seen as workspace code. Pinned in Task 1 (unit).
3. With an approved checklist the write goes through in both tools, also where a later check would refuse it (Codex: a path with `.crew-codex` in it, a folder outside the checkout). Pinned in Tasks 1 and 2.
4. An engineer whose checklist is approved but whose plan change waits for its steps: held in the workspace as in the checkout. Pinned in Task 1.
5. The answers that come first stay first: an unmarked outside work area, the mark's own file, and `.git` internals in Codex. Pinned in Tasks 1 and 2.

---

### Task 1: The shared check and the Claude Code gate

**Files:**
- Modify: `crew/hooks/area.js` (new export `checkout`)
- Modify: `crew/hooks/mates.js` (`gate`)
- Test: `crew/hooks/area.test.js`, `crew/hooks/mates.test.js`

**Interfaces:**
- Produces: `checkout(root: string, file: string): boolean` exported from `crew/hooks/area.js`. True when a folder from the file's folder up to `root`, `root` itself excluded, holds an entry `.git` (a folder or a file). False for a file that is not below `root`. Both paths are resolved inside the function; the file need not exist (its first folder that is on the drive is resolved).

- [ ] **Step 1: Write the failing unit test** in `crew/hooks/area.test.js`, named `2.3.1: a file of a git checkout below a root is told apart from what lies beside it`:

```js
const root = tmp('co-'); // resolved
const ws = path.join(root, 'engineer', 'ws');
fs.mkdirSync(path.join(ws, '.git'), { recursive: true });
assert.equal(checkout(root, path.join(ws, 'src', 'new', 'a.c')), true); // folders not on the drive yet
assert.equal(checkout(root, path.join(ws, '.git', 'config')), true);
assert.equal(checkout(root, path.join(root, 'engineer', 'build.log')), false);
const tree = path.join(root, 'qa', 'wt');
fs.mkdirSync(tree, { recursive: true });
fs.writeFileSync(path.join(tree, '.git'), 'gitdir: /elsewhere\n'); // a git worktree
assert.equal(checkout(root, path.join(tree, 'a.c')), true);
// The root is not looked at, and nothing above it: a root inside a repo holds no checkout by that.
fs.mkdirSync(path.join(root, '.git'));
assert.equal(checkout(root, path.join(root, 'notes.md')), false);
assert.equal(checkout(path.join(root, 'engineer'), path.join(root, 'engineer', 'build.log')), false);
assert.equal(checkout(path.join(root, 'qa'), path.join(ws, 'src', 'a.c')), false); // not below the root
// Either side may come through a link.
const link = path.join(tmp('co-link-'), 'l');
fs.symlinkSync(root, link);
assert.equal(checkout(link, path.join(ws, 'src', 'a.c')), true);
assert.equal(checkout(root, path.join(link, 'engineer', 'ws', 'src', 'a.c')), true);
```

- [ ] **Step 2: Run it.** `node --test --test-name-pattern="2.3.1" crew/hooks/area.test.js`. Expected: FAIL, `checkout is not a function`.

- [ ] **Step 3: Implement `checkout` in `crew/hooks/area.js`** with the file's `real` and `within`, and export it.

- [ ] **Step 4: Run it.** Expected: PASS.

- [ ] **Step 5: Write the failing gate test** in `crew/hooks/mates.test.js`, named `2.3.1: a workspace's code waits for the approved checklist, in the task folder and in a marked work area`, with the file's helpers (`scene`, `edit`, `held`, `impl`, `STEPS`, `REVIEW`). For each mode `pane`, `in`, `three`:
  - No checklist; `ws = <dir>/tmp/engineer/ws` with a `.git` folder. `held(s.who, <ws>/src/a.c, /write .*impl-checklist\.md/)`; a Write of `<dir>/tmp/engineer/build.log` answers `''`; a clone outside `tmp/` (`<dir>/clone/.git`) is held the same; a worktree (`.git` is a file) is held the same.
  - The refusal names what stays free: `assert.match(edit(s.who, <ws>/src/a.c), /no git checkout/)`.
  - Checklist approved: all three answer `''`.
  - Checklist approved, `## Implementation done` written and a plan change of this engineer with no steps yet (the scene the file's plan-change test builds): the workspace file is held with `/Plan change 1 is yours/`.
  - The start not approved: the workspace file answers `''`.

  Then once, in `pane` mode:
  - A marked work area outside the task folder (`Work area: <out>/<task>` in the plan, the mark's first line the task folder): workspace file held without a checklist, a log beside it `''`, the mark's file still answers `/The mark of the work area is the lead's to write/`, approved answers `''`. The same folder without its mark still answers with the text of `areaOwed`.
  - QA (`role: 'qa'`) without a test checklist: held with `/test-checklist/`.
  - Not placed (`placed: false`, checklist approved): the workspace file in `tmp/` of its task folder answers `/open your brief with the Read tool/`, a log beside it `''`.

- [ ] **Step 6: Run it.** `node --test --test-name-pattern="2.3.1" crew/hooks/mates.test.js`. Expected: FAIL at the first `held` (the write is free today).

- [ ] **Step 7: Change `gate` in `crew/hooks/mates.js`.** Three places, in this order of the function:
  - Not placed: a file inside one of `folders(input, env)` is free only when `checkout(<that folder>, file)` is false.
  - The task folder: `inside(mate.dir)` is free only when `checkout(mate.dir, file)` is false. A file of the task folder never enters the outside-work-area block.
  - The marked outside work area: the unmarked answer and the mark's refusal stay first; then free only when `checkout(work.path, file)` is false.

  What is not free falls through to the checks below, unchanged. The `wait` sentence becomes: `Until then only the task's own files (${mate.dir}) and what lies in no git checkout in the work area are yours to write, and the change is not made through the shell either.`

- [ ] **Step 8: Run the two test files, then the suite.** Expected: PASS, 729 tests.

- [ ] **Step 9: Commit.** `fix: a workspace's code in the task folder or the work area waits for the approved checklist`

### Task 2: The Codex guard

**Files:**
- Modify: `crew/codex/guards.js` (`checkFile`)
- Test: `crew/codex/hook.test.js`

**Interfaces:**
- Consumes: `checkout(root, file)` from `crew/hooks/area.js` (Task 1).

- [ ] **Step 1: Write the failing test** in `crew/codex/hook.test.js`, named `2.3.1: a Codex worker's patch to workspace code waits for its checklist`, with `fixture(t)`, `start()` and a worker as the file's other tests make one (`spawn_agent` for `engineer_alex`, `SubagentStart` with the child's transcript). The fixture's checkout is a git repo, so the task folder lies inside one. With `ws = .crew-codex/example/tmp/engineer-alex/ws` holding a `.git` folder, and `out` a marked work area outside the checkout (`Work area: <root>/out/example`, written as the file's 2.3.0 tests do) with `out/engineer-alex/ws/.git`:
  - No approved checklist: an Add patch of `<ws>/src/a.c` is denied with the reason `Checklist review required.`; so is one of `<out>/engineer-alex/ws/src/a.c`.
  - An Add patch of `.crew-codex/example/tmp/engineer-alex/build.log` is not denied, and neither is `<out>/engineer-alex/build.log`.
  - An Add patch of `<ws>/.git/config` is denied with `Separate task or repository records.`
  - After `write('impl-checklist.md', '## Review 1 by lead\nVerdict: approved\n')`: both workspace patches are not denied; `<ws>/.git/config` is still denied.

- [ ] **Step 2: Run it.** `node --test --test-name-pattern="2.3.1" crew/codex/hook.test.js`. Expected: FAIL (the first patch is not denied today).

- [ ] **Step 3: Change `checkFile` in `crew/codex/guards.js`.** After `const work = area(s.dir);` and before the work-area block, for a worker (`m`) only: the root is `s.dir` for a file of the task folder, `work.path` for a file of a marked outside work area, else none. When `checkout(root, file)`: a path part `.git` between root and file answers `Separate task or repository records.`; a checklist that is not approved answers `Checklist review required.`; otherwise the function goes on as today.

- [ ] **Step 4: Run the file, then the suite.** Expected: PASS, 730 tests.

- [ ] **Step 5: Commit.** `fix: a Codex worker's patch to workspace code waits for its checklist`

### Task 3: Texts and the release

**Files:**
- Modify: `README.md`, `crew/rules/cleanup.md`, `crew/RULES.md`
- Modify: `crew/.claude-plugin/plugin.json`, `crew/.codex-plugin/plugin.json`
- Modify: the tests that pin the version (the files `git show --stat 6b6c213` lists)
- Test: `crew/hooks/role-hook.test.js` (the 2.3.0 test of the rule texts)

- [ ] **Step 1: Write the failing text test**: in the test `2.3.0: the rules say how a task keeps its work area small…` add
  - README: does not match `/not held by that gate/`, and matches `/git checkout in the task folder or the work area waits for the approved checklist/`.
  - `crew/rules/cleanup.md` matches `/waits for your approved checklist/`.
  - `crew/RULES.md` matches `/waits for the approved checklist/` in the bullet "One workspace for the whole task".

- [ ] **Step 2: Run it.** Expected: FAIL on the README line.

- [ ] **Step 3: Write the texts.**
  - README, in the limits of "No junk left on the drive": replace the sentence "A teammate may write in its part before its checklist is approved, so a workspace there is not held by that gate." with the rule and its limits: a file of a git checkout in the task folder or the work area waits for the approved checklist, as the checkout's own code does; logs, build folders and scratch outside a checkout stay free; a tree of several repos with no git at its top and sources unpacked without git are not seen as a workspace; a write through the shell is not seen.
  - `crew/rules/cleanup.md`, in the paragraph "A workspace of your own": one sentence, its code waits for your approved checklist like the checkout's, and the plugin refuses a write to it until then.
  - `crew/RULES.md`, bullet "One workspace for the whole task": one sentence, its code waits for the approved checklist like the checkout's own.

- [ ] **Step 4: Bump to 2.3.1** in both manifests and in every test that pins `2.3.0` as the current version, and add the README's version line as `6b6c213` did for 2.3.0.

- [ ] **Step 5: Run the suite and both validations.** Expected: 730 passing, `Validation passed` twice.

- [ ] **Step 6: Commit.** `release: bump Crew to 2.3.1`

## After the tasks

One fresh reviewer reads the whole branch with the Review Focus above. Not planned: a live run with a scratch team (the rule is a pure path check, and the closing report says "not seen live").
