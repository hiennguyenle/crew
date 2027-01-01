# Codex CLI

Crew in Codex: install, use and limits. Back to the [README](../../README.md).

## Install

Tested with Codex CLI 0.179.0 and Node 26 on macOS. From a local checkout of this repository run

```sh
codex plugin marketplace add "$PWD"
codex plugin add crew@hien-tools
```

Open Codex in the project, review the six Crew hooks in `/hooks`, trust them and restart.
Use a persistent session with native subagents enabled. Run `$crew doctor` to check
prompt hook delivery, Node, Crew version and availability of brainstorming. This command
does not test every hook or change settings. Allow enough native threads for the whole
team. The full five-engineer, two-QA roster was probed with `-c agents.max_threads=8`.

## If every command answers "Crew is busy"

Codex stops a hook that runs longer than its time limit, and it can stop it while the hook holds Crew's lock or clears a dead holder's.
Up to 2.2.0 the limit was 10 seconds, which a heavily loaded machine reaches, and what a
stopped hook left stayed until, with no Codex command running, you removed
`~/.codex/crew/.lock` and every folder `~/.codex/crew/.lock.<number>` by hand. Since 2.2.1
the limit is 30 seconds, and the next hook clears what a stopped one left, at the latest
35 seconds later. If Codex asks you to review the hooks again after the update, the time
limit is what changed.

## Model and effort

You choose the model and effort of the engineer and QA: say it in the request, or pick
it when the lead suggests one before the start. The default is `gpt-6.2-sol` with low
reasoning effort. The lead keeps its selected model and effort. If upgrading with workers
from before 1.2.0, stop their work and use `$crew restart` to rebuild the team.

## Decisions

Crew asks for decisions through Codex's native picker. Plan mode uses
`request_user_input` and Default mode uses `request_user_input_async`.
Choose **Hold** to stop or **Confirm** to authorize the displayed action.
Typing `approve start` or appending `confirm` to an older command only requests the picker.

## A task from start to end

1. Type `$crew battery-fix` or `$crew fix battery reporting on wake`.
   Confirm a generated name in the picker. The hook checks that the lead
   read the complete brainstorming skill when found. Review the design and plan.
2. Approve the design, then choose **Confirm** in the separate start question.
   Leave Plan mode before worker dispatch. The lead assigns native engineers
   and QA. Review, repair, rerun and cleanup follow [Crew rules](../../crew/RULES.md).
3. Use `$crew status` for the dashboard, `$crew visualize` for
   [the office](dashboard.md#the-office), `$crew standup` for blockers and
   `$crew estimation` then `$crew estimation report` for estimates. Use `$crew tasks` for
   [every task on this machine](progress.md#every-task-on-this-machine), of Codex and of
   Claude Code; it needs no task in the session.
4. Use `$crew pause` and `$crew continue`. Running commands can finish. To restart,
   use `$crew restart`, exit the old CLI, reopen in the same checkout and use
   `$crew continue battery-fix`. In a fresh session `$crew continue` lists tasks.
   If a launch was cancelled or replies are missing, Crew lists the affected workers.
   Check that their commands have stopped. Only then use
   the `$crew restart` picker to abandon those replies and revoke the old
   lead and workers. Continue in a fresh session. Running shell commands may outlive
   their workers.
5. After passing QA, cleanup and closure, use `$crew new-task next-name`.
   Codex preserves closed plans. Use a new task for later changes.
   `$crew cleanup` opens the current task's confirmation picker. A fresh session
   can also clean up a closed, settled task by name.
   Review the folder before confirming `$crew cleanup battery-fix`. This deletes
   the closed task's evidence permanently and leaves product files alone.

## Where Codex keeps its tasks

Codex uses `.crew-codex/<task>` and session records under `$CODEX_HOME/crew`
(default `~/.codex/crew`), including a repository-specific fallback for read-only
roots. Claude keeps its own `.crew` records. A task changes tool only with `migrate`:
see [Moving a task between Claude Code and Codex](moving.md#moving-a-task-between-claude-code-and-codex).
There is no other cross-platform discovery or onboarding. Independent Codex terminals and separate worker panes are
unsupported. Workers report to the lead through native replies.

## Moving to another machine (experimental)

Use two clean checkouts at the same commit and
the same enabled plugin version. Run `$crew teleport host /absolute/checkout`,
review the task Markdown and evidence files and destination, then confirm in the picker.
Only task Markdown and evidence travel over SSH. No Git commit, push, checkout or automatic
remote launch occurs. Review the plan on the destination, open Codex there, type
`$crew import battery-fix`, confirm import, then separately approve start. If SSH drops,
Crew tries to withdraw the incomplete copy. A “Not moved” result leaves the source
paused and safe to retry. If the result is uncertain, inspect the destination from a
separate terminal. If the task arrived, continue there and leave the source held.
If you have verified the receiver stopped and no destination task exists, run
`$crew teleport cancel` in the original lead and confirm in the picker. Then continue locally or retry.
Never confirm cancellation while the remote state is unknown.

## What the hooks check

Hooks check native worker assignments, tool targets, start
approval, pause, patch paths, checklist verdicts, cleanup and handoff receipts.
Shell behavior, test ownership, review quality and the sequence of QA runs also
depend on following the skill. Hooks are workflow checks, not a sandbox.
Use trusted checkouts. Keep the plugin enabled throughout the task.

What was tested live in Codex: the [verification record](../crew-codex-proof.md).
