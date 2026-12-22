# Crew for Claude Code and Codex

2026-12-19 · Proposed for approval

## Decisions and intent

People using Codex should be able to run Crew with the same responsibilities, approvals and evidence they expect from Claude Code. Keep one repository, shared workflow logic and two runtime adapters. A task belongs to one platform for life. No mixed teams, cross-platform discovery, migration, handover or continuation. (Changed on 2026-12-22 at the user's request, in 1.3.0: a task may change platform with `/crew:migrate` and `$crew migrate`. It still belongs to one platform at a time, and teams are never mixed.) Codex uses native subagents first. Separate visible panes are outside the first milestone. Existing Claude installations must keep working unchanged.

## Approach

Share the rules that decide what may happen. Each adapter supplies the facts its host exposes and performs permitted actions. Separate forks would duplicate rules and tests. Translating Codex events into Claude events would lose information such as multiple paths in one patch.

Keep the current Claude marketplace, entry points, commands and data compatible. Ship a Codex plugin from the same versioned source with its own manifest, skill discovery and hook registration. Check installed packages for accidental loading of the other host's hooks. Use explicit platform entry points even when both CLIs are installed. Keep shared rules free of host tool names, paths and model assumptions. Put host instructions in role and skill bindings. Extract existing Node logic incrementally as Codex needs it.

## First usable workflow

Start a named task or a free-form request in the Codex CLI through the Crew skill. The lead clarifies requirements, uses brainstorming when available, confirms the name, records the approved design in plan.md and asks separately for start approval. Only the user through the lead can approve. No teammate starts before approval.

The lead delegates to one native engineer and one native QA in the same checkout. The lead approves the implementation checklist before coding starts. QA may draft its checklist in parallel, then incorporates the engineer’s gap review before requesting lead approval to write tests. The lead plans and reviews only. QA builds and runs the suite only after engineering finishes, records evidence and sends failures back for repair and retest. Escalate blocked runs and repeated failures as specified in RULES.md. Follow the existing RULES.md review, dispute, change and cleanup procedures. Close only after a passing review and required cleanup records. Preserve evidence. No automatic commits or pushes.

Include status, dashboard, pause, continue, recovery after compaction and resume, and confirmed task cleanup in this milestone. A resumed lead reconstructs outstanding work from files, checks for live owners and reattaches or replaces missing workers without duplicate assignments. If ownership is uncertain, stop and explain. A pause blocks new work and holds workers at the next controllable action. Report any already-running command separately.

## Runtime boundary

- Share task validation, file formats, checklist and completion checks, roster policy, progress, estimates and dashboard rendering. Files carry work. Notices identify the task, sender, intended recipient and relevant file.
- Adapters own identity, command parsing, tool payloads, skill detection, agent creation and follow-up, user questions, lifecycle events, activity data and relaunch. Bind native agent IDs to Crew roles and the owning task. Validate notices against this binding. Route through the lead if direct delivery is unavailable. Never infer identity from a message. Show unknown activity when there is no reliable signal.
- Preserve the distinction in README between hook-enforced checks and instructions. Check every affected path of a Codex patch including moves, deletions and mixed edits. Reject the whole operation on a forbidden or ambiguous path. Apply start, pause, lead-write, question, brainstorming and closure checks where their actions occur. Do not claim existing shell instructions are a sandbox. If a required guard cannot be enforced, block the affected capability and report the gap before declaring parity.

## Storage proposal

Claude keeps .crew/<task>, its legacy and fallback homes, and current session records. Use .crew-codex/<task> for Codex because older Claude cleanup commands enumerate children of .crew as tasks. Use a separate Codex home under CODEX_HOME (default ~/.codex) for role records and repository-keyed fallback tasks. Scope all lookups, listings, migration, cleanup, dashboard data and remote operations to the selected platform. Preserve repository identity across linked worktrees, self-ignore local task files and reject symlink escapes or overlapping storage roots. Never silently create a second task when existing state is inaccessible. Identical task names may coexist. Shared product files still require coordination if two teams edit the same checkout.

## Compatibility target

Account for all 15 skills. After the first milestone, extend native teams to the existing roster limits, then cover standup, estimation, new-task, doctor, onboard, restart, teleport and independently launched lead, engineer and QA sessions. Preserve the same user outcomes where supported, including same-platform remote moves. Verify destination platform before moving anything. Use Codex-native invocation and configuration. Document each unsupported feature explicitly and never invoke Claude as a fallback. The first milestone alone does not establish full compatibility.

## Evidence required

Before refactoring, run the existing Node tests and repeat the relevant interactive probes from docs/workflow-probe-results.md in an isolated Codex environment. Record CLI version, plugin discovery, actual hook inputs and denials, skill visibility, agent identities, messaging, stop behavior, compaction and resume. Verify the lead can receive worker results and dispatch follow-up work. If native agents cannot meet the required guarantees, bring the specific gap back for a decision before changing the team model.

Run shared policy tests and platform-specific event fixtures. Exercise denied premature spawning, unauthorized edits, wrong-task notices, duplicate leads, pause, premature closure and cleanup. Create same-named tasks on both hosts, including a Claude task named codex. Verify listing, resuming and deleting either leaves the other byte-for-byte intact, including fallback and linked-worktree cases.

Demonstrate a live task on each host from installation through approval, a QA failure and repair, pause, resume, dashboard, evidence and closure. Verify existing Claude three-terminal and team behavior. Record passes, failures and unverified paths per command. Leave module names, packaging layout, event mappings and test harness details to the builder based on probe results.
