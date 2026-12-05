# Workflow roles for Claude Code sessions: design

Date: 2026-12-01. Status: approved by the user on 2026-12-01.

Lines marked **(decided)** are choices the user made. Lines marked **(my call)** are
defaults chosen while writing this and are open to correction.

## Intent

Three slash commands that give the active Claude Code terminal session a role on a
named task:

- `/workflow:principal-engineer <task>`
- `/workflow:engineer <task>`
- `/workflow:qa <task>`

The user runs one session per role, each in its own terminal, and the sessions
coordinate with each other.

Why separate sessions and not one session with subagents **(decided, all four)**:

1. **Independent checking.** The session that writes code must not grade its own work.
2. **Watch and steer.** Each role is a normal terminal the user can read, interrupt and talk to.
3. **Clean planning context.** The principal session stays small and long-lived.
4. **Right model per role.** Fable for planning; other models for building and testing.

## Goals

- Typing a role command turns the active session into that role for the named task.
- The role lasts for the life of the session, including after compaction and resume.
- Sessions hand work to each other without the user routing it **(decided)**.
- Reviewers judge from the files and the diff, never from the author's summary.
- Works in any repo with no per-repo setup **(decided)**.

## Non-goals

- Starting the other sessions automatically. The user opens each terminal.
- Pinning the model from the command. Claude Code only lets a command set the model
  for its own turn; the session model is chosen at launch or with `/model`.
- Isolating engineer and QA in separate checkouts or worktrees.
- A per-repo configuration file.
- More than three roles, or links to Jira, Gerrit or CI.
- A command to leave a role. A new session has no role.

## Anti-goals (failures even if everything runs)

- A role doing another role's job: the engineer writing the tests that judge its own
  code, QA changing product code, the principal writing code.
- Code written before the implementation checklist is approved, or tests written
  before the test checklist is approved.
- A reviewer approving on the strength of a message instead of reading the file and diff.
- A role fading out of a long session without anyone noticing.
- A handoff sent to a session that is not open, with the sender carrying on alone.
- QA reporting "no regressions" when it could not find or run the repo's tests.

## The roles

**Principal engineer** (expected model: Fable **(decided)**)
- Brainstorms with the user to define the task and its scope.
- Writes the full implementation plan to `plan.md`.
- Reviews the engineer's implementation checklist and QA's test checklist against the plan.
- Reads the QA report and the diff at the end and reports to the user.
- Does not write product or test code.

**Engineer**
- Reads `plan.md` and writes `impl-checklist.md`.
- Waits for the principal's approval, then implements and ticks off the checklist.
- Works with QA on the test cases: says what changed and what is risky, and reads QA's
  test checklist for gaps.
- Owns product code. May write unit tests for its own code while implementing
  **(decided)**, so test-first still works. Does not write or edit the tests in QA's
  test checklist, and its own unit tests never count as QA's verdict.
- Expected model: Opus 5.5 **(decided)**.

**QA**
- Reads `plan.md` and the implementation checklist and writes `test-checklist.md`.
- Waits for the principal's approval, then adds the tests to the repo's existing test
  framework.
- Runs the new tests and the repo's existing suite to catch regressions, and writes
  `qa-report.md`.
- Learns how to run tests and where to add them from the repo's own docs (CLAUDE.md,
  README, CI config, existing tests) **(decided)**. If the repo documents no way to
  run tests, QA says so and asks the user.
- Owns the tests in the test checklist. Judges the work only by those and the
  regression run. Does not change product code; it asks the engineer.
- Expected model: Opus 5.5 **(decided)**.

## Shared task folder

One folder per task inside the repo the sessions are opened in **(my call)**. It sits
at the git top level, or the current folder when there is no git repo.

```
docs/workflow/<task>/
  sessions.md         role -> session name, written by each role when it joins
  plan.md             principal; records the base commit the task started from
  impl-checklist.md   engineer; principal's review verdict appended at the bottom
  test-checklist.md   QA;       principal's review verdict appended at the bottom
  qa-report.md        QA
```

Files hold the content. Messages are only notices that point at them.

## Flow

```
1. principal + user  ->  plan.md           -> notice to engineer and QA
2. engineer          ->  impl-checklist.md -> notice to principal and QA
   QA (drafts from plan.md, finishes once impl-checklist.md is approved)
                     ->  test-checklist.md -> notice to engineer (gaps?), then to principal
3. principal reviews each file: approve, or reject with reasons written into the file
4. engineer implements (after approval)    -> notice to QA and principal
   QA writes tests   (after approval)
5. QA runs new tests + existing suite      -> qa-report.md
      fail -> notice to engineer, back to 4
      pass -> notice to principal
6. principal reads qa-report.md and the diff against plan.md -> reports to the user
```

