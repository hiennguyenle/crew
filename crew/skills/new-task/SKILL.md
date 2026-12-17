---
name: new-task
description: Open the next task in this lead's session once its task is closed - the conversation and what was learned stay, the new task gets its own name, plan, approval and team.
argument-hint: "[task, or your request]"
disable-model-invocation: true
---

Open a new crew task in this session. $ARGUMENTS

A note from the plugin stands above this text. Work only from that note. If it is
missing, the plugin's hook did not run: tell the user and stop.

1. If the note starts with `CREW NEW TASK:` and tells you to do nothing, or to close
   the task first, do exactly that and tell the user what it says. No new task is open.
2. Otherwise the note starts with `Task folder:`, has a `CREW NEW TASK:` line and a
   `CREW TEAM MODE` block: this session now leads the new task. Its folder and spawn
   requests are the ones in this note; those of the old task no longer apply.
3. If the `CREW NEW TASK:` line names teammates still on the team, stop each one first
   (`TaskStop`, its name as `task_id`).
4. Keep what this conversation taught you about the code and the user as background.
   Carry nothing else over: the old plan, its approvals, its checklists and its
   `qa-report.md` belong to the closed task. Never write to its folder.
5. If the note has a `TASK NAME:` line, the task runs under a working name: follow that
   line (the user confirms the name before the start).
6. Lead the new task from the beginning, as the rules and your role text say (the same
   files as before; read them again only if you no longer have them): requirements with
   the user, `plan.md` beginning with `Start: not approved`, then the start approval,
   then the spawns.

Tell the user in one line which task is closed and which is open, then begin.
