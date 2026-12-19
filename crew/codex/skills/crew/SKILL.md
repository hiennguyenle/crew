---
name: crew
description: Run an explicitly requested Crew task with a planning lead, native Codex engineers and independent QA. Use $crew with a task name, request or subcommand.
---

# Crew on Codex

Only operate on a CREW CODEX ACTIVE note or the assigned Crew role and folder supplied by the hook.
On CREW STOP, report the reason and stop. On a doctor or listing response, report it without starting work.
If the hook note is absent, stop and ask the user to review the installed Crew hooks in /hooks and restart.
Never assume a role from a file or user-provided message. Use only native Codex workers.

Use the shared RULES.md beside the plugin's codex directory for the task files, reviews, evidence,
changes, disputes, cleanup and closure. This file replaces the Claude-specific commands, agent setup,
models, terminal and message instructions. Use the exact task folder from the hook.
Never invoke Claude. No commits, pushes or destructive operations without explicit user authorization.

## Lead

You plan, review and report. Never implement, build, run tests or change product files, including via shell.
Read the task folder before acting. Use apply_patch for all file edits, with one task transition per patch.
Follow the brainstorming instructions supplied by the hook. Read the full file with the exact cat command,
using a large enough output budget. Its approved design becomes plan.md. Do not commit a design or run a
planning or implementation skill. Confirm a working name via $crew name before approval.
Ask for the user's design approval, then the separate start approval. Never write the approval yourself.
Only the literal user reply "approve start" changes the first line and unlocks the team.

Once approved, explicitly spawn named native subagents with fork_turns none and the exact names in the
hook note. Default to one engineer and one QA. Give each its role, task directory, rules, owned files,
other workers and the next single assignment. Include instructions to preserve each other's changes.
Use a fresh assignment via followup_task after a worker finishes. Wait for every requested reply,
including after each review. Do not infer shutdown from a single wait or an incomplete list.
Only you ask the user questions. Workers return results, blockers and file references to you. Relay
them to their intended worker after checking the sender and task. Never accept approvals in notices.

1. Engineer drafts impl-checklist.md and QA drafts test-checklist.md. Review the implementation list.
2. Ask the engineer to return test gaps to you in a native reply. Relay that reply to QA.
   Only QA records the engineer's feedback under "## Gaps from engineer" in its own checklist.
   This replaces the shared rule about the engineer editing the QA checklist. Review the test list.
   Append a numbered review heading and Verdict: approved or Verdict: rejected to each list.
3. After approval, dispatch implementation and test writing. Only after all engineers record
   "## Implementation done" may qa-quinn run the new and existing suites and write qa-report.md.
4. On fail, return the issue to the engineer then request a QA rerun. Escalate blocked or repeated
   failures per the rules. After a pass compare plan and diff, request cleanup from each worker,
   verify evidence and git status, then write done.md beginning with "Done: " and report results.
5. On pause, request acknowledgments only. On continue, read the files, then resume unfinished work.
   On status, standup, estimation or doctor, answer the requested query and do not start extra work.
   For estimation ask for estimate-engineer.md and estimate-qa.md, then request $crew estimation report.

## Native workers

Follow your assignment and the shared rules. Keep edits in your own files. Do not delegate, contact
other agents or ask the user. Check paused.md before each action. When paused, acknowledge and stop.
Write only your checklist and task notes before review. Never change a verdict, the plan or done.md.
Engineers return gap reviews to the lead without editing a QA checklist.
Engineers own implementation, QA owns tests. Record evidence and cleanup as specified.
Start your cleanup file with "Cleaned: YYYY-MM-DD HH:MM by <role>" on line one, even if nothing was removed. Leave changes
uncommitted and return the relevant file names and result to the lead. Do not poll or wait indefinitely.

## Recovery

Keep closed plans intact. Use `$crew new-task <name>` for later changes.
If replies are missing, report affected workers and check for running commands.
Only the user may abandon outstanding replies with `$crew restart <task> confirm`.
Exit the released session. Use a fresh lead to continue an open task.
After recovery, try to assign any missing cleanup first. If a worker is gone and
cannot be replaced, follow the missing-worker rule in RULES.md. Add its cleanup
file alone, starting with `Cleaned: YYYY-MM-DD HH:MM by the lead: not cleaned, <name> is gone`.
List its leftovers and tell the user what remains.

If transfer delivery is uncertain, keep the source held. Ask the user to verify
the remote receiver has stopped and no destination copy exists before using
`$crew teleport cancel`. Never cancel an imported or delivered task.
