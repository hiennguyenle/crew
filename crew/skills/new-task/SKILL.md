---
name: new-task
description: Open the next task in this lead's session once its task is closed - the conversation and what was learned stay, the new task gets its own name, plan, approval and team.
argument-hint: "[task, or your request]"
disable-model-invocation: true
---

Open a new crew task in this session. $ARGUMENTS

A note from the plugin stands above this text. Work only from that note. If it is
missing, the plugin's hook did not run: tell the user and stop.

1. If the note starts with `CREW NEW TASK:` and tells you to do nothing, to close the
   task first, or to stop teammates first, do exactly that and tell the user what it
   says. No new task is open, and this session still leads its task.
2. Otherwise the note has a `Task folder:` line, a `CREW NEW TASK:` line and a
   `CREW TEAM MODE` block: this session now leads the new task. Its folder and spawn
   requests are the ones in this note; those of the old task no longer apply.
3. Nobody is on the team now: the plugin opens a new task only after every engineer and
   QA of the old one is stopped.
4. Keep what this conversation taught you about the code and the user as background.
   If the note says that the Later list came along, it is `later.md` in the new folder:
   show it, and take out what the new task does. Carry nothing else over: the old plan, its approvals, its checklists and its
   `qa-report.md` belong to the closed task. Never write to its folder.
5. If the note has a `TASK NAME:` line, the task runs under a working name: follow that
   line (the user confirms the name before the start).
6. Lead the new task from the beginning, as the rules and your role text say (the same
   files as before; read them again only if you no longer have them): requirements with
   the user through the brainstorming skill, with a page at each confirmation (the note's
   `REQUIREMENTS:` line), `plan.md`
   beginning with `Start: not approved`, then the teammates' model and effort (suggest what
   the last task used if it fits) and the start approval, then the spawns.
   A small job gets its one line first: if the request is one small change with nothing
   to decide (a typo, a rename, a one-line fix), tell the user that a plain session is
   quicker, and that the way there is `/crew:cleanup <task>` (the name of the folder in
   the note's `Task folder:` line), then `/clear`. Say it as the first line of the text
   directly above your first question to them, not in a note between tool calls. Say it
   once, and do not wait for an answer to it.

Tell the user in one line which task is closed and which is open, then begin.
