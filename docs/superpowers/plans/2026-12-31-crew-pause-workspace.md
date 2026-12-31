# Crew 2.3.2: Pause Holds Workspace Code Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A paused teammate's write to a file of a git checkout inside the task folder is refused like its other product edits.

**Architecture:** One more condition in the teammate's write check of `crew/hooks/pause.js`, with `checkout(root, file)` from `crew/hooks/area.js` (2.3.1). No new function.

**Tech Stack:** Node.js (no dependencies), `node --test`.

**Spec:** `docs/superpowers/specs/2026-12-31-crew-pause-workspace-design.md`

## Global Constraints

- Suite: `node --test crew/hooks/*.test.js crew/codex/*.test.js` (730 passing at the start). Then `claude plugin validate crew` and `claude plugin validate .`.
- Nothing changes for the lead, for Codex, or for a task that is not paused.
- The standup file, a checklist and a log in the task folder stay writable during a pause.
- The refusal text of the pause check is unchanged.
- Tests and docs hold no host names, project names or personal paths.
- Version `2.3.2` in `crew/.claude-plugin/plugin.json` and `crew/.codex-plugin/plugin.json`.

## Review Focus

1. A paused teammate's standup file and checklist: still writable.
2. A log in `tmp/<role>/` of a task folder that lies inside a git repo: still writable (the walk stops at the task folder).
3. A teammate in its own pane, placed and not placed: held the same way as an in-process one.
4. A task that is not paused, and a `paused.md` whose lead does not run: nothing is held by this check.
5. The lead during a pause: its writes are as before.

---

### Task 1: The pause check, its texts and the release

**Files:**
- Modify: `crew/hooks/pause.js` (`guard`, the write check for a teammate)
- Modify: `README.md` (the line "While a task is paused"), `crew/skills/pause/SKILL.md` (step 4)
- Modify: both `plugin.json` manifests and the tests that pin the version
- Test: `crew/hooks/role-hook.test.js`, the test `0.40.0: /crew:pause marks the task, gives the pause notices, and the hook holds lead and teammates until /crew:continue`

**Interfaces:**
- Consumes: `checkout(root: string, file: string): boolean` from `crew/hooks/area.js`.

- [ ] **Step 1: Write the failing assertions** in that test. Before the pause (next to "Not paused: nothing is held"), with `ws = <dir>/tmp/engineer/ws` holding a `.git` folder: a Write of `<ws>/src/a.c` by the in-process engineer answers `''`. In the loop over the three teammates during the pause:

```js
denied(write(who, path.join(dir, 'tmp', 'engineer', 'ws', 'src', 'a.c')), /Edit nothing but the task files now/);
assert.equal(write(who, path.join(dir, 'tmp', 'engineer', 'build.log')), '');
```

  After the loop: the lead's Write of `<dir>/handover.md` answers as it does on main (read the answer on main first and pin that). And the texts: the README and `crew/skills/pause/SKILL.md`, with whitespace flattened, match `/outside the task folder,? (and|or) (of )?a workspace's code inside it/`.

- [ ] **Step 2: Run it.** `node --test --test-name-pattern="0.40.0: /crew:pause marks" crew/hooks/role-hook.test.js`. Expected: FAIL at the first `denied` (the write goes through today).

- [ ] **Step 3: Change the check in `crew/hooks/pause.js`:** refused when the file is not inside the task folder, or when `checkout(own, file)`.

- [ ] **Step 4: Write the two texts** so they match the assertion.

- [ ] **Step 5: Bump to 2.3.2** in both manifests and in every test that pins `2.3.1` as the current version.

- [ ] **Step 6: Run the suite and both validations.** Expected: 730 passing, `Validation passed` twice.

- [ ] **Step 7: Commit.** `fix: a paused teammate cannot edit workspace code in the task folder` and `release: bump Crew to 2.3.2`

## After the task

One fresh reviewer reads the whole branch with the Review Focus above. Not planned: a live run with a scratch team.
