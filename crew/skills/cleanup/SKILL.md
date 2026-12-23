---
name: cleanup
description: Delete the stored files of a crew task to free storage.
argument-hint: <task>
disable-model-invocation: true
---

Clean up crew task: $ARGUMENTS

This command takes no role. It deletes what the crew plugin stored for one task:
the task folder (plan, checklists, QA report, session list; in the repo's `.crew`, or
in `~/.crew` for an older task) and the plugin's role records for that task. It touches
nothing else in the repo and no session's conversation history.

A note above this text, starting `CREW CLEANUP`, lists what exists for the task and
gives the exact command that deletes it. Work only from that note.

1. If the note says no task name was given, the name is not valid, or there is nothing
   to clean up: show the user the tasks it lists and stop. Delete nothing.
2. Otherwise show the user what will be deleted: the folder, its files and sizes, the
   number of role records, and the task's status. If the note has a `Later list:` line,
   name those ideas: they are deleted with the folder.
3. Look at the session list. If a session named in the note's folder `sessions.md` is
   still open, say which: it loses its task files and its stored role.
4. Ask the user once to confirm. Say that deletion cannot be undone. If the status
   shows the task is not finished (no QA report, or a verdict other than
   `Verdict: pass`), say that in the same question.
5. Only after the user confirms, run the exact command from the note, once, and report
   what it printed.

Never delete with `rm` or any other command, and never build the path yourself. If the
note is missing, the plugin's hook did not run: tell the user and stop.
