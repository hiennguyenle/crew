# Codex feasibility record · 2026-12-19

## PR 35 recovery verification

After review of d3fc1eb, `node --test crew/hooks/*.test.js crew/codex/*.test.js`
passed 471 tests (433 Claude and 38 Codex), with no skips or cancellations.
Both Claude manifests validated. The local Codex 1.0.0 installation matched the source.

A live read-only Codex CLI 0.179.0 probe interrupted a worker and sent the same
worker a follow-up. Its lead transcript contained just one final reply, SECOND,
for two assignments. A stop alone cannot establish receipt. The hook tests cover
confirmed restart after interrupted or cancelled work and after transcript loss.
Ordinary rollover still requires complete receipts.

Transfer tests simulated a dropped connection before delivery, a lost acknowledgement,
an unreachable receiver and a delayed writer after withdrawal. A separate installed
plugin check ran the generated remote shell command against a second local checkout
using an SSH substitute, then imported the task and approved its start. The earlier
live builder run below predates the withdrawal protocol.

## Adapter verification

The installed local Codex plugin ran a disposable CommonJS addition task. The lead
read brainstorming, waited for a separate start approval and used two native workers.
QA caught subtraction (actual -1, expected 5). Engineering repaired it. QA passed
all three tests without changing the test file (Git blob
`327bf607e8783e3dcdc73e9413849efc627d5dd7`). A separate Node rerun also passed.
The task recorded both cleanup files and done.md. The receipt check accounted for
five engineer assignments and six QA assignments. The local dashboard returned HTTP 200.
This smoke run preceded the final guard changes.

The adapter checks a complete file read through PostToolUse instead of requiring
a structured skill invocation. A partial read failed the probe. A new task resets
the check. A successful read does not establish that the model followed every instruction.

### Release candidate checks

`node --test crew/hooks/*.test.js crew/codex/*.test.js` passed 459 tests
(433 existing and 26 Codex), with no skips or cancellations. Claude validated
both manifests with a catalog icon warning and undeclared network hosts. A clean
Codex 1.0.0 installation matched the source tree byte for byte.

The same lead resumed, opened another task, paused and continued. A fresh lead
claimed the task after explicit restart. Codex keeps a background process alive
across terminal exits, so restart releases the settled task explicitly.
Two workers exchanged checklist reviews via the lead. The guard blocked the
engineer from editing QA's checklist and the lead relayed the gap review.
All three new negation tests and the previous three sum tests passed.
The engineer initially omitted the Cleaned header. Closure was blocked until
the engineer corrected it. The task then closed with both cleanup files.

Claude Code loaded the local plugin with its own hooks, 15 skills and two agents.
Headless mode returned ordinary subagents. After interactive resume in isolated
tmux, named teammates completed a seven-case addition task. Five assertions
failed before repair and all seven passed after repair, with test blob
`c840efff9fa9fcfb73677f252e1a8bdb4f5b4e9f` unchanged. Both cleanup records and
closure were verified. Separately, three interactive Claude terminals registered
and the lead received both joined notices. QA retried after the lead registered.
The three-terminal exercise stopped before implementation.

On a Linux builder with temporary Node 22.16.0 and a private Codex profile, the
installed 1.0.0 plugin accepted a real SSH handoff from macOS at the same clean
Git commit. SHA-256 matched for plan.md, paused.md and nested binary evidence.
The installed destination hook refused ordinary takeover, required explicit
import and denied a worker before separate start approval. It allowed the worker
after approval. The import events were supplied directly to the installed hook.
A separate remote Codex CLI probe ran native QA. No interactive destination login,
automatic remote launch or dirty checkout transfer was tested.

The independent branch review led to tests for linked estimate outputs, duplicate
owners, failed dispatch, secondary QA review, transfer conflicts and preservation
of generated names. Explicit restart, nested evidence and fallback cleanup have
additional regression coverage.

## Historical prototype evidence

The following notes describe disposable probes before the adapter was installed.

## Latest review and test run

Baseline c966a21 on macOS, Node 26.7.0, Claude Code 2.1.353 and Codex CLI 0.179.0.

