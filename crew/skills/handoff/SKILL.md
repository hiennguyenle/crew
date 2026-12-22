---
name: handoff
description: Hand the work over to a crew team that starts later, in Claude Code or Codex - a plain session, or the lead of a crew task, writes everything the next lead, engineer and QA need into the task folder and lets the task go.
argument-hint: [task]
disable-model-invocation: true
---

Hand this work over to a new crew team. $ARGUMENTS

A note from the plugin stands above this text. It has a line starting `CREW HANDOFF:`.
Work only from that note. If it is missing, the plugin's hook did not run: tell the user
and stop.

## The note says this session takes no crew role

This session worked without crew. Do the note's steps in order. Its command runs twice:
the first run makes the task folder and prints which files to write, the second hands over.

Four readers start from those files and know nothing else: the lead (`plan.md`,
`handover.md`), the engineer (`before-crew-engineer.md`), QA (`before-crew-qa.md`) and the
user, who approves the plan with the new lead. Write from this whole conversation, not only
its end. Say what is certain and what you assume. Include what subagents found. If
something the next team needs is not known, ask the user before the second run.

- `HANDED OVER:` give the user the line it prints: the folder, and what to type in either
  tool. Do nothing more on this work.
- `FAILED:` do what it names if it is yours, then run the command again.

## The note says the user hands over the task this session leads

The task is paused. Do the steps of the note in its order: the pause notices, the `paused`
replies, `handover.md`, the teammates stopped, then its command, once, as your last tool
call. Each teammate writes what only it knows into its standup file; read those files, and
ask nobody to write more. `handover.md` holds what the files do not say: the user's
decisions and preferences, what is still open with them, the next step, commands that still
run, what you learned the hard way. Point at the files for the rest; do not copy them.

- `HANDED OVER:` you lead no task any more. Give the user the line it prints. Do nothing
  more on the task.
- `FAILED:` tell the user why and do the fix it names if it is yours. The task stays
  paused here; `/crew:continue` ends the pause and the hand-over.

## Any other note

Nothing was handed over. Tell the user what it says, and stop.
