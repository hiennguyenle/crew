---
name: teleport
description: Move this lead's crew task to another host over ssh - pauses the team, pushes the work on a wip branch, copies the task folder, and starts the lead there in tmux.
argument-hint: [ssh host] [repo path on the host]
disable-model-invocation: true
---

Teleport this session's crew task to another host. $ARGUMENTS

A note from the plugin stands above this text. It starts with `CREW TELEPORT`. Work only
from that note. If it is missing, the plugin's hook did not run: tell the user and stop.

1. If the note says there is nothing to teleport, or that this session is not the lead,
   tell the user what it says and stop.
2. The task is paused now. Send each teammate the pause notice the note gives,
   unchanged, by the address it gives, and wait for the `paused` replies, as the note says.
3. If the note has no host, ask the user for the ssh host name with AskUserQuestion.
4. Run the command the note gives, once, with the Bash tool (timeout 10 minutes), and
   show the user what it prints.
5. Last line `TELEPORTED:` - do what the note says for that case: stop the teammates and
   give the user the attach line. You hold no task any more.
6. Last line `FAILED:` - tell the user why and the fix it gives. The task stays paused
   here; after the fix the user types `/crew:teleport` again, or `/crew:continue` to go on here.