Rules **(my calls unless marked)**:

- **Notices** are sent session to session by name, using Claude Code's built-in
  cross-session messaging **(decided)**. A notice names the sender's role, the task,
  the absolute path of the file to read and what is being asked. It carries no
  judgement of the work.
- **Acting on a notice:** by default a session treats a message from another session
  as information, not as an instruction. So each role text, which the user loads with
  their own command, says up front: a notice from a session listed in this task's
  `sessions.md` starts this role's next step in the flow, and nothing beyond that
  step. A notice from any other sender, or one asking for anything outside the flow,
  is reported to the user and not acted on.
- **Finding each other:** on joining, a session looks up its own session name and
  short id and writes both to `sessions.md` (names are not unique, and a send to a
  shared name fails). Senders read the name from there. If a second session
  takes a role that is already taken, it replaces the entry and tells the user.
- **Missing session:** if the target role is not in `sessions.md` or is not
  reachable, the sender tells the user which terminal to open and stops there.
- **Round limits:** after two rejections of the same file, the principal brings the
  disagreement to the user. After two failed QA runs on the same task, QA does the same.
- **One checkout:** engineer and QA work in the same folder; ownership follows the
  roles above. QA may write its test files while the engineer is still implementing,
  but builds and runs nothing until the engineer's "done" notice, so neither session
  breaks the other's build mid-edit.
- **Same permission mode:** Claude Code holds a message for the user's approval when
  the receiving session runs in a different permission mode from the sender, and a
  held message can expire. All role sessions on a task therefore run in the same
  mode, and never in plan mode: in the 2026-12-01 probe nothing was held between
  auto, manual and accept-edits sessions, but a plan-mode session refused to act on a
  notice. A session waiting in an open dialog also leaves notices unread. A sender that gets no reply to a notice treats it like a missing session and
  tells the user.
- **Other installed skills:** the principal may use any brainstorming or planning
  skill as its method (superpowers is installed here), but the result always lands in
  `plan.md`, or `plan.md` links to it, and the principal never executes the plan
  itself. The role text overrides a skill's offer to execute.
- **No commits or pushes** by any role unless the user asks.
- **The diff** is everything changed since the base commit recorded in `plan.md`,
  including new untracked files and excluding the task folder, so it stays correct if
  the user commits mid-task. `plan.md` also notes any uncommitted changes already
  present at task start, so reviewers do not attribute them to the task. Without a
  git repo, reviewers read the files named in the checklists.
- **Permissions:** a message cannot approve anything. Each session asks the user for
  its own permissions as usual.

## Approaches considered

| | What it is | Trade-off |
|---|---|---|
| A | Local plugin with three role skills only | Smallest. After compaction Claude Code re-injects skills up to a total size limit and drops the oldest first, so a long session using other large skills can lose its role silently. |
| **B (decided)** | A, plus a start-up hook that puts the role back after compaction and resume | One short script to maintain. The role cannot fade silently. |
| C | Launch each terminal with `claude --agent <role>` | Pins role and model with no hook, but there is no slash command and an open session cannot take a role. |

B was picked because the principal session is long-lived and loads large planning
skills, and a role that forgets its review gates is the costliest failure.

## How it is built

- A local Claude Code plugin named `workflow` **(decided: the `/workflow:` form)**,
  holding three skills: `principal-engineer`, `engineer`, `qa`.
- One shared rules file inside the plugin (task folder, file names, notice format,
  gates, the rules above). Every role skill points at it, so the rules exist once.
- Each role skill takes the task name as its argument, creates the task folder if
  missing, records the session in `sessions.md`, and states the role's duties and limits.
- **Role memory:** when a role command runs, the session's role, task and repo path
  are saved in a per-session file under `~/.claude/` keyed by session id. A
  SessionStart hook (on `resume` and `compact`) reads that file and re-injects the
  role. This is the pattern the installed ponytail plugin uses. `/clear` is not
  covered: the probe on 2026-12-01 showed it starts a new session id, so the stored
  role cannot be matched (see Known limits).
- **Model check:** each role skill names its expected model (Fable for the
  principal, Opus 5.5 for engineer and QA) and warns the user when the session runs
  another model. It does not try to switch.
- **Source and install (my call):** the plugin source lives in
  `/Users/hien/Repositories/claude`, turned into a git repo, and is registered as a
  directory marketplace so it loads in every session, the way `mijo-tools` is
  installed on this machine.

## Left to the builder

