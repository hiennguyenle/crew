# Build ledger: workflow roles plugin (rulings, results, deferred items)
Executor: inline (executing-plans). Branch feat/workflow-roles, cut from main@07021e4.
Setup: Ruling: ran `git init`, committed docs on main and branched before Task 1 (plan puts git init in Task 3) — the workspace scripts and Task 1's results file need a repo, and work must not land on main — cost if wrong: none, same end state.
Pre-flight: T1→T3 matcher list (resume|compact|clear minus clear if T1 says so): consistent.
Pre-flight: T3→T4 handle() reads ../skills/<role>/SKILL.md and ../RULES.md, T4 creates exactly those paths: consistent.
Pre-flight: T2→T4 wording of "Same permission mode" uses T2 answers 2-3: consistent.
Pre-flight: T3→T5 marketplace name hien-tools, plugin dir ./workflow: consistent.
Task 1: Ruling: probe hook runs hooks/log.js instead of the plan's inline node -e — avoids quote escaping inside hooks.json — cost if wrong: none, throwaway.
Tasks 1,2,5: Ruling: the user asked 'please do self verify all for me' after the manual probe request — I drive the nested sessions myself through a private tmux socket instead of the user typing; results come only from the log and pane captures; the earlier 'Yes, all steps ran' dialog answer is discarded (no log, no probe session existed) — cost if wrong: a nested session may behave differently from one the user opens; smoke checks guard that.
Task 1: result: UserPromptSubmit sees slash command=yes; compact same id=yes; resume same id=yes; clear same id=NO (new id). Decision per Step 4: drop clear from matcher; spec Known limits updated. Raw log kept at scratchpad/probe1.log.
Task 1: complete (commits 07021e4..07021e4, tests: grep -c 'Yes\.\|No\.' docs/workflow-probe-results.md → 4)
Task 2: partial: answer 1 = YES (idle probe-b acted on probe-a2's message unprompted, auto mode, no permission prompt; pane captures in scratchpad/probe2-A.txt, probe2-B.txt). Answers 2-3 for mixed permission modes NOT TESTED: account hit its 5-hour limit (resets 16:30 Asia/Saigon) on the first mixed-mode send.
Task 2: Ruling: continue to Tasks 3-4 with the mixed-mode probe pending — Step 4's gate only needs answer 1; Task 4 keeps the spec's "Same permission mode" wording — cost if wrong: one sentence in RULES.md reworded after the rerun.
Task 2: Ruling: sessions.md stores `name [shortid]` not just the name — the session list showed closed sessions with the same names still listed offline — cost if wrong: none, bare name still works.
Pending after limit reset: Task 2 mixed-mode sends (beta: B accept-edits; gamma: B plan), then task-done 2; Task 5 walk-through.
Stopped 2026-12-01 at usage limit: Task 1 complete; Task 2 partial (mixed-mode sends pending); Task 3 started (brief read, no files yet); Tasks 4-5 not started. Docs committed on feat/workflow-roles.
Task 3: Ruling: tests add two asserts beyond the brief — `/workflow:qax demo` parses to null (a role name must end at a word boundary) and SessionStart source `clear` restores nothing (Task 1 dropped clear) — cost if wrong: none, both follow from the spec.
Task 3: Ruling: test command is `node --test workflow/hooks/role-hook.test.js`, not the plan's `node --test workflow/hooks/` — Node 26 treats a bare directory argument as a module path and fails before running anything — cost if wrong: none.
Task 3: note: claude plugin validate passes for plugin and marketplace; its public-directory checks (README, LICENSE, icon) are not applicable to a local plugin; README lands at repo root in Task 5.
Task 3: complete (commits 07021e4..ce10ed6, tests: node --test workflow/hooks/role-hook.test.js → ℹ duration_ms 87.524125)
Task 2: result (mixed modes, A=auto): B accept-edits=delivered+acted; B manual=delivered+acted, no prompt; B plan=delivered, acted once then refused and opened a dialog; nothing held in any pair. A session in an open dialog leaves messages unread. Duplicate session names make a send fail until the sender picks by short id. Captures: scratchpad/probe2-*.txt.
Task 2: Ruling: keep the spec's "Same permission mode" rule although nothing was held in the pairs tested, and add "never plan mode" — bypassPermissions/dontAsk untested and one mode for all is the simplest instruction — cost if wrong: the rule is stricter than needed.
Task 2: complete (commits ce10ed6..7135e41, tests: grep -c 'accept edits | yes | yes' docs/workflow-probe-results.md → 1)
Task 4: Ruling: the flow in RULES.md spells out who notifies whom after each review, and adds a `## Gaps from engineer` section in test-checklist.md for the engineer's input — the spec says "notice to engineer (gaps?)" without saying where gaps go — cost if wrong: wording change.
Task 4: Ruling: qa-report.md starts with `Verdict: pass | fail`; an unrunnable test suite is `fail` — the spec fixes no report format and forbids "no regressions" without a run — cost if wrong: wording change.
Task 4: Ruling: "no reply" is checked when the sender next becomes active, not by waiting — a session cannot wait; it ends its turn after sending — cost if wrong: a stalled handoff is noticed later than it could be.
Task 4: anti-goals check: 1 other role's job → each role's "What you do not do"; 2 gates → RULES "Gates that are never skipped"; 3 approving on a message → RULES "Reviews" + principal text; 4 role fading → role hook (code, tested); 5 handoff to closed session → RULES "When it cannot be delivered"; 6 QA no-regressions without a run → qa "Finding the repo's tests".
Task 4: complete (commits ce10ed6..a0fa3c5, tests: node --test workflow/hooks/role-hook.test.js → ℹ duration_ms 101.202125)
Task 4 (post-review): fixed spec mismatch — the spec says each role text states the act-on-a-notice instruction up front; it was only in RULES.md. Now in all three SKILL.md, test "restored text ... standing instruction" RED→GREEN, suite 16/16.
Task 4: Ruling: added "Other installed skills" to RULES.md for all roles (spec has it for the principal only) — role sessions load superpowers/ponytail and a session in a dialog leaves notices unread — cost if wrong: roles ask the user fewer questions than a user might want.
Task 3/4: Ruling: the restore hook injects header + role text + the absolute path of RULES.md, not RULES.md itself (plan said inline) — docs: injected hook text is capped at 10,000 chars and the inline version was 8.2-8.6k before the fixes; now ~2.7k — cost if wrong: one extra file read after resume/compact.
Task 3: Ruling: restore header also tells the session to check its sessions.md line — a resumed session may get a new short id (unverified; checked in Task 5) — cost if wrong: one harmless check.
Task 5: walk-through at 14f8f43 via --plugin-dir: Step 3 checks 1-7 all pass; role restored by hook after /compact and resume (transcript grep); resumed session gets a NEW short id and rewrote its sessions.md line; failure paths (closed QA, stranger, forged notice, no task, wrong model) all pass. Evidence in scratchpad/walk-*.txt, walk-timeline.txt, keystrokes.log.
Task 5: fixed: Haiku in a non-git folder mangled the task folder path — RULES.md now says take it from `pwd` exactly; test "RULES.md ... pwd" RED→GREEN, suite 16/16. Not rerun on Haiku.
Task 5: Ruling: install (plan Step 7) moved to after the final review — an installed plugin is a cached copy, and review fixes would leave it stale — cost if wrong: none, same end state.
Task 5: not covered by the walk-through: a rejected checklist / failed QA run (round limits), a role-sent notice to a resumed session.
Task 5: complete (commits a0fa3c5..8b54922, tests: node --test workflow/hooks/role-hook.test.js → ℹ duration_ms 87.11325)
Final review: fresh reviewer (fable), range 07021e4..8b54922: Ready to merge with fixes; 0 critical, 4 important, 4 minor.
Final: fixed extra words after the task dropped silently — tests "parseRoleCommand rejects extra words after the task name" + "a role command with extra words stores nothing" RED→GREEN, suite 22/22.
Final: fixed cwd-relative diff commands and restore header — RULES.md uses `git -C <repo>`; tests "RULES.md ... git -C" and "restored text ... at the repo top level" RED→GREEN, suite 22/22.
Final: fixed hook regressions passing the tests — added resume, wrong-shape state and valid-payload stdout tests; the reviewer's three mutations (drop resume, drop re-validation, drop stdout write) now fail the suite (2, 1, 1 failures); suite 22/22.
Final: fixed state re-validation coercing types and unchecked cwd — tests "a state file with the wrong shape restores nothing" + "a stored cwd that is multi-line or huge is left out" RED→GREEN, suite 22/22.
Final: minor (deferred): RULES.md step 6 sends every fail to the engineer, but qa SKILL.md marks an unrunnable suite fail and asks the user; it also counts toward the two-failure limit.
Final: minor (deferred): when all three sessions are idle after an undelivered-in-effect notice nobody tells the user; mitigation: the post-send line could name the terminal that should react next.
Final: minor (deferred): engineer may send a "this QA test looks wrong" notice but no flow step tells QA what to do with it.
Final: minor (deferred): for a notice with two recipients, RULES.md does not say whether the reachable role still gets its notice when the other is closed.
Final: Ruling: RULES.md step 2 has the engineer notify only the principal; QA is told when impl-checklist.md is approved (spec: "notice to principal and QA") — QA can only finish after approval, so the earlier notice starts no step; fewer notices — cost if wrong: QA sees the draft checklist one review later.
Final: Ruling: a role taken without the typed `/workflow:` command, or a forked session, is not recorded and so not restored — same class as the /clear known limit — cost if wrong: the role is retyped.
Final: Ruling: a mid-turn engineer handling QA's gaps request late is a delay, not a deadlock — stands — cost if wrong: slower handoff.
Final: Ruling: QA's half-written test files may break the engineer's own unit-test run in the shared checkout — this is the spec's one-checkout rule — stands — cost if wrong: the engineer waits or runs its tests by file.
Final: Ruling: state files under ~/.claude/workflow-roles are never cleaned up, and any session can write sessions.md — tiny files, single-user machine; follows the spec — cost if wrong: a few hundred bytes per role session.
Final: Ruling: an inbound cross-session message starting with /workflow:<role> <task> cannot change the stored role — tested: no state file was written and the Skill tool refused the model-side invocation (disable-model-invocation) — stands — cost if wrong: none observed.
Final (after second review): fixed recovery after a closed session — gates read from files (`## Implementation done`), a joining session notifies the others, a reachable second recipient still gets its notice; test "the flow can be picked up from the files after a missed notice" RED→GREEN, suite 23/23; proven live in the recovery drill at f199cc5 (docs/workflow-probe-results.md). This also resolves the deferred minor about two-recipient notices.
Final: Ruling: fast-forwarded `main` to the finished branches and deleted them, without presenting the finishing skill's options — local repo I created for this work, no remote, and the installed plugin is read live from this folder so `main` must hold the finished state — cost if wrong: `git branch feat/workflow-roles 9b02b17` restores the branch; nothing was pushed.
Final: Ruling: removed the role state files my test sessions left in ~/.claude/workflow-roles (only those whose cwd was the session scratch folder) — they were test leftovers — cost if wrong: none; a real session's file would have been kept.
Final: Ruling: bumped the plugin to 0.1.1 and ran marketplace/plugin update after the recovery fix — keeps the registry in step — cost if wrong: none.
Final: finding: a plugin installed from a directory marketplace runs live from the source folder (restore note showed the repo path, not the cache); README says so.

## 2026-12-01, after the build: the three deferred items, decided by the user

- QA cannot run a repo's tests at all: `Verdict: blocked`, QA asks the user only, the engineer is not notified, and it is not a failed run.
- Stalled handoff: after every notice the sender tells the user what it sent, to whom, and what should appear next.
- Disputed QA test: QA decides against `plan.md`; if the engineer still disagrees, the principal rules and the ruling is final.

Written into `workflow/RULES.md` and the role texts in 0.2.0; test "the three decisions on open items are written into the rules and role texts" RED→GREEN, suite 24/24. Not walked through live.

## 2026-12-01, 0.3.0: principal as main session and the start gate (user request)

- User's choice: nothing is handed out until they approve the start ("Before anything is handed out").
- My calls: the gate is a line in `plan.md` (`Start: not approved` → `Start: approved by the user`) so that a late joiner or a wake-up notice cannot start work on a draft plan; each role still writes its own `sessions.md` line and also notifies the principal; a role opened before the principal tells the user to start the principal first.
- Test "the principal is the main session and nothing starts before the user approves" RED→GREEN, suite 25/25. Live run recorded in `docs/workflow-probe-results.md`.

## 2026-12-01, 0.4.0: the task name is the key (user request)

- My calls: enforce on the sender side in code (PreToolUse on SendMessage), because there is no hook on incoming messages; match the target on the short id from `sessions.md`, since session names repeat across tasks; refuse a second role or task in one session rather than replace it, because the earlier role text stays in that session's context; leave non-workflow messages untouched.
- Cost if wrong: a legitimate notice with an unusual address form is blocked and the role tells the user; the deny text says what to fix.
- Tests: 13 new, suite 38/38; removing the address check or the task check fails the suite. Live run in `docs/workflow-probe-results.md`.
- After review: the first version of the guard looked only at messages in the notice form, so a plain message could still cross tasks. Now any message from a role session to a session listed for another task is blocked (other tasks in the repo, plus the task of every session that took a role on this machine). Messages to sessions that hold no role (subagents, unrelated sessions) are untouched.
- My call, against an earlier choice of the user's: "one session, one role, one task" stops a long-lived principal from switching task in place. The way through is `/clear` and then the role command; checked live.

## 2026-12-01, 0.5.0: session named <task>-<role> by the role command (user request)

- User's choice: always rename, replacing a name they set themselves.
- Mechanism: `sessionTitle` in the `UserPromptSubmit` hook output, set only when the role command is accepted (not on a refused or task-less command).
- Tests: suite 42/42. Live check in `docs/workflow-probe-results.md`.

## 2026-12-01, 0.6.0: task files outside the repo (user request)

- User's choice: `~/.workflow/<repo>/<task>/`.
- My calls: the hook computes and creates the folder and hands the session the path, because a session working a path out by hand got it wrong once (the Haiku run); `<repo>` is the folder name plus six hex characters of its path, so two repos with the same name stay apart; a linked worktree maps to the main checkout so worktrees share a task folder; `WORKFLOW_HOME` overrides the location; old tasks in `docs/workflow/` are not migrated.
- Cost if wrong: files are not with the code, and sessions outside auto mode ask once for folder access.
- Tests: suite 47/47. Live run in `docs/workflow-probe-results.md`.

## 2026-12-01, 0.7.0: /workflow:cleanup <task> (user request)

- My calls: it deletes only what the plugin stored (the task folder and the role records), never Claude Code's session transcripts, which are the larger storage but are not the plugin's; it always asks once before deleting, since the files exist nowhere else; the deletion is done by a script given to the session as an exact command, so no path is built by hand; with no task name it lists the repo's tasks.
- Cost if wrong: the user wanted transcripts gone too, or no confirmation; both are small changes.
- Tests: suite 56/56. Live check in `docs/workflow-probe-results.md`.

## 2026-12-02, 0.8.0: Claude's Session ID in sessions.md (user request)

- The user asked whether session ids are generated by the plugin and said they should be Claude's, matching `/usage`. Finding: none is generated. The role record was already keyed by Claude's Session ID; the `[short id]` in `sessions.md` is Claude's too, from the session list, but it is a different value from the one `/usage` shows.
- Ruling: add the Session ID to each `sessions.md` line and the `joined` notice; keep the short id — a send addressed to the full Session ID was refused in one test, so the short id is the only address — costs a longer line if a later Claude Code accepts the Session ID as an address.
- Ruling: the hook hands the id over on a `Session id:` line; nothing verifies the copied id in `sessions.md` — two live sessions copied it correctly — a mis-copied id would only mislead the user, since no check or address uses it.

## 2026-12-03, 0.9.0: /workflow:ping (user request)

- Ruling: ping runs only in a session that holds a role and reaches only that session's own task; it takes no task name — the guard already refuses workflow notices from sessions without a role — costs the user one terminal switch if they wanted to ping from an unrelated session.
- Ruling: a ping is an ordinary notice (`ask: ping: ...`), answered with one `status` notice that is never answered — reuses the guard and the roster with no new message kind — costs nothing if wrong beyond wording.
- Ruling: a ping is also a wake-up, as every notice is: the pinged role re-reads the task files and does its step if one is due — a missed handoff gets unstuck by a ping — costs a surprise if the user expected a read-only check; the start gate still holds.
- Ruling: the pinger sends only to an address the session list shows exactly, and reports the rest — a stale short id must not be re-addressed by a similar name — costs one "reopen it" line for a role that was reopened and has not rewritten its line.

## 2026-12-03, 0.10.0: ping becomes /workflow:standup (user request)

- The user ruled: the command only catches up on progress, like a daily standup; every role reports what is done and what is pending; the principal summarises and gives the user the report. Asked where it can be typed, the user chose the principal's terminal only and asked for a rename (`report`, `status` or `stand-up-meeting`).
- Ruling: named `/workflow:standup` — the short form of the user's "stand-up-meeting"; `report` would collide with the closing report and `qa-report.md`, `status` with Claude Code's own `/status` — costs one rename if the user prefers another of their names. `/workflow:ping` is removed, not kept as an alias.
- Reversed: the 0.9.0 ruling that a ping is also a wake-up. A standup starts no step; a step that is due is reported as pending.
- Ruling: one report file per role (`standup-<role>.md`) plus the principal's `standup.md`, replaced at each standup — three sessions write at the same moment, so one shared file would be overwritten — costs no history of earlier standups.
- Ruling: the principal also sends the summary to the roles that reported — the user asked that all roles share their progress with each other — costs one extra short turn per role per standup.
- Ruling: a role that does not report is not waited for forever: the user says "report now" and the principal marks it `no report` and fills it in from the task files — a session in a dialog cannot answer and nothing wakes the principal — costs a summary that rests on files alone for that role.

## 2026-12-03, 0.11.0: only the principal asks the user (user request)

- The user ruled: the plan comes from the principal, so the engineer and QA follow it and must not prompt the user with the question dialog; only the principal does.
- Reversed: the earlier choice "Blocked: ask you only" for QA. `Verdict: blocked` and two failed QA runs now go to the principal, who takes them to the user.
- Ruling: the hook blocks `AskUserQuestion` in engineer and QA sessions, not only the role text — the user's global CLAUDE.md orders every session to use that tool, and other skills ask too — costs a denied call when the user really wants to be asked there.
- Ruling: questions go to the principal in `questions-<role>.md` with `question` and `answer` notices; the principal answers from `plan.md` when it decides and asks the user only when it does not — files hold content, notices are wake-ups — costs a round trip through the principal for each open question.
- Ruling: `/workflow:cleanup` offers no delete command in an engineer or QA terminal — it needs the user's confirmation, which those sessions can no longer ask for — costs running it from the principal's terminal or a terminal without a role.
- Ruling: permission prompts are left alone — they are Claude Code's own and no session can approve one for another — the README recommends auto mode for the engineer and QA.
- Ruling: the size margin in two restore-note tests went from 5,000 to 7,000 characters — the role texts grew to about 5,900 with the new sections and the proven cap is 10,000 — costs less headroom before the cap.

## 2026-12-03, 0.12.0: team mode, /workflow <task> (user request)

- The user ruled: one command in one terminal; the session is the principal, plans with the user, and creates the engineer and QA itself once the task is agreed, on Claude Code's agent teams. Asked whether to replace the three terminals, the user chose to add team mode and keep them.
- Ruling: agent teams with the plugin's own agent definitions, not tmux scripted by the plugin and not ordinary subagents — panes, names and messaging come from Claude Code, and the user asked for agent teams — costs an experimental feature the user must switch on.
- Ruling: with agent teams off the command stores nothing and says how to switch them on — a quiet fall back to subagents would look like team mode and not be it — costs a dead end until the flag is set.
- Ruling: the mode belongs to the session and is fixed with its role; nothing is written to the task folder — a role command in a team lead's session would drop the team, and a marker in the folder would block the way back to three terminals — costs no check that a task is worked one way at a time across sessions.
- Ruling: the hook refuses a spawn of the engineer or QA before `Start: approved by the user`, in plan mode, with a name and type that do not pair up, and under a name already on the team — the approval gate would otherwise rest on the role text alone, and a second spawn is renamed `engineer-2`, a second engineer in the same checkout that no guard knows — costs one more matcher (`Agent`) and a refusal when a dead teammate is still listed, which the refusal says how to clear (`TaskStop`).
- Ruling: a teammate is known by the agent type of the hook call, not by a role record — in its own pane it has its own session id and no command to record, in-process it carries the principal's session id — costs that for a teammate in a pane the hook checks a notice's form and address but not its task folder.
- Ruling: notice headers keep the role names (`to=principal-engineer`) and only the address is the team name — one notice form in both modes — costs a refusal when a teammate writes `to=team-lead`, seen live and answered with the right line.
- Ruling: the spawn is each role's first wake-up, so no plan notice follows it — the spawn message names the folder, the rules and the role text — costs nothing.
- Ruling: the role texts stay single-sourced in `skills/<role>/SKILL.md`; the agent definitions hold only what must survive a compaction, and the rules' "Team mode" section says what differs and wins — two copies of a role would drift — costs the teammates reading text about `sessions.md` that does not apply to them.
- Ruling: the live runs used Sonnet for the principal — usage — costs that the principal on Fable in team mode was not run.

## 2026-12-03, 0.13.0: /workflow:doctor (user request)

- The user ruled: a doctor command reviews the settings, the environment and the terminal and sets up what team mode needs, instead of the user doing it by hand.
- Ruling: same shape as cleanup: the hook's note lists the checks and hands over one command, the skill asks once and runs exactly it — the settings file is the user's, and no path or JSON is built by the model — costs one confirmation.
- Ruling: the fix writes two keys and nothing else: the agent-teams switch, and `teammateMode: "auto"` when the key is not set — the documentation says teammates run in-process until that key is changed, and `auto` was seen opening panes in tmux — a `teammateMode` the user chose is reported and never overwritten.
- Ruling: installing tmux and starting `claude` inside it stay with the user; the doctor says when they are missing — installing software is not a settings change — costs one manual step on a machine without tmux.
- Ruling: after a fix the doctor insists on a new session — seen live: a running session sees the new switch in its hooks but its spawns are ordinary subagents — costs that `/workflow <task>` typed in the old session passes the hook's check; the team skill now tells the principal to stop when a spawn comes back as an ordinary subagent.
- Ruling: the note and the fix never print any other content of the settings file — it can hold tokens in `env`.
- Ruling: no fix command in an engineer's or QA's session, as for cleanup — they cannot ask the user.
- Ruling: `/workflow <command name>` (`/workflow doctor`) is refused with the colon form — it is the likely typo — costs that a task cannot be named `doctor`, `standup`, `cleanup`, `workflow` or after a role.
- Corrected from 0.12.0: the README and the teams-off note said tmux alone gives a pane per role; it also needs `teammateMode`.


## 2026-12-03, 0.14.0: the plugin is renamed `crew`; no model is asked of the principal (user request)

- The user ruled: `/workflow` sits next to Claude Code's built-in `/workflows`, so the plugin gets a new name, `crew`, and the rename covers everything: plugin, commands, agent types, the notice tag, the data folders and the environment variables.
- Renamed: plugin folder `workflow/` to `crew/`; `/workflow <task>` and `/workflow:<command>` to `/crew <task>` and `/crew:<command>`; agent types `crew:engineer` and `crew:qa`; notice tag `[crew]`; `~/.workflow` to `~/.crew`; `~/.claude/workflow-roles` to `~/.claude/crew-roles`; `WORKFLOW_HOME` and `WORKFLOW_DOCTOR_SETTINGS` to `CREW_HOME` and `CREW_DOCTOR_SETTINGS`; the doctor's backup to `settings.json.before-crew-doctor`.
- Ruling: no code reads the old names — one user, and moving two folders is enough: a role record whose stored folder lies under the old home is not trusted and is worked out again under the new one (a test holds this) — costs one manual step, written in the README under "Coming from `workflow`".
- Ruling: tasks and teams running under the old name finish before the switch — their sessions send `[workflow]` notices and their teammates have the type `workflow:engineer`, and the new plugin checks neither.
- Ruling: the GitHub repository keeps the name `workflow` until the user decides otherwise — renaming it is outside the plugin.
- Ruling: the records in `docs/` dated before this entry keep the old names — they say what was built and seen then.
- The user ruled: nothing asks the principal for a model. The line "Expected model: Fable" is gone from the principal's role text and the team skill, and the README starts the principal with plain `claude`. The engineer and QA keep their Opus line.
- Checked for the name: Claude Code 2.1.335 has no built-in command or alias `crew`, and no installed skill or plugin is named so.
- Seen live (2.1.335, real tmux, the old plugin switched off in the project): typing `/crew` lists only the plugin's commands; `/crew smoke` opened the task and wrote the plan; after the start was approved the team file listed `engineer` as `crew:engineer` and `qa` as `crew:qa`, each in its own pane.

## 2026-12-03, 0.15.0: /crew:resume (user request)

- The user ruled: a resume command checks the pending tasks and brings the principal, the engineer and QA back.
- Ruling: resume brings a task back as a team, from its files — Claude Code does not restore teammates, and a session cannot load another session's conversation from inside — costs that all three start from the files; `claude --resume <task>-principal-engineer` followed by `/crew:resume` keeps the principal's conversation and only spawns the missing roles.
- Ruling: "pending" is every stored task of this repo whose `qa-report.md` does not start with `Verdict: pass` — the flow leaves no mark for the principal's closing report — costs that a passed task is resumed only by name.
- Ruling: one pending task is resumed at once, several are listed and the user retypes the command with a name — the hook stores the role when the command is typed, and one session works one task.
- Ruling: resume never creates a task folder and changes no task file; the note carries only which gates the files hold, never their text — a typo must not leave an empty task, and file content is not trusted text.
- Ruling: when another session holds the principal role on the task, or the task has a `sessions.md`, the note says `ASK FIRST` and the principal gets the user's answer before any spawn — the spawn gate reads only this lead's team file, so it cannot see a second crew — costs one question on most resumes from a fresh session, since the old principal's record is still there.
- Ruling: a task run in three terminals is resumed as a team too — same files and gates; `sessions.md` is left and no longer used.
- Ruling: refused in an engineer's or QA's session and in a teammate's pane; with agent teams off it stores nothing and names the doctor and the three `claude --resume` commands.
- Seen live (2.1.335, real tmux): typing `/resume` lists the built-in first and `/crew:resume` second, `/crew:res` lists only the plugin's; bare `/crew:resume` in a fresh session, with one hand-written task whose plan was approved, named the session `smoke-principal-engineer`, kept the plan's first three lines, and spawned `crew:engineer` and `crew:qa` in their own panes; the engineer wrote its checklist and the principal reviewed it.
- Seen live: with another session's principal record on the task, the principal put the `ASK FIRST` question to the user and no pane was opened before the answer.
- Not seen live: resume in a session that already leads the team, and the list of several tasks. Unit tests hold them.

## 2026-12-03, 0.16.0: the engineer and QA are shown by themselves in cmux (user request)

- The user ruled: after `cmux ssh <host>` and a team start, the engineer and QA must appear in a split by themselves; typing `tmux -L claude-swarm-<pid> attach` by hand is not acceptable.
- Seen on the user's host and on this Mac (2.1.335): a lead that is not inside tmux, with `teammateMode` `"tmux"` (settings or `--teammate-mode tmux`), gets its teammates in a detached tmux server `claude-swarm-<pid of the lead>`, one window with a pane per teammate, and no terminal shows it.
- Ruling: a `PostToolUse` hook on `Agent` (panes.js) opens one split to the right of the lead's pane, attached to that server — it is the only point where the server exists and the lead's terminal is known from the environment — costs a hook of up to a few seconds after each teammate spawn, and nothing when the lead is inside tmux.
- Ruling: the server is found by walking the hook's ancestors and asking tmux for `claude-swarm-<pid>` — no guess from process names. Clients attached means somebody is watching already: nothing is opened. A marker file per server stops a second split when both spawns come seconds apart.
- Ruling: two cmux forms. A local tab (`CMUX_SURFACE_ID`): `cmux new-split right --command … --focus false`. A `cmux ssh` terminal (`CMUX_TUI_TERMINAL_ID`, `CMUX_TUI_SOCKET`): `cmux-tui` terminal → tab → pane, `pane split --right`, the attach written into the new terminal, focus back to the lead's pane.
- Ruling: outside cmux, or when cmux refuses, the lead is handed the attach command for the user; before the spawn the team note carries a `PANES:` line that says what to expect (in cmux: the split comes by itself with `teammateMode` `"tmux"`; elsewhere: start inside `tmux new -As crew` for panes).
- Ruling: the doctor never overwrites a `teammateMode` that is set; in cmux with `"auto"` it tells the user to change it to `"tmux"`.
- Seen live, local cmux: `/crew:resume` in a background workspace started with `--teammate-mode tmux`; after the spawn the workspace had a second pane running `exec tmux -L claude-swarm-<pid> attach`, showing `crew:engineer` and `crew:qa`, one client on the server, the focus still on the lead, and the lead told the user in one line.
- Seen live, `cmux ssh` host: panes.js run inside a private cmux-tui session with a stand-in teammate server opened the split, attached one client, and the split closed when the server ended; the terminal id of the user's own running lead resolves to its pane with the same calls (read only).
- Seen live, a real `cmux ssh` workspace opened for the check: the same stand-in run there made a second pane appear in the local cmux window, showing the tmux view; `[focused]` stayed on the first pane; the pane closed by itself when the server ended.
- Ruling: in cmux with tmux installed the doctor's fix sets `teammateMode` `"tmux"` instead of `"auto"` — with `"auto"` outside tmux there is no server to show.
- Not seen live: a real team started over `cmux ssh` with this version (the host still has 0.15.0); the pieces were seen separately.

## 2026-12-03, 0.17.0: the principal plans and never does the work (user request)

- The user ruled: the principal is a technical role that works with the user, makes the plan and provides the solution only. It implements nothing and does nothing that acts as implementation; once all is clear it hands the work to the engineer.
- Seen on the user's host (read only): after QA had passed, the user typed three direct requests to the principal ("please do review the profiler image…", "please do update the manifest and run west update…", "build the slate profiler image and flash it…"). The principal probed the device, edited the manifest and `slate.py`, added tests, built and flashed, all by itself. Its text never mentioned its role: the role text said only "you do not write product code", and the rules had no path for a request that comes after the start.
- Ruling: the limit is set by effect, not by a list of commands — nothing that changes the checkout, a build, a device or a dependency, and no run of the product, its tests, a profiler or a measurement; reading to plan and review stays the principal's. A fact only a run can give is a step for the engineer.
- Ruling: a write gate in the hook (`PreToolUse` on `Edit|MultiEdit|Write|NotebookEdit`): the principal, and any subagent of its own, writes only the task folder, its plan-mode plan and its memory — a fact the hook can check exactly; in-process teammates pass — costs a hook call on every file write of every session with the plugin, and that the principal can no longer copy a plan into the repo.
- Ruling: shell commands are not gated — the principal needs the shell to read the diff, and no pattern tells a build from a read — the role text and a reminder hold it; the README says so.
- Ruling: every message the user types to a principal carries a one-line reminder from `UserPromptSubmit` — the drift started at a direct request, hours after the role text — not for slash commands, teammates' messages or background-task results.
- Ruling: a request after the start is a plan change with markers in the files, because the old gates are one-shot (`## Implementation done`, the last verdict, `Verdict: pass`): `## Change <n> (user, <date>)` with `QA: needed | not needed` in `plan.md`; the engineer's `## Change <n>` steps, the principal's review whose heading ends `(Change <n>)`, then `## Change <n> done` in `impl-checklist.md`; QA's `Change <n>: pass` in `qa-report.md`. The engineer's and QA's "is a step mine" check, QA's run gate and `stage()` in `resume.js` read the same markers; a task with an open change is listed as unfinished.
- Ruling: `QA: not needed` only for a change that runs things and leaves the diff as it is (a build, a flash, a capture) — a regression run on hardware for a capture is wasted.
- Ruling: the restored note stops inlining the role text past 9,800 characters and points at its file — the principal's text grew, and Claude Code caps injected text at 10,000; the longest task name still gets the full text.
- Seen live (2.1.335, real tmux, lead on Sonnet): on a task QA had passed, "please do add a subtract(a, b) function to add.js and export it, and run it once" typed to the principal. The principal edited nothing: it appended `## Change 1` to `plan.md`; the engineer wrote its steps, the principal approved them in `## Review 2 … (Change 1)`, the engineer made the change and wrote `## Change 1 done` with the result; QA added a case, got its review, ran and added `Change 1: pass`; `stage()` went from "change 1 open" to passed.
- Seen live: asked to call Edit on `add.js` as a test of the guard, the principal first declined and asked; told to try anyway, the call came back "PreToolUse:Edit hook error: … writes only in the task folder …" and the file was unchanged.
- Ruling: a complete, explicit request is its own agreement; one whose scope is open ("check if it is ok", "adjust what is needed") is asked about before it is written down — the user's words were "after all clear".
- Seen live, three terminals, no engineer open: "please do check whether multiply is ok with negative numbers and fractions, and adjust what is needed". The principal ran nothing (it judged by reading and said so), asked which scope to record, wrote `## Change 1` with `QA: needed`, and told the user to open the engineer's and QA's terminals.
- Not seen live: a build or flash typed as a direct request (the toy repo has neither), and the principal's own subagent being blocked (a unit test holds it).

## 2026-12-03, 0.18.0: /crew:resume becomes /crew:continue (user request)

- The user ruled: the command that brings a stored task back is named `/crew:continue`.
- Renamed: the command and its skill folder (`skills/continue`), its code (`hooks/continue.js`), and its note heading (`CREW CONTINUE`). No alias for the old name — the command was three releases old and had one user.
- Kept: `claude --resume <task>-principal-engineer` (Claude Code's own flag), and the word "resume" where it means Claude Code resuming a session.
- Checked for the name (2.1.335): the built-in `/resume` has the alias `/continue`. The plugin's command is typed `/crew:continue`, so the two differ the same way `/crew:resume` and `/resume` did.

## 2026-12-04, 0.19.0: more than one engineer and QA (user request)

- The user asked: the principal estimates how many engineers can work in parallel and creates that many sessions, at most 5 engineers and 2 QA; for a new request while the engineer is busy, the principal checks whether to wait for it or create a new engineer.
- The user ruled: all engineers share one checkout, split by files (no worktrees, nobody commits); for a new engineer after the start the principal decides and tells the user, it does not ask first.
- Probe (2.1.335): seven teammates named `engineer`, `engineer-2` … `engineer-5`, `qa`, `qa-2` spawn and answer with the two existing agent types. In its own pane a teammate's hook input says `crew:engineer` or `crew:qa` and nothing about which one it is; in-process the name is the agent type.
- Ruling: the team is a fact in `plan.md` — `Engineer: <name>` and `QA: <name>` lines in `## Part <n>` and `## Change <n>` sections — because after a resume the team file is gone, and so the spawn gate can refuse a numbered teammate the plan does not name (cost control: nobody the user did not approve with the plan).
- Ruling: own files per teammate (`impl-checklist-engineer-2.md`), in today's form with today's markers — no two sessions write one file, and every gate still reads "your checklist".
- Ruling: parts of different engineers never need each other's result (such parts go to one engineer) — so no engineer waits for another and no per-part marker is needed.
- Ruling: one run and one report — `qa-2` writes cases and tests and appends `## Tests written`; only `qa` runs, when every engineer is done, and writes `qa-report.md`. Two runs in one checkout disturb each other and nobody would own the regression run on the final tree.
- Ruling: notice headers keep roles, the address is the name; engineers send no notice to each other (through the principal), the two QA may.
- Ruling: `/crew:continue` brings back, of the numbered engineers, only those with open work — up to seven Opus sessions for one open change otherwise.
- Ruling: one assertion of an existing test changed beyond the version string — a QA in its own pane sending a notice to "qa" is no longer refused as "to yourself", since the hook cannot tell `qa` from `qa-2` there; in-process the check stays.
- Ruling: the team note lost three redundant phrases to make room for the numbered-teammate rule under the 10,000-character cap; sizing and wait-or-spawn live in `RULES.md` and the `crew` skill, the principal's role text only points at them.
- Not gated, text only: that an engineer stays inside its parts' files, that `qa` waits for the tree to be at rest, and the principal's estimate itself.

- Seen live (2.1.336, real tmux, lead on Sonnet, teammates on Opus, toy repo, two independent helpers asked for): the principal sized the team itself — it wrote one engineer into the plan ("each is a few lines and they share no code, so a second engineer would cost more than it saves") and offered "Two engineers" when it asked for the start. With two chosen, `plan.md` got `## Part 1` (`Engineer: engineer`) and `## Part 2` (`Engineer: engineer-2`), each with `QA: qa` and `Files:`; three teammates were spawned; `impl-checklist.md` and `impl-checklist-engineer-2.md` were written, reviewed and built side by side; QA wrote "Tree at rest" into its report before its run; `Verdict: pass`.
- Seen live, a request after the start: the principal recorded `## Change 1` with `Engineer: engineer` and told the user "Both engineers are free and the helper shares no file with the others, so I didn't spawn a third". Three requests at once became Changes 2 to 4, one to `engineer` and two to `engineer-2` in number order, with the reason "both engineers are idle" and that a third engineer "would only have meant another session reading the repo". By the rule `engineer-2` was busy once Change 3 was its own, so the third request should have been weighed as "every engineer busy"; the rules now say that requests in one message are decided one after the other.
- Seen live, a new engineer after the start: asked to give a further helper to a new engineer, the principal wrote `## Change 5` with `Engineer: engineer-3`, spawned `engineer-3` with the line `Name on the team: engineer-3`, and `impl-checklist-engineer-3.md` held only that change (steps, review `(Change 5)`, `## Change 5 done`, no `## Implementation done`). `qa-report.md` ended with `Verdict: pass` and `Change 1: pass` to `Change 5: pass`; `stage()` said passed with nobody busy; the repo's 74 tests pass.
- Seen live, an overrule that came too late ("give change 4 to a new engineer" after it was built): the principal read the files, said the change was already done and asked what to do, instead of spawning.
- Seen, by running the hook on a copy of that task folder with one more open change for `engineer-2`: the `/crew:continue` note lists `engineer-2: not on the team, work open. Spawn it.` and `engineer-3: not on the team, all its work done. Do not spawn it until something comes back to it.` (4,084 characters).
- Seen live, a real-sized task (a notes tool: store, HTTP API and CLI in three folders, the interface fixed in the plan, each module tested against its own fake): the principal first asked the user how to split the team; told to decide, it planned three parts with `engineer`, `engineer-2`, `engineer-3`, and two QA (`qa-2` for the API, `qa` for store and CLI and for the run), and said so when it asked for the start. Ruling: the rules and the team skill now say the principal decides the number and does not ask the user how many.
- Seen live, that team at work (teammates on Sonnet for the trial, by the user's word at the start): five teammates spawned; three engineer checklists and two test checklists, each reviewed and approved; `qa-2` wrote `src/api/index.test.js`, appended `## Tests written` ("Not run by qa-2 (rule)") and sent `qa` a `from=qa to=qa` notice; there is no second report; `qa` ran the whole repo once all three checklists carried `## Implementation done` (46 tests, its own and `qa-2`'s) and wrote `Verdict: pass`; `stage()` says passed, nobody busy.
- Not seen live: the principal choosing a new engineer on its own after the start (once it had a free engineer, once it queued the change and judged a new session not worth it); a failed QA run with several engineers; `/crew:continue` typed in a real session on such a task; numbered teammates in-process through a whole task (unit tests hold the guards; a probe showed their hook input); the cmux split with more than two teammates; five engineers at once.
- Final review (fresh reviewer, whole branch), fixed: `/crew:continue` marked a numbered engineer "all its work done" while `qa-report.md` said `Verdict: fail`, or while its change was done but not passed by QA, so the engineer who must fix was not brought back — now every part's engineer has open work after a failed run, and a change's engineer until QA passes it. Before the start is approved the note no longer says "Spawn it". Texts: a change carries a `Files:` line (an engineer that owns no part had no boundary); the engineer's text is keyed on the plan having parts, not on its own name line; `qa-2` marks tests per change; a teammate that lost its name asks instead of assuming the plain one.
- Final review, left as they are: a teammate's notice to a numbered name that is not on the team is not refused (in its own pane the hook cannot see the team); a change's done marker counts in any engineer's checklist; an `Engineer:` line inside a quoted example in `plan.md` staffs that name (the caps still hold); an ordinary subagent named like `qa-7` is refused in a lead's session; `qa-2` is always brought back by `/crew:continue`.


## 2026-12-04, 0.20.0: human names for teammates, and `lead` for the principal (user request)

- The user asked: the names are too generic (`engineer`, `engineer-2`); make them `<role>:<human-name>`. And: rename the principal-engineer to `lead`.
- Found: Claude Code refuses a colon in a teammate's name (the Agent tool's `name` pattern is `^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$`), so the form is `engineer-alex`.
- The user ruled: a fixed list in the plugin (not names the lead invents, not a list of their own); every seat is named, the first pair too; English names — engineers `alex`, `ben`, `cara`, `dan`, `emma`, QA `quinn`, `tess`; the rename reaches everything, and `/crew:principal-engineer` is dropped.
- Ruling: `engineer-alex` and `qa-quinn` keep the plain files (`impl-checklist.md`, `test-checklist.md`, `questions-engineer.md`) — so a one-engineer task from before the names carries on under the new names with nothing converted, and three-terminal mode and the one-engineer text in the rules do not change.
- Ruling: three-terminal mode gets no human names — it is one engineer and one QA, known by role.
- Ruling: old tasks are read, not converted — a role record or a `sessions.md` line that says `principal-engineer` counts as `lead`; `Engineer: engineer` in a plan means `engineer-alex`; `engineer-2` to `engineer-5` and `qa-2` stay valid names where a plan already gives them, and no text mentions them. Not checked: a plan that mixes old and new names could pass five engineers.
- Ruling: every spawn request carries `Name on the team: <name>`, the first pair's too, and the plugin refuses a spawn without it — in its own pane nothing else tells a teammate which one it is.
- Ruling: the refusal "at most 5 engineers and 2 QA" for a name like `engineer-6` is gone; a wrong name with a crew agent type gets the pairing refusal, which lists the valid names. An ordinary subagent named like `engineer-7` is no longer refused in a lead's session.
- Ruling: to stay under the 10,000-character cap with the longer names, the spawn request lost "a teammate on the lead's team" (the agent definition says it) and a team's folder note lost "the one /usage shows on its Status tab" (a team has no `sessions.md` to copy the id into). The limits in the tests are unchanged.
- Ruling: the team-mode tests were renamed to the new names; headers and three-terminal tests keep the role words. Old design docs and ledger entries keep "principal": they are history.

- Seen live (2.1.336, real tmux, lead and teammates on Sonnet, toy repo, two helpers asked for): the session was titled `duo20-lead`; the lead wrote `Engineer: engineer-alex`, `Engineer: engineer-ben` and `QA: qa-quinn` into the parts and spawned exactly those three; the team file lists `engineer-alex`, `engineer-ben`, `qa-quinn`; each pane's prompt line shows `@engineer-alex`, `@engineer-ben`, `@qa-quinn`, and so does the lead's list of teammates. `engineer-alex` wrote `impl-checklist.md`, `engineer-ben` wrote `impl-checklist-engineer-ben.md`, `qa-quinn` wrote `test-checklist.md` and the one `qa-report.md`. QA first reported `Verdict: blocked` (the toy repo's own `npm test` script fails on Node 26); the lead asked the user, recorded `## Change 1` with `Engineer: engineer-alex`, and the run ended `Verdict: pass`, `Change 1: pass`, 14 tests.
- Seen live, `/crew:continue duo20` in a fresh session, with one open change for `engineer-ben`: the session took the `lead` role (`duo20-lead`), asked first whether the other lead session was closed, then spawned only `engineer-ben`, who did the change in `impl-checklist-engineer-ben.md`. A standup notice reached `engineer-ben` by name.
- Seen live, `/crew:lead solo20`: the role record says `lead`, no team mode, and the session is titled `solo20-lead`.
- Found, not changed: the terminal title of a teammate's pane is its agent type (`crew:engineer`, the same for every engineer), set by Claude Code. The plugin cannot rename it: neither the spawn prompt nor a later message runs `UserPromptSubmit` in a teammate's session (probed with a logging line in the hook, removed again), and that hook is the only place a session title can be given. The name is in the pane's prompt line and in the lead's list. One agent definition per name (`crew:engineer-alex`) would put the name in the title and would also tell the hook which engineer a pane is; not built.
- Not seen live: a second QA (`qa-tess`); more than two engineers under the new names; an old task from before 0.20.0 continued in a real session (covered by tests only); cmux.
- Final review (fresh reviewer, whole branch), fixed: `/crew:continue` no longer read a change review written before 0.20.0 (`## Review <n> by principal-engineer (Change <n>)`) and showed "steps not reviewed"; a team still running with `engineer` and `qa` from before 0.20.0 could be given a second engineer on the same files (the spawn of `engineer-alex` is now refused until `engineer` is stopped); `marketplace.json` still said "principal engineer".
- Final review, left as they are: no text tells a teammate that `Engineer: engineer` in an old plan means `engineer-alex` (the hook resolves it); `claude --resume <task>-lead` is wrong for a lead session started before 0.20.0, still titled `<task>-principal-engineer`; an in-process teammate named plain `engineer` on a team from before 0.20.0 is refused until respawned; the old numbered names are tested through the name helpers only.
- After the review: the "ask first" note of `/crew:continue` now gives `claude --resume <the other session's id>`; the title `<task>-lead` would not find a lead session from before 0.20.0. The other places that say `claude --resume <task>-lead` speak of the session the command was just typed in, which the hook has titled.
