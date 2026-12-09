# Crew report Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** `node report.js <task dir>` and `/crew:report` write one self-contained `report.html` per crew task, laid out per plan change.

**Architecture:** A new `crew/hooks/report.js` reads the task's `.md` files. It splits them into `## ` sections and places each section under a plan change: by `Change N`, by a `C<N>.` or `C<N>-` id, or by its position in the file. It renders the result with a small built-in markdown converter, after escaping everything. The board rows come from `status.js`'s `current()`, and each change's state from continue.js's `stage()`.

**Tech Stack:** Node (built-ins only) and `node --test`.

**Spec:** `docs/superpowers/specs/2026-12-09-crew-report-design.md`

## Global Constraints

- No dependency, no network, and no script in the page. All CSS is inline.
- Every `## ` section of every task `.md` appears exactly once in the page.
- All file text is HTML-escaped before any markup is added.
- It writes only `<task dir>/report.html`.
- The version goes to 0.31.0. The `.version, '0.30.0'` pins in the test file all move to `'0.31.0'`.
- No attribution lines in commits.

## Review Focus

- A file with no `## ` heading at all, such as `layoffs.md`, must still appear. Its text becomes one section with an empty heading.
- A heading such as `## Changes 4, 8` goes to change 4. `## Change 7 done` goes to change 7.
- `## Change 17` named in a checklist when the plan has no Change 17 goes to "Not tied to a change".
- The text before a file's first `## ` (its intro, a `Verdict:` line) is kept as the first section.
- If `status` throws (no team, no records), the page is still written, without the board.

---

### Task 1: report.js: sections, placement, rendering

**Files:**
- Create: `crew/hooks/report.js`
- Test: `crew/hooks/role-hook.test.js` (a new section `// --- 0.31.0: the report ---` at the end)

**Interfaces:**
- Consumes: `stage(dir)` and `read(dir, file)` from `./continue.js`, which give `changes: [{n, engineer, state}]` for open changes only. A change missing from that list counts as `done`.
- Produces:
  - `sections(text) -> [{heading, body}]`. The heading has no `## `. The text before the first heading becomes `{heading: '', body}`, and only when it isn't blank.
  - `changeOf(heading) -> number | null`, by rules 1 and 2 of the spec.
  - `place(files, numbers) -> { byChange: Map<n, [{file, heading, body, byPosition}]>, other: [...] }`, by rules 1 to 5. `files` is `[{name, text}]` with plan.md left out.
  - `markdown(text) -> html`.
  - `report(dir, { rows = null, now = Date.now() }) -> html`.

- [ ] **Step 1: Write the failing tests.** Build each fixture task dir with `fs.mkdtempSync`, the way the 0.30.0 tests do.
  - `0.31.0: report: every heading once, placed by change, id and position`:
    - **plan.md:** `Start: approved by the user`, `## 1. Intent`, `## Change 20 (user): looper`, `## Goal (user)`, `## Change 22 (user): screen`.
    - **impl-checklist.md:** `## Steps`, `## Change 20 (engineer-2), steps`, `## Review 1 by principal-engineer (2026-12-08 10:00, dated)`, `## Lead review (Change 22): patches C22-0`, `## engineer-2, 14:02: F-C22-1 fixed`, `## Change 17 stray`.
    - **layoffs.md:** `engineer-ben: laid off 10:00`, with no heading.
    - **Assertions:**
      - Each heading text occurs exactly once in `report(dir)`.
      - The "Review 1 … dated" section sits inside change 20's block and carries `placed by position`.
      - `Lead review (Change 22)` and `F-C22-1` sit in change 22's block.
      - `## Steps`, `Change 17 stray` and `laid off` sit in the "Not tied to a change" part.
      - `Goal (user)` sits in change 20's block.
      - `1. Intent` comes before the first change block.
  - `0.31.0: report: escaped, and a folder with only plan.md`:
    - With a plan whose `## Change 1` body holds `<script>alert(1)</script>`, the output contains `&lt;script&gt;` and no `<script`.
    - A folder with only plan.md returns HTML that starts with `<!DOCTYPE html>` and contains no board table when `rows` is null.
  - `0.31.0: report: markdown basics`: `markdown('- [x] a\n- [ ] b\n\n\`\`\`\n<b>\n\`\`\`\n**c** \`d\`')` contains a checked and an unchecked box, `<pre>` holding `&lt;b&gt;`, `<strong>c</strong>` and `<code>d</code>`.
  - `changeOf('Changes 4, 8')` is 4. `changeOf('Change 7 done')` is 7. `changeOf('Question 4')` is null.