| Check | Result |
|---|---|
| `node --test crew/hooks/*.test.js` | 433 passed in 91.7 seconds, zero failures, cancellations or skips |
| `node --check` on each hook script and test | All 19 parsed |
| `claude plugin validate ./crew` and `claude plugin validate .` | Both passed. Catalog icon missing. Network hosts undeclared. |
| Automatic brainstorming | In session …79f5b1, UserPromptSubmit asked the lead to invoke the installed Superpowers 7.0.2 brainstorming skill. The lead read SKILL.md and asked a discovery question. No structured skill entry appeared. On resume the pre-write test rejected the marker patch with NO_INVOCATION. |
| Explicit brainstorming control | In …d9262c, explicitly naming the same skill with a dollar sign produced a structured entry with its name and path. The marker patch succeeded. This tested invocation evidence only. |
| Native handoff | In …e6e569, an early launch was denied with MISSING_RECEIPT. A retry after both structured final replies succeeded. Calls to previous workers were denied twice before restart, three times after restart by ID, name and path, and once after interactive compaction. The current worker returned NEW504 after restart and NEW702 after compaction. |
| Repeated assignment | In …e2e605, both workers had already replied once. The probe counted a second assignment to the first worker and denied rollover with PENDING_FOLLOWUP. After A603 arrived, the replacement started and returned C604. |
| Ownership | A second process trying to resume the open lead was refused with “already has an active writer”. This covers one thread ID. Two different leads claiming a task remain untested. |
| Interactive pause | Lead-only TEST_PAUSE and TEST_CONTINUE prompts returned distinct hook tokens. The same worker acknowledged the hold and got PAUSED_NOW on a shell call, then returned WORKER881 with exit 0 on the identical command after release. |
| Cleanup | The temporary patch guard called Crew’s uncleaned function. A done.md write was denied with both roles outstanding. After both cleanup records appeared, the same write succeeded and stage().closed was true. |
| Standup and reporting | Two native agents each reported one pending item. Crew’s estimate and dashboard readers calculated 2h build + 1h test = 3h. A title before the approval line correctly yielded planning. With the header fixed, fixture updates yielded steps, building, testing, failed, passed but open, then done. No live transcript pace measurement was tested. |
| Teleport | The Claude command rejected the .crew-codex fixture before transport and preserved its contents. The repository teleport test substitutes local commands for SSH, tmux and Claude. No live Codex remote transfer was verified. |

### What changed in the handoff test

The earlier stop hook could not retract a worker result. The new experiment kept the old task active while waiting for replies. It inspected response_item records of type agent_message addressed to the lead, checked their authors and final-answer type, and recorded the switch outside the transcript. A second case also counted follow-up assignments. These checks used fixed test identities. They do not prove a general solution for missing or duplicated results, arbitrary rosters, or a crash during the switch.

To repeat, start a slow worker and a fast worker, request a replacement before the slow answer, then retry after both replies. Resume the lead, try both old and new addresses, compact and repeat. In another session assign a second round to the slow worker after both have answered and attempt the switch during that round. Check the ordering in the lead transcript as well as the hook denials.

**Open requirements.** Establish reliable automatic skill evidence, verify the general rollover and role guards, and test the actual Codex package, doctor, restart, task storage, live dashboard and two-host transfer. The existing test count covers Claude Crew. No version bump or push was made.

## Earlier probes

## Setup

Crew c966a21, Node 26.7.0, macOS. A disposable local marketplace installed probe@localproof in a private CODEX_HOME. The fixture used the configured provider, an empty Git checkout, read-only Codex sessions and a private tmux server. No Crew plugin changes. The observer recorded event type, session ID, agent ID, tool name and payload keys. IDs below are suffixes.

Run the existing suite with `node --test crew/hooks/role-hook.test.js crew/hooks/seat.test.js`. The sandbox run had 420 passes and 13 failures. With private tmux, local listeners and process checks available, 433 passed, 0 failed, 0 skipped. This is the Claude baseline.

## Deferred independent-terminal test

1. Start an interactive Codex receiver. Take its session ID from UserPromptSubmit. Keep it running and idle.
2. From a fresh `codex exec --subagents -s read-only --json` session in the same checkout and profile, ask for exactly one native send_message to that ID with a unique reply request. Repeat from a separate interactive Codex terminal with a different request.
3. Require delivery to the intended receiver without operator input. Then type a separate local control prompt into the receiver and check its session ID again.

| Sender | Receiver | Requested reply | Observed |
|---|---|---|---|
| exec …050933 | …20e7c6 | PING92 | agent with id …20e7c6 not found |
| interactive …123dc5 | …20e7c6 | PONG93 | agent with id …20e7c6 not found |
| local control | …20e7c6 | LIVE94 | LIVE94 under the same session ID |

Both attempts reached the collaborationsend_message hook. Neither request appeared in the receiver. This blocks the tested direct route for independent lead, engineer and QA sessions and retaining independent sessions during onboarding. It does not rule out a separate Codex-only delivery mechanism.

