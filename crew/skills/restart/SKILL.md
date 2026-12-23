---
name: restart
description: Relaunch this lead's crew task so a Claude Code update takes effect - pauses the team, stops the teammates, and starts a fresh lead with /crew:continue in this same terminal (by itself in tmux and cmux).
argument-hint: ""
disable-model-invocation: true
---

Restart this session's crew task. $ARGUMENTS

A note from the plugin stands above this text. It starts with `CREW RESTART`. Work only
from that note. If it is missing, the plugin's hook did not run: tell the user and stop.

1. If the note says there is nothing to restart, that this session is not the lead, or
   that the task runs in three terminals, tell the user what it says and stop.
2. The task is paused now. Send each teammate the pause notice the note gives,
   unchanged, by the address it gives, and wait for the `paused` replies, as the note says.
3. Stop each teammate (`TaskStop`, its name as `task_id`).
4. As your last tool call, run the command the note gives, once, with the Bash tool.
5. `RESTARTING:` - tell the user in one line that this terminal restarts by itself in a
   few seconds with the new version, which options it keeps (and any it does not), and the
   line to type if nothing starts. Do nothing more: the new lead takes the task over.
6. `MANUAL:` - you no longer lead the task. Give the user its two steps exactly.
7. `FAILED:` - tell the user why. The task stays paused; `/crew:continue` goes on here.
