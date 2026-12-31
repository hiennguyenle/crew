# Crew 2.3.2: a paused teammate cannot edit workspace code

Short design, for a small change. Date: 2026-12-31.

## Why

While a task is paused, the plugin refuses an engineer's or QA's shell commands and its
edits outside the task folder. The check goes by "inside the task folder", and since
2.3.0 a role's workspace (a git worktree or a clone) lies in `tmp/` there. So a paused
teammate in Claude Code can still change product code in its workspace with the write
tools. The review of 2.3.1 found it.

## Goal

A paused teammate's write to a file of a git checkout inside the task folder is refused
like its other product edits.

## Not goals

- The lead: it writes what a pause needs (the handover), as today.
- Codex: it refuses every worker patch while a task is paused, so it has no such gap.
- A work area outside the task folder: it is refused whole during a pause already.
- Logs and records in the task folder: they stay writable.

## What must not happen

A paused teammate is refused its standup file or a tick in its checklist: the pause
notice asks for both.

## Approaches

1. **Reuse the check of 2.3.1 (chosen).** `checkout(<task folder>, file)` already says
   whether a file lies in a git checkout below the task folder. One more condition in the
   pause check, and both gates tell a workspace the same way.
2. **Refuse all of `tmp/` during a pause.** Easier to state, but it refuses a note or a
   log a teammate writes down for its standup, with no gain: nothing runs during a
   pause, because every shell command is refused.
3. **Leave it to the rule text.** The plugin's check is the backstop for a pause, and it
   has a hole exactly where the code now lives.

## The design

- `crew/hooks/pause.js`, the teammate's write check: a write is refused when the file is
  outside the task folder, or when `checkout(<task folder>, file)` says it is workspace
  code. The refusal text stays as it is.
- Texts: the README's line on a pause and the sentence in the pause skill say "edits
  outside the task folder and of a workspace's code inside it".
- Version 2.3.2 in both manifests.

## Limits, named

- Sources unpacked without git are not seen as a workspace, as in 2.3.1.
- A link whose target is not there yet passes, as in 2.3.1. During a pause no shell
  command runs, so a paused teammate cannot make one.

## Checks before the release

- Tests first, in the existing pause test, for an in-process engineer, an in-process QA
  and a teammate in its own pane: a workspace file in `tmp/` is refused during the pause;
  a log beside it and the standup file go through; before the pause nothing is held.
- The whole suite, `claude plugin validate`, and one fresh reviewer on the branch.

## As built

One condition in the pause's write check, as designed. One fresh reviewer probed 21 path
forms for five kinds of teammate in three states, on the change and on the code before
it: with approved checklists a paused teammate's write to workspace code was free before
and is refused now, and the standup file, the checklists' ticks and the logs in
`tmp/<role>/` stay writable. It found nothing to fix in the code. After the review:

- The rule is also in the README's section on pausing, in `crew/rules/pause.md` (the
  file every role is sent to at a pause) and in the note the lead gets at `/crew:pause`.
  The design had named two texts only.
- The test now has approved checklists, so that it is the pause and not the checklist
  gate that refuses, a pane teammate that read its brief, and it sends the log and the
  tick through the whole hook.

Left as it is: the pause texts still say "finish the edit in hand", and the plugin
refuses a product edit from the moment of the pause, as it has for code outside the task
folder since 0.40.0. A teammate with a change half made is refused once and stops.
