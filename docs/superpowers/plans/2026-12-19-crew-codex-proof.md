# Crew Codex feasibility implementation plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Prove native Codex can support all required native Crew team behavior before changing Crew.

**Architecture:** Test a disposable, instrumented plugin in an empty repository and private Codex profile. Match CLI transcripts against independent hook events and filesystem effects. This plan authorizes feasibility tests only.

**Tech Stack:** Codex CLI, Node, Git, private tmux.

**Spec:** [Approved design](../specs/2026-12-19-crew-codex-design.md)

## Global constraints

No changes to shipped code, user configuration or real task stores. No cross-platform teams, discovery or handover. Record versions, precise steps, observed events and negative controls in docs/crew-codex-proof.md. A failed, skipped or unverified requirement means no implementation. A passing feasibility run still requires end-to-end regression tests of the eventual product.

## Latest evidence

See the [review and test run](../../crew-codex-proof.md#latest-review-and-test-run). Automatic brainstorming did not produce the evidence an explicit invocation produced. The two controlled rollover cases passed. This was the initial hold. See the later complete-read probe and adapter results in the verification record.

## Approved scope update

Codex initially uses one lead with native subagents. Independent terminals and adoption of independent sessions are deferred. Their failed delivery probe remains a limitation outside this gate. Claude scope is unchanged.

## Review focus

1. A skill can load without its hooks running.
2. Tool names and identifiers can differ between layers.
3. A completed worker may lose its identity on follow-up or resume.
4. A mixed patch or nested shell call might escape a pause.
5. Cleanup or takeover could affect another platform or a live owner.

### 1. Baseline and launch

- [x] Run `node --test crew/hooks/role-hook.test.js crew/hooks/seat.test.js` and record failures and skips.
- [ ] Install a temporary local plugin with a marker skill and observer. Compare untrusted and trusted runs. Require a positive hook readiness signal before allowing work.
- [x] Attempt one launch with a denying PreToolUse hook. Require an explicit rejection and zero child starts. Repeat with approval and correlate the child ID with its start, actions and stop.
- [ ] Verify actual brainstorming invocation is distinguishable from typing its name. Reject first-plan writes when required evidence is absent.

### 2. Teammate lifecycle

- [ ] Run engineer and QA together. Require distinct IDs, scoped tool events, results, a targeted follow-up after idle and retained context. Reject spoofed and wrong-task notices and teammate questions.
- [x] Run the checklist, QA failure, repair, retest and cleanup sequence with disposable marker files.
- [x] Exercise early close rejection, two-agent standup, file-based status, dashboard and estimates in scratch fixtures.
- [ ] Reject early implementation and verify live Codex activity and measured pace.
- [x] Exercise live hold markers, denied shell calls and launches, mixed edit denial and release. Check filesystem effects and distinguish running commands from new calls.
- [x] Verify a lead-driven interactive hold and release on one native worker through the probe.
- [ ] Verify the full pause and continue commands, rejected non-lead requests and notices across the roster.
- [x] Measure simultaneous capacity with five engineers plus two QA and check duplicate name rejection.
- [ ] Enforce the Crew roster limit, retire one worker, replace a lost worker and start a new task only after verified shutdown.
- [x] Verify receipt-based handoff including a repeated assignment, same-thread writer refusal, restart and compaction in controlled sessions.
- [ ] Verify general recovery across interruption and missing replies. Check role restoration, single ownership, live takeover refusal and delivery to only the intended worker.

### 3. Remaining commands and isolation

- [ ] Test native team doctor and same-platform teleport between disposable hosts. Verify a missing destination capability leaves the source intact.
- [ ] Compare hashes for same-named Claude and Codex fixture stores through listing, continuation and cleanup, including legacy homes, linked worktrees, symlinks and a Claude task named codex.
- [x] Map all 15 skills to native team requirements or explicit deferrals against README.md and crew/RULES.md.
- [ ] Require reproducible evidence for every required behavior before proposing product work. Stop on a missing guarantee and document the smallest unresolved decision.
