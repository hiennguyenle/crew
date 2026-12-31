# Crew 2.4.0: `/crew:tasks` Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** One read-only command, `/crew:tasks` in Claude Code and `$crew tasks` in Codex, lists every Crew task stored on this machine, grouped by repo, with one status each.

**Architecture:** A new module `crew/hooks/tasks.js` finds the task homes, reads each task once and builds the text. The Claude Code prompt hook answers the command with that text and no model call, as it does for `/crew:status`; the Codex prompt hook returns it as the command's context, as it does for `doctor`. Nothing is stored.

**Tech Stack:** Node.js (no dependencies), `node --test`.

**Spec:** `docs/superpowers/specs/2026-12-31-crew-tasks-command-design.md`

## Global Constraints

- Before Task 1: rebase this branch onto the main that holds Crew 2.3.2. Suite: `node --test crew/hooks/*.test.js crew/codex/*.test.js`. Then `claude plugin validate crew` and `claude plugin validate .`.
- **Time.** The prompt hook has 5 seconds. One pass over each record folder. No process per record or per task: `repoRoot` (it starts git) only for the session's own folder; `runningIds(env)` once; one `runningOf` call for all Codex owners. Reading stops 1,500 ms after it began: what was read is printed and the rest is counted.
- **Length.** The text is at most 9,000 characters on every path (the plugin's notes stay under 10,000).
- **Read only.** The listing creates, changes and removes nothing, in any of the three homes.
- **Only real task homes:** `<repo>/.crew` by the rule of `inRepo`, a folder directly in the Crew home that holds `repo.txt`, `<repo>/.crew-codex`, and Codex's fallback folder of a repo. A record's `dir` is data: its parent is used only when it is one of these.
- **Nothing throws out of the listing.** A record, a home or a task that cannot be read is skipped and counted.
- Tests set `CLAUDE_CONFIG_DIR`, `CREW_HOME`, `CODEX_HOME` and `HOME` to temp folders. Tests, docs and the pull request hold no host names, project names or personal paths.
- Version `2.4.0` in `crew/.claude-plugin/plugin.json` and `crew/.codex-plugin/plugin.json`.

## Review Focus

1. A thousand session records, and a folder that is slow or gone: the answer still comes, within the time above.
2. A record whose `dir` points at a folder that is no task home: the folders beside it are not listed as tasks.
3. One task name in two places: in `.crew` and in the old home (one task, the old one, as `tasksOf` has it); in `.crew` and in `.crew-codex` (two tasks, one per tool).
4. Many repos, many tasks and long paths: the text stays under the limit and says how much it left out, in the answer, in the note and in Codex.
5. Odd content: a record that is no JSON, a task folder without `plan.md`, an owner record of another host: a line or a skip, never an error.

---

### Task 1: The listing

**Files:**
- Create: `crew/hooks/tasks.js`
- Test: `crew/hooks/tasks.test.js`

**Interfaces:**
- Produces, exported from `crew/hooks/tasks.js`:
  - `homes(cwd: string, env): { home: string, repo: string, tool: 'claude' | 'codex' }[]`: the session's repo first.
  - `statusOf(dir: string): { status: 'moved' | 'handed over' | 'done' | 'paused' | 'passed' | 'in progress' | 'planning', why: string }`.
  - `rows(cwd: string, env, deps?: { now?: () => number, budgetMs?: number }): { repos: { repo: string, here: boolean, tasks: { task, dir, tool, status, why, lead: boolean, changed: number }[] }[], unread: number, skipped: number }`.
  - `text(cwd: string, env, deps?): string`: what the user sees, at most 9,000 characters.

**Decisions:**
- **Repos** come from: the session's own repo (`repoRoot(cwd)`); every folder directly in `crewHome(env)` that holds `repo.txt` (its first line is the repo); the `dir` of every record in the Claude Code record folder (`statePath`'s folder) and in `codexHome(env)`, when its parent is a real task home (constraint above); a Codex record's `repo`. For each repo all four homes are looked at.
- **A task** is a folder in a home whose name matches `TASK_RE`. In one tool a name is listed once: the old home before `.crew` (as `taskHomes` orders them), `.crew-codex` before the fallback folder. The same name in both tools is two tasks.
- **Status**, the first that applies: `moved` (`stage(dir).teleported`); `handed over` (the folder holds `.handover.json`); `done` (`closed`); `paused` (`pausedIn(dir)`); `passed` (`passed`; `why` is `closeWhy(dir)` when a `done.md` is there and does not close); `in progress` (`approved`); else `planning`.
- **Lead running:** Claude Code: a record with `role: 'lead'` whose `dir` is the task folder and whose session id is in `runningIds(env)`. Codex: the task's `.owner.json` names this host and a process, is neither released nor closed, and that process runs, judged for all owners in one `runningOf` call with the owner file's write time.
- **Last change:** the newest change time of the task folder and of the entries directly in it. Nothing below is read.
- **Order:** the session's repo first, then repos by their newest change. In a repo: tasks with a running lead, then the other unfinished ones, then `done` and `moved`; each group newest first.
- **What is printed:** per repo a header `<name>  <path>` (with `(this repo)` for the session's own), every unfinished task, then at most 3 finished ones and `and <n> more done`. When the next line would pass 9,000 characters the text ends with `and <n> more tasks in <m> repos`. Then, when they apply, `Not read in time: <n> tasks.` and `Skipped: <n> records or folders that could not be read.` The last line says how to go on with one, for both tools.
- **A line:** `  <task>  <status>  <Claude Code | Codex>  <lead running | ''>  <when>`, in columns; `when` is `<n> min ago`, `<n> h ago`, `yesterday`, `<n> days ago`, or the date.
- With no task anywhere: `No Crew tasks are stored on this machine.`

- [ ] **Step 1: Write the failing tests** in `crew/hooks/tasks.test.js`, one `test()` each, with a helper that builds a temp machine (the three homes, two git-less repo folders, records written as JSON files):
  - `every status has its line`: seven task folders in one `.crew`, one per status (plan first line approved or not, `paused.md`, `qa-report.md` with `Verdict: pass`, `done.md` after the report, `teleported.md`, `.handover.json`); `statusOf` gives each status, and `text` holds each name with its status.
  - `tasks of both tools and of other repos are found`: repo A is `cwd` with one task in `.crew` and one in `.crew-codex`; repo B is reached only through a Claude Code record's `dir`; repo C only through `repo.txt` in the Crew home; repo D only through a Codex record. All are listed, A first and marked `(this repo)`.
  - `a name is one task in a tool and two across tools`: the same name in the old home and in `.crew` is one line; in `.crew` and `.crew-codex` two lines.
  - `a record that points elsewhere lists nothing`: a record whose `dir` is `<temp>/docs/notes` with a sibling folder `<temp>/docs/taxes`: neither appears. Also a record that is no JSON, a `dir` that is gone, a home that is a file: no error, `skipped` counts them.
  - `a running lead is marked`: a Claude Code lead record plus a session file with this process's id marks its task `lead running`; a lead record with a dead process id does not; a Codex `.owner.json` with this process's id and this host does, one of another host does not.
  - `the order and the cut`: 5 unfinished and 6 done tasks in one repo print 5 + 3 lines and `and 3 more done`; 40 repos with long paths and 10 tasks each stay at or under 9,000 characters and end with `and <n> more tasks in <m> repos`.
  - `the clock`: with `deps.now` that jumps past `budgetMs` after the first task, `rows` returns that task, `unread` counts the rest, and `text` says `Not read in time`.
  - `a thousand records`: 1,000 Claude Code records over 50 task folders are listed in under 1,500 ms of real time.
  - `nothing is written`: the list of files with their change times in the three homes and both repos is the same before and after `text`.
- [ ] **Step 2: Run them.** `node --test crew/hooks/tasks.test.js`. Expected: FAIL, `Cannot find module './tasks.js'`.
- [ ] **Step 3: Implement `crew/hooks/tasks.js`** with what the plugin has: `crewHome`, `inRepo`, `oldTaskDir`, `repoRoot`, `statePath`, `readState`, `TASK_RE` (role-hook.js); `stage`, `closeWhy`, `runningIds`, `runningOf` (continue.js); `pausedIn` (pause.js); `codexHome` and the fallback path (handover.js; export them if they are not). Every read of a record, a home and a task sits in its own try/catch.
- [ ] **Step 4: Run them.** Expected: PASS. Then the suite.
- [ ] **Step 5: Commit.** `feat: the list of every Crew task on this machine`

### Task 2: `/crew:tasks` in Claude Code

**Files:**
- Modify: `crew/hooks/role-hook.js` (the prompt hook, where `/crew:status` is matched)
- Create: `crew/skills/tasks/SKILL.md`
- Test: `crew/hooks/tasks.test.js`

**Interfaces:**
- Consumes: `text(cwd, env)` (Task 1); `answered(text)` and `output('UserPromptSubmit', note)` of role-hook.js.

- [ ] **Step 1: Write the failing tests** (through the hook's `handle`, as the status tests do):
  - `the plugin answers /crew:tasks itself`: from a session with no role, the reply is `{ continue: false, … }` and its `systemMessage` starts with `Crew tasks on this machine`. The same from a lead's session, from a lead whose task is paused, from a teammate's session, and with `cwd` a folder that is no repo (the list has no `(this repo)`).
  - `where the hook cannot end the prompt, the model gets the list`: on the plain path (as `/crew:status` is tested there) the reply is a note that starts `CREW TASKS:` and tells the model to show the list as it is, take no role and change nothing.
  - `/crew:tasks takes no role and stores nothing`: no record for the session exists afterwards, and the homes are unchanged.
  - `the skill file is there`: `crew/skills/tasks/SKILL.md` has `name: tasks` and `disable-model-invocation: true`.
- [ ] **Step 2: Run them.** Expected: FAIL (the prompt passes through today).
- [ ] **Step 3: Route the command** next to `/crew:status`, and write the skill file on the pattern of `crew/skills/status/SKILL.md`: the plugin answers; if a note stands above, show its list and do nothing else.
- [ ] **Step 4: Run them, then the suite.** Expected: PASS.
- [ ] **Step 5: Commit.** `feat: /crew:tasks lists every task, answered by the plugin`

### Task 3: `$crew tasks` in Codex

**Files:**
- Modify: `crew/codex/hook.js` (`commands`, and an early answer as `doctor` has), `crew/codex/skills/crew/SKILL.md`
- Test: `crew/codex/hook.test.js`

**Interfaces:**
- Consumes: `text(cwd, env)` (Task 1).

- [ ] **Step 1: Write the failing test** `$crew tasks lists the tasks of both tools, also in a session that leads none`: in a fresh fixture session, with one task folder in `.crew-codex` and one in `.crew` of the fixture's repo, `prompt('$crew tasks')` holds both names with `Codex` and `Claude Code`; the same after `start()`; the files of the fixture are unchanged by the call in the fresh session.
- [ ] **Step 2: Run it.** Expected: FAIL (`tasks` is no command).
- [ ] **Step 3: Add the command.** It answers before any task is needed. The skill gets one line in its command list.
- [ ] **Step 4: Run it, then the suite.** Expected: PASS.
- [ ] **Step 5: Commit.** `feat: $crew tasks in Codex`

### Task 4: The teammates' cmux tab gets a name

Asked for by the user on 2026-12-31, while this plan was being built: the split that shows the teammates is titled with its attach command (`exec '/usr/bin/tmux' -L claude-swarm-… attach`), because the plugin opens it without a name.

**Files:**
- Modify: `crew/hooks/panes.js` (`open`, `show`), `crew/hooks/role-hook.js` (the call of `show` after a spawn passes the task's name)
- Test: `crew/hooks/role-hook.test.js` (the test that plays cmux 2 with a fake `exec`)

**Decisions:**
- The name is `<task> team` (the user's choice).
- In cmux 2 (the `cmux-tui` path of `open`): after the split, one call `tab <tab id> rename <name>`. The tab id is the split's `tab_id`, or that of `terminal <its terminal_id> show` when the split's answer has none. A rename that fails changes nothing else: the split stays and the lead's note is the same.
- The older cmux (`new-split`) is left as it is: no way to name its split was checked.
- `show` without a task name renames nothing. The PANES note names the tab.

- [ ] **Step 1: Write the failing assertions** in that test: with the task `battery-fix`, the fake `exec` sees `['tab', 'tab_2', 'rename', 'battery-fix team']` after the split and after the attach command is written; with a split answer that has no `tab_id`, the id comes from `terminal term_2 show`; when the rename throws, the note still starts `PANES: a split to the right`; the note holds `battery-fix team`.
- [ ] **Step 2: Run it.** Expected: FAIL (no rename call today).
- [ ] **Step 3: Implement** in `open` and `show`, and pass the task's name from role-hook.js.
- [ ] **Step 4: Run it, then the suite.** Expected: PASS.
- [ ] **Step 5: Commit.** `fix: the teammates' cmux tab is named after the task`

### Task 5: Texts, the release and one live look

**Files:**
- Modify: `README.md` (the command table and a short section), both `plugin.json` manifests, the tests that pin the version
- Test: `crew/hooks/tasks.test.js`

- [ ] **Step 1: Write the failing text test:** the README's command table has a row for `/crew:tasks`, and the README names `$crew tasks`, each status word, and the limit that a repo is found through the shared home or a session record.
- [ ] **Step 2: Run it.** Expected: FAIL.
- [ ] **Step 3: Write the README row and section**, and bump to 2.4.0 in both manifests and in every test that pins the version.
- [ ] **Step 4: Run the suite and both validations.** Expected: all passing, `Validation passed` twice.
- [ ] **Step 5: One live look.** In a private tmux server, a Claude Code session with the plugin loaded from this worktree, in a scratch repo: type `/crew:tasks`. Expected: the list appears with "Answered by the Crew plugin, no model call", and nothing is left behind but the session's own files, which are then removed. What the list shows of this machine stays out of the docs.
- [ ] **Step 6: Commit.** `release: bump Crew to 2.4.0`

## After the tasks

One fresh reviewer reads the whole branch with the Review Focus above.
