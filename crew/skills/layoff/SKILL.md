---
name: layoff
description: The lead closes one engineer or QA of this session's crew task on purpose - the teammate writes a handoff, and its session is stopped until the user has it rehired.
disable-model-invocation: true
---

Lay off one engineer or QA of this session's crew task. $ARGUMENTS

A layoff closes one teammate on purpose: to free the machine while it has nothing to do,
because the task no longer needs it, or because its session works badly. The teammate
writes down where its work stands, and its session is closed. Its unfinished steps wait
for the seat: nobody else does them, and nothing brings the seat back until the user
types `/crew:rehire <name>`. This command is typed in the lead's terminal.

A note above this text, starting `CREW LAYOFF`, names the seat and gives a ready-made
notice, the exact line to write, and how to close the session. Work only from that
note. If the note is missing, the plugin's hook did not run: tell the user and stop.

1. If the note says to change nothing (this session is not the lead, the name is no
   seat of the task, the seat is laid off already, the task has passed): tell the user
   what it says and stop. If it says no seat was named, show the user the seats it lists
   and ask which one with the question tool; the user then types the command with the
   name.
2. The user named the seat, so ask nothing more: typing the command is the instruction.
3. **Ask for the handoff.** If the note gives a notice, send it, unchanged, to the
   address the note gives. Tell the user in one line, then end your turn. Open no dialog
   while the reply is owed: a session in a dialog receives no notices.
4. When the `handed over` notice arrives, read the file it points at. A teammate that
   does not reply is stuck or waiting in a dialog: tell the user, and go on without the
   handoff only when the user says so.
5. **Write the line.** Add the line the note gives to `layoffs.md` in the task folder,
   exactly as given, with the date and time after it. If the note gives a second line
   for going on without a new handoff and that is what happened, write that one. Write nothing else in that file and change no line
   that is already there. This comes before the stop: from this line on, nothing spawns
   the seat again.
6. **Close it.** On a team: one `TaskStop`, with the teammate's name as `task_id`. In
   three terminals: ask the user to close that role's terminal. A seat the note says is
   not open is only written down.
7. Tell the user in a few lines: who was laid off; where it stopped, from the handoff,
   or that it left none and its checklist shows what was ticked; which steps now wait
   for the seat; and that `/crew:rehire <name>` brings it back.

From then on:

- You never spawn a laid-off seat and never do its steps, and you give them to nobody
  else. Moving work to another engineer is a plan change, and the user asks for it.
- When the next step in the flow belongs to a laid-off seat, tell the user once that
  the task waits for that seat, and name `/crew:rehire <name>`. Answer a teammate that
  reports it cannot reach the seat with the same.
- The other teammates carry on with their own steps.