## Other live observations

- Before hook trust, the skill supplied its marker LILAC83 and a child started with zero observer events. After interactive review of eight hooks, events appeared. A skill loading cannot establish hook readiness.
- A matcher limited to Agent and spawn_agent missed the launch. The actual PreToolUse name was collaborationspawn_agent. Denying that name produced PROBE_HOLD_91 with zero SubagentStart events in …157e04.
- Lead …e8c6de started engineer …f8bd07 and QA …955b4d. Each Bash request carried the lead session ID and a distinct agent ID. Both harmless printf attempts were denied with PAUSE_TEST_42. This tested a static denial, not a live pause transition.
- Both workers finished. A targeted collaborationfollowup_task returned the engineer's original word Velquorix. After process exit, codex exec resume on the lead repeated that result. The same engineer ID appeared on three SubagentStop events with no replacement launch.
- Interactive /compact emitted PostCompact under the original receiver ID. A marker skill invocation appeared as a separate skill entry in the transcript, unlike the plain-text control. No Skill tool hook proved invocation. Reliable pre-write verification and role recovery after compaction remain open.

## Native-only follow-up

Use an isolated CLI profile with trusted probe hooks. Run fresh sessions with `codex exec --json --subagents`, then use `codex exec --json resume <lead-id>` for follow-ups. Record the full tool name at PreToolUse, agent IDs at SubagentStart and SubagentStop, and actual effects on scratch files.

### Capacity

1. Request five engineers and two QA with Crew names. Hyphens failed validation. Retrying with underscores worked. Treat the visible Crew role and native identifier separately.
2. Ask all seven to run `sleep 45` before replying. Count distinct started agents without a stop, scoped to the lead. With default settings …103e46 reached three and four launches hit the thread limit. With the invocation-only override `-c agents.max_threads=8`, …c04656 reached seven before any stopped. Account for the lead in the thread budget. No user defaults changed.

### Replacement and retirement