- [ ] **Step 2: Run the tests.** `node --test --test-name-pattern=0.31.0 crew/hooks/role-hook.test.js`. Expected: FAIL, because `report.js` is missing.
- [ ] **Step 3: Implement report.js.**
  - **File order:** plan.md first, then `impl-checklist*.md`, `test-checklist*.md`, `qa-report.md`, `questions-*.md`, `handoff-*.md`, then every other `.md` sorted. `sessions.md` is left out; it holds ids, not work.
  - **Rule 3 (position):** carry the last placed change within one file. Reset it per file.
  - **Plan sections:** those before the first `## Change` are "the plan". Those after one join the change above, as `planExtra`.
  - **Each change block:** a `<section id="change-N">` with an `<h2>` holding the plan heading, then the state and engineer, then the ticked and open counts. Count `- [x]` and `- [ ]` across the change's placed sections.
  - **The page top:** a contents list linking to each change, then the board table built from `rows`.
  - **Folding:** every placed section is a `<details><summary>file · heading</summary>…</details>`.
- [ ] **Step 4: Run the tests.** Same command. Expected: PASS.
- [ ] **Step 5: Commit.** `git add crew/hooks/report.js crew/hooks/role-hook.test.js && git commit -m "feat: report.js builds one HTML page per crew task, laid out per plan change"`

### Task 2: CLI, /crew:report, docs, version

**Files:**
- Modify: `crew/hooks/report.js` (the CLI and `note`), and `crew/hooks/role-hook.js` (the route for /crew:report)
- Create: `crew/skills/report/SKILL.md`
- Modify: `README.md` (the command table, a "See the progress" paragraph, the file list), `crew/.claude-plugin/plugin.json` to 0.31.0, and the version pins in the test file.

**Interfaces:**
- Consumes:
  - `report()` from Task 1.
  - `current`, `leadOf` and `own` from status.js. Export `current` and `own`, which aren't exported yet.
  - `readState` from role-hook.js. Require it inside the function, because role-hook.js requires report.js lazily too.
- Produces: `node report.js <task dir>` writes `<dir>/report.html` and prints:

  ```
  Wrote <dir>/report.html
  Copy it to your Mac: scp <host>:<dir>/report.html .
  ```

  `<host>` is `os.hostname()`. With no dir, or a dir without `plan.md`, it prints usage to stderr and exits with 1.

- [ ] **Step 1: Write the failing tests.**
  - `0.31.0: report CLI writes report.html and prints the scp line`: spawn `node report.js <fixture dir>` with `HOME` set to a temp dir. Assert exit 0, that `report.html` exists and starts with `<!DOCTYPE html>`, and that stdout matches `/^Copy it to your Mac: scp .+:.+report\.html \.$/m`.
  - The missing-plan case: exit code 1.
  - Change the version pins to `'0.31.0'`.
- [ ] **Step 2: Run the tests.** Expected: FAIL, because the CLI is missing and the version is 0.30.0.
- [ ] **Step 3: Implement.**
  - **The CLI:** build the rows with `current(dir, leadOf(dir, env), env)` inside try/catch, falling back to null. Write the file and print the two lines.
  - **`note(sessionId, env) -> string` in report.js:**
    - It reads `readState(sessionId, env)`.
    - **Not a lead, or no state:** it returns "This session is not a crew lead: /crew:report runs in the lead's terminal. Tell the user and stop."
    - **Otherwise:** it writes the report for `state.dir`, with the rows from `own(state, sessionId, env)` inside try/catch. It returns "The report is written. Pass these lines on to the user unchanged, and do nothing else:" followed by the two CLI lines.
  - **The route in role-hook.js `handle()`:** next to the `/crew:(status|brief)` branch, `/^\/crew:report(?=\s|$)/` returns `output('UserPromptSubmit', require('./report.js').note(input.session_id, env))`.
  - **Its tests:**
    - For a session with a lead record, `handle({hook_event_name: 'UserPromptSubmit', prompt: '/crew:report', session_id}, env)` writes `report.html` in its dir, and the additionalContext contains `scp`.
    - For a non-crew session, the additionalContext says "not a crew lead".
  - **SKILL.md:**
    - **Frontmatter:** `name: report`, `disable-model-invocation: true`, and a description.
    - **The body:** follow the note above it, which starts "The report is written" or says "not a crew lead". If there is no note, the hook did not run: say so and stop. Write no file and send no notice.
  - **README and plugin.json:** update them.
- [ ] **Step 4: Run the whole suite.** `node --test crew/hooks/role-hook.test.js`. Expected: all pass.
- [ ] **Step 5: Commit.** `git commit -am "feat: /crew:report and node report.js write report.html for the task; 0.31.0"`, plus `git add` for the new skill file.