- The wording of the three role texts and the shared rules file.
- How the per-session file gets written. A skill may be able to read its own session
  id; if not, a UserPromptSubmit hook that spots `/workflow:` prompts does it, as
  ponytail's mode tracker does. Check which works before choosing.
- State file format and the hook's language (node is already used by ponytail's hooks here).
- Exact notice wording, and the exact marketplace and plugin file layout.
- Checks: `claude plugin validate`, a small self-check for the hook script, and one
  manual walk-through with three sessions on a toy task.

## Prove first (the design rests on these and none is tested yet)

1. An idle role session acts on a notice from another session without the user
   prompting it. `crossSessionInbound` is not set in `~/.claude/settings.json`, so
   the default applies; confirm the default accepts messages.
   Also confirm what happens to a notice between sessions in different permission modes.
2. The session id the hook receives on resume and compact matches the one stored
   when the role command ran. Proven on 2026-12-01 (`docs/workflow-probe-results.md`);
   `/clear` changes the id and is a known limit. The walk-through runs `/compact` and
   a resume and confirms the role returns each time.

If either fails, stop and come back to the design before building the rest.

## Known limits

- Requires Claude Code 2.1.224 or later for cross-session messaging (2.1.333 is installed).
- A closed session cannot receive messages and nothing queues for it.
- The role is lost after `/clear`, which starts a new session id. Retype the role command.
- `/workflow` sits next to the built-in `/workflows` command in autocomplete.
- QA is only as good as what each repo documents about its tests.

## Open questions

None.

## As built (2026-12-01)

Where the finished plugin differs from the text above:

- **Restore:** the hook re-injects the role text and the full path of `RULES.md`, not
  the rules themselves. Injected hook text is capped at 10,000 characters.
- **Session ids:** `sessions.md` holds `name [short id]`. A resumed session gets a new
  short id, and the restore note tells it to rewrite its line.
- **Step 2 notice:** the engineer notifies only the principal. QA is told when the
  implementation checklist is approved, which is when it can finish its own.
- **Other installed skills:** the rule applies to all three roles, not only the principal.
- **Task name:** the role command takes exactly one word. Extra words are refused.
- **Gates live in files:** the engineer marks completion by appending
  `## Implementation done` to `impl-checklist.md`. QA's gate reads that line, not the
  notice, so a session that was closed when a notice was sent picks the task up from
  the files. A session joining a task already under way tells the other roles it joined.
- **No reply:** a sender cannot wait, so it checks for a stalled handoff the next time
  it becomes active.

Evidence for the probes and the three-session walk-through: `docs/workflow-probe-results.md`.

### Changed after the build, at the user's request (2026-12-01)

- **0.2.0:** `Verdict: blocked` when QA cannot run tests at all (QA asks the user only);
  after each notice the sender says what should appear next; a disputed QA test is
  decided by QA, with the principal breaking ties.
- **0.3.0:** the principal is the main session and is opened first. The engineer and
  QA send it a `joined` notice with their session name and short id. `plan.md` starts
  with `Start: not approved`, and no role does anything with the plan until the user
  approves the start in the principal's terminal. This replaces flow step 1 above.
- **0.4.0:** the task name is the key. The hook blocks a workflow notice that is not
  addressed to the session listed for the target role in the sender's own task, and
  refuses a second role or task in a session that already holds one. Receivers ignore
  notices for other tasks.
- **0.5.0:** the role command names the session `<task>-<role>` through the hook, so
  `claude --resume <task>-<role>` reopens it. It replaces a name the user set.
- **0.6.0:** task files moved out of the repo to `~/.workflow/<repo>/<task>/`. The hook
  works the folder out (one per repo, shared by its worktrees), creates it and gives
  the session the exact path. This replaces `docs/workflow/<task>/` everywhere above.
- **0.7.0:** `/workflow:cleanup <task>` deletes a task's folder under `~/.workflow/` and
  its role records, after showing them and asking the user once.

- **0.8.0 (2026-12-02): Claude's Session ID in `sessions.md`.** Each line is now
  `<role>: <session name> [<short id>] session <session id>`. The session id is Claude
  Code's own (the `Session ID` on the Status tab of `/usage`), handed to the session by
  the hook on a `Session id:` line. The name and short id stay the message address.
- **0.9.0 (2026-12-03): `/workflow:ping`.** Typed in a role's terminal, it sends each
  other joined role of that task a `ping` notice; each answers with one `status` notice
  saying what it is doing or waiting for. The pinger also reports roles that have not
  joined or whose terminal is closed. A status notice is never answered.