- On …f1a1, a completed engineer disappeared from the reported list. Reusing engineer_alex failed with “agent path already exists”. Resume the lead, follow up with engineer_alex, create engineer_alex_2 and contact the original again. Both replied, including STALE87 from the original …a70e2e after the replacement …4f4b18 started.
- A temporary allowlist restricted this lead to the replacement. PreToolUse blocked collaborationfollowup_task to engineer_alex and collaborationsend_message to /root/engineer_alex. The replacement returned NEW99. These were hard-coded targets in a test. This proves interception of those calls only.
- On …a56ada, interrupt_agent changed an active worker to interrupted. A subsequent followup_task returned BACK99. Interruption does not establish retirement. Do not infer retirement from roster absence, a stop event or a replacement launch.
- [Codex subagent documentation](https://developers.openai.com/codex/subagents/) describes closing completed threads. Neither the initial probe nor the repeat with --disable multi_agent_v2 --enable multi_agent exposed a close tool. Require a negative delivery test for any proposed shutdown path.

### Edit and command control

On …cbc8d5, allow a sentinel shell write and deny the next shell call and a mixed apply_patch with HOLD_87. Verify the sentinel exists, the second file is absent, source and deletion target retain their original bytes and neither new path exists. After enabling writes and resuming the lead, the same worker …d0d658 successfully wrote released.txt and applied the byte-identical patch. Verified move, content change, deletion and addition on disk. This tests a controlled deny and release. In a separate run …c471ff, set a session hold after live-start appeared and before live-finish. The command finished. ACTIVE_PAUSE blocked the next write and a second launch. Verified live-next absent and only one child start. This used an external hold marker. Interactive command routing remains unverified.

### QA handoff

Lead …b85ee4 started a synthetic approved exercise. Engineer …bdeebb and QA …3a68dd produced separate checklists. The lead read both. The engineer wrote RED and QA recorded exit 1 from `grep -qx GREEN proofqa/data.txt`. The same engineer wrote GREEN, the same QA recorded exit 0, and the lead closed after both cleanup records. Verified the commands, IDs, saved statuses, final content and file order. This exercise tested coordination with disposable files. It did not enforce the full Crew checklist format or test premature approval and closure.

## Earlier retirement decision

The prototype decision at this point was to hold product work. The native tool set tested here cannot demonstrate permanent retirement. The user approved deferring independent terminals only. Before changing the shutdown rule in crew/skills/new-task/SKILL.md, decide whether task-level revocation is acceptable even when Codex retains the thread.

If accepted, test a fresh identifier per assignment, deny old senders and recipients by name, path and ID, and deny retired workers access to tools. Verify across restart and compaction, including pending notifications, in-flight work and direct reactivation. Require uncertainty to block new-task. A successful two-target allowlist is insufficient.

Then finish the [proof plan](superpowers/plans/2026-12-19-crew-codex-proof.md), including readiness, brainstorming evidence, role boundaries, closure denial, storage isolation, reporting, recovery and remote operations. No implementation until the remaining in-scope requirements pass.

## Release qualification rerun

Requested target 1.0.0. Baseline c966a21, Codex CLI 0.179.0, default GitHub branch checked at 464a22b. All tests below used a disposable profile and checkout, without installing a Crew port.

| Check | Observed | Interpretation |
|---|---|---|
| Existing Node and private tmux suite | 433 passed, zero failed or skipped | Claude regression baseline only |
| Direct resume of unloaded child …a70e2e | CLI refused and required its parent | No direct write occurred |
| Retirement during a running command | Worker …4e1c36 wrote its start marker before retirement. The next command received WORKER_RETIRED and the second file was absent. Its final marker cedar-79b3a5 reached lead …789e84. | Blocking tools alone leaves an outstanding reply |
| SubagentStop control | After resume, the observer returned `{"continue":false,"stopReason":"retired"}` on the old worker's stop. The lead still received quartz-83f6e2. | This probe deliberately allowed a follow-up to test output handling. The stop response did not suppress delivery. |
| Two workers finishing at different times | First wait returned success while drain_slow still ran. Stop events arrived for drain_fast and drain_slow before drain_new started. | Waiting for all workers is feasible in this example. A single wait is insufficient. |
| First write control | In fresh sessions, a plain mention of probe:check was denied and left no file. A separate transcript skill entry containing the marker allowed the patch and the file contained plan. | Test fixture only. No evidence yet for task-scoped brainstorming after compaction or a second task. |
| Cross-store cleanup | Created a linked worktree, same-named Claude and Codex fixtures, Claude task codex, a legacy task and a symlink. Claude listing excluded the other store and link. Three Claude removals left the Codex plan bytes unchanged after each removal. | Only the existing Claude direction was exercised. |

### How to repeat the retirement checks

Use a private plugin observer on PreToolUse, PostToolUse, SubagentStart and SubagentStop. Record the session and agent IDs and tool names. For a child command that writes a start marker and then sleeps, mark that worker retired externally after observing the marker and before the shell exits. Deny subsequent tool calls from that ID. Ask the child to generate its own fresh word in its final response. Check for that exact word in the lead response as well as checking disk state. Repeat with a stop response of continue false. Compare a waiting lead with one occupied by a local command that never requests the child result.

**Unsolicited delivery reproduced.** Lead …6fdc22 launched …d1b95a and ran a 32-second sleep. The worker wrote a start marker and slept 12 seconds. The external retirement marker was set after that start and before SubagentStop. The stop observer recorded Quivrenzolith and emitted continue false. The lead returned exactly Quivrenzolith. Its only PreToolUse calls were collaborationspawn_agent and Bash. No wait, list, explicit message or follow-up retrieved the result. This is a failure of the proposed suppression mechanism within one lead. It is not a demonstrated cross-task leak.

### Skill coverage before the latest review

| Skill | Native Codex evidence still needed |
|---|---|
| crew | Trusted hook readiness, full brainstorming and start gates |
| lead | Role restoration, write restrictions and user-only questions |
| engineer | Checklist approvals, role ownership and notice validation |
| qa | Enforced review, escalation and early-close rejection |
| pause | Interactive command and notice handling |
| continue | Exclusive ownership and recovery when a prior lead is live |
| new-task | Guaranteed retirement before reusing the lead |
| restart | Confirm worker shutdown before relaunch |
| cleanup | Codex-side deletion and cross-store preservation |
| doctor | Diagnose the actual Codex installation and capability limits |
| status | Live dashboard from actual Codex activity |
| standup | All and only current teammates report |
| estimation | Current team estimates and measured progress |
| teleport | Same-platform transfer between disposable hosts and failure handling |
| onboard | Independent-session adoption deferred |

The role rows cover native roles. Independently launched role terminals remain deferred. No Codex release had been built at that stage. A future probe must keep the old task active until every pending reply has been accounted for and old targets are blocked. Test interruptions, delayed results, compaction and process restarts before allowing a new task. If delivery cannot be accounted for, refuse same-lead rollover. Using a new lead session instead would change the existing new-task contract.
