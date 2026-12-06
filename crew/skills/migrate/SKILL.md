---
name: migrate
description: The lead brings this session's crew task from an older crew version to the current layout - pauses the engineer and QA, converts the task files, and brings them back.
disable-model-invocation: true
---

Migrate this session's crew task to the current layout. $ARGUMENTS

A task started on an older crew version keeps working, but its files are in the old
place and carry names the rules no longer use. This command converts it while it is
running: the engineer and QA are paused and stopped, the task files are converted by
the plugin's script, and the team comes back on the new layout. It is typed in the
lead's terminal.

A note above this text, starting `CREW MIGRATE`, says what is old about the task, gives
each teammate's address with a ready-made pause notice, and gives the exact command
that converts the task. Work only from that note. If the note is missing, the plugin's
hook did not run: tell the user and stop.

1. If the note says to change nothing (this session is not the lead, holds no role,
   another task was named, nothing can be migrated now, or the task is already in the
   current layout): tell the user what it says and stop.
2. Tell the user what will change, from the note: where the folder goes, or why it
   stays; which files get a new name and in which files names are replaced; that the
   engineer and QA are paused, stopped and brought back; and that no backup is kept
   once the conversion is complete. Then ask the user once, with the question tool:
   migrate now, or not. On a no, change nothing.
3. **Pause.** Send each teammate the notice the note gives for it, unchanged, to the
   address the note gives. A name the note says to stop gets no notice. Tell the user
   who was asked, then end your turn. Ask the user nothing and open no dialog while
   replies are owed: a session in a dialog receives no notices.
4. Each time a `paused` notice arrives, read the file it points at. While a teammate
   still owes its reply, tell the user in one line who has paused and who is owed. A
   teammate that does not reply is waiting in a dialog or a permission prompt; the user
   can tell you to go on without it. If the user calls the migration off instead, send
   each teammate you asked its notice again with the `ask:` line replaced by
   `ask: carry on: the migration is called off`, change nothing, and stop.
5. **Stop.** When every teammate you asked has replied, or the user says to go on:
   - On a team: stop every teammate the note lists, one `TaskStop` each, with the
     teammate's name as `task_id`.
   - In three terminals: ask the user to close the engineer's and QA's terminals, and
     to say when that is done.
6. **Convert.** Run the exact command from the note, once. Never build it yourself, and
   never move, rename or edit a task file by hand. Running this one command is the
   exception to "the lead runs no script", as the cleanup command is.
   - If it says a teammate is still on the team: wait a few seconds and run it once
     more.
   - If it says nothing was changed for another reason: tell the user why. On a team,
     bring the team back with the spawn requests it printed. Then stop.
   - If it says the task was converted but the run did not finish, or that the run
     stopped before it finished: tell the user the reason it gives and spawn nobody.
     The task files are whole. When the user says the cause is gone, run the same
     command again; it finishes what is left. Until it says done, start no step.
7. Read what it printed. The `Task folder:` line is the task folder from now on: use
   that path and no other. Read the rules and your role text again, then the task
   files.
8. **Carry on.** After `Spawn now:`, spawn each name in that line with its spawn
   request from the output, unchanged. After `Spawn nobody:`, spawn nobody. In three
   terminals, give the user the commands the output names for opening the engineer and
   QA again.
9. Tell the user in a few lines what was converted, what was left alone and why, and
   who is back.