- **0.10.0 (2026-12-03): `/workflow:standup` replaces `/workflow:ping`.** Typed in the
  principal's terminal only. Every role writes `standup-<role>.md` (done, in progress,
  pending, waiting on); the principal checks the reports against the task files,
  writes `standup.md`, gives the user the report and sends the summary to the roles.
  A standup is read-only: it starts no step and approves nothing.
- **0.11.0 (2026-12-03): only the principal asks the user.** The hook blocks the
  question dialog in engineer and QA sessions. They decide from `plan.md` when it
  decides; otherwise they write the question in `questions-<role>.md` and notify the
  principal, who answers from the plan or asks the user in its own terminal. QA's
  `Verdict: blocked` and two failed runs also go to the principal.
- **0.12.0 (2026-12-03): team mode.** `/workflow <task>` makes one session the
  principal and the lead of an agent team; it spawns the engineer and QA as teammates
  once the user approved the start. Same files, flow and gates; addresses are team
  names instead of `sessions.md`. The three role commands are unchanged. Design:
  `2026-12-03-workflow-team-mode-design.md`.
- **0.13.0 (2026-12-03): `/workflow:doctor`.** Checks what team mode needs on the
  machine (the agent-teams switch, `teammateMode`, tmux or iTerm2, Claude Code's
  version, git) and, after the user confirms, adds the two settings to the user's
  settings file with `doctor.js --fix`. It installs nothing and overwrites no setting
  the user chose.
- **0.14.0 (2026-12-03): renamed `crew`.** The plugin, its commands (`/crew <task>`,
  `/crew:<command>`), agent types, notice tag (`[crew]`), data folders (`~/.crew`,
  `~/.claude/crew-roles`) and environment variables (`CREW_*`) carry the new name,
  because `/workflow` sat next to the built-in `/workflows`. Everything above this
  line uses the old names. No model is asked of the principal any more.
- **0.15.0 (2026-12-03): `/crew:resume [task]`.** Lists the repo's tasks QA has not
  passed and where each stands, makes the session the principal of one as a team
  lead, and spawns the roles that are not on the team. It works from the task files,
  creates no folder, and asks the user first when another session holds the task.
- **0.16.0 (2026-12-03): panes in cmux.** A team lead that is not inside tmux has its
  teammates in a hidden tmux server. After a spawn the plugin opens a cmux split
  attached to it (local tab or `cmux ssh` terminal), or hands the lead the attach
  command; the team note says beforehand what to expect.
- **0.17.0 (2026-12-03): the principal plans only.** It does none of the work, even on
  a direct request: the hook blocks its file edits outside the task folder and
  reminds it at every user message. A request after the start is a plan change
  (`## Change <n>` in `plan.md`) that the engineer does and QA tests.
- **0.18.0 (2026-12-03):** `/crew:resume` is renamed `/crew:continue`. Nothing else changes.
- **0.19.0 (2026-12-04):** a team can have up to 5 engineers and 2 QA. The principal sizes it while planning and writes it into `plan.md` as parts (`## Part <n>` with `Engineer:`, `QA:`, `Files:`); a plan change names its engineer, and the principal decides between waiting for a busy engineer and a new one. Each engineer has its own checklist; only `qa` runs and reports. Design: `2026-12-03-crew-parallel-team-design.md`.
- **0.20.0 (2026-12-04):** the role `principal-engineer` is named `lead` (command `/crew:lead`, session `<task>-lead`, header `to=lead`); the texts above keep the old word where they describe earlier versions. On a team every teammate has a fixed name: engineers `engineer-alex`, `engineer-ben`, `engineer-cara`, `engineer-dan`, `engineer-emma`, QA `qa-quinn`, `qa-tess`. The first of each keeps the plain files. Design: `2026-12-04-crew-names-and-lead-design.md`.
- **0.21.0 (2026-12-05):** the user can see the progress without asking anyone. `hooks/status.js` reads the task files, Claude Code's team file and the teammates' tmux panes, and shows them as a board (`--watch <task folder>`, opened by the plugin as one more pane after a spawn) and as one line for the lead's status bar (`--line`). A new hook event, `TeammateIdle`, writes down when a teammate stopped. In team mode the lead stops every engineer and QA (`TaskStop`) once the task has passed, before its closing report; `/crew:continue` on a passed task spawns nobody. Design: `2026-12-05-crew-progress-design.md`.
- **0.22.0 (2026-12-05):** a task's files live in the repo, `<repo root>/.crew/<task>/`, ignored through `.crew/.gitignore`. Tasks from before stay in `~/.crew`. Design: `2026-12-05-crew-in-repo-design.md`.
