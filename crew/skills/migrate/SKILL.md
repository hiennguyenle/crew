---
name: migrate
description: Move a crew task between Claude Code and Codex on this machine - in the lead's terminal it pauses the team, writes the handover and lets the task go; in a new session, with the task's name, it takes the task over from Codex and leads it.
argument-hint: [task]
disable-model-invocation: true
---

Move a crew task between Claude Code and Codex. $ARGUMENTS

A note from the plugin stands above this text. It has a line starting `CREW MIGRATE:`.
Work only from that note. If it is missing, the plugin's hook did not run: tell the user
and stop.

## The note says the user moves the task from Claude Code to Codex

The task is paused. Do the steps of the note in its order: the pause notices, the
`paused` replies, `handover.md`, the teammates stopped, then its command, once, as your
last tool call.

`handover.md` is for a lead who has the task folder and nothing of this conversation.
Write what the files do not say: the user's decisions and preferences, what is still open
with them, the next step, commands that still run, what you learned the hard way. Point at
the files for the rest; do not copy them.

- `HANDED OVER:` you lead no task any more. Give the user the line it prints: the folder
  to open Codex in, and what to type there. Do nothing more on the task.
- `FAILED:` tell the user why and do the fix it names if it is yours. The task stays
  paused here; `/crew:continue` ends the pause and the move.

## The note has the `CREW TEAM MODE` block

The task came over from Codex and you lead it now, as the lead of an agent team. Read
`handover.md` in the task folder first, if the note says it is for you. Then go on as with `/crew:continue`: the section
"The note has the `CREW TEAM MODE` block" in `skills/continue/SKILL.md`, next to this
skill's folder, step by step. The code may be half done: look at `git status` and the diff
before you spawn anyone.

## The note starts with `CREW MIGRATE: ASK FIRST`

Something only the user knows is open: whether the old Codex session is closed, or whether
this plan is theirs. Ask the question of the note once, with AskUserQuestion. On a yes, run
its command, once, and go on as the note and the command's output say (a `CREW TEAM MODE`
block is the section above). On a no, or with no clear answer, do nothing.

## Any other note

Nothing was moved. Tell the user what it says, and stop.
