---
name: rehire
description: The lead brings a laid-off engineer or QA of this session's crew task back - a new session that reads the handoff and carries on.
disable-model-invocation: true
---

Bring a laid-off engineer or QA of this session's crew task back. $ARGUMENTS

`/crew:layoff` closed the seat and left a line in `layoffs.md`. This command opens it
again: a new session takes the seat, reads the handoff the old one left, and carries on
from its checklist. It is typed in the lead's terminal.

A note above this text, starting `CREW REHIRE`, names the seat, the handoff file, the
exact line to write, and what brings the session in. Work only from that note. If the
note is missing, the plugin's hook did not run: tell the user and stop.

1. If the note says to change nothing (this session is not the lead, the seat is not
   laid off, nobody is, the task has passed): tell the user what it says and stop. If it
   lists several laid-off seats and none was named, ask the user which one with the
   question tool; the user then types the command with the name.
2. The user typed the command, so ask nothing more.
3. **On a team:** write the line first. Add the line the note gives to `layoffs.md`,
   with the date and time after it, and change no line that is already there. Then
   spawn the seat once, with the name, subagent_type and prompt from the note,
   unchanged. If the spawn is refused because the name is still on the team, stop that
   one first (`TaskStop`, its name as `task_id`), wait a few seconds, and spawn once.
4. **In three terminals:** if the note gives the role's address and the session list
   shows it, the role is open already: add the line the note gives to `layoffs.md` and
   send the role the notice from the note, unchanged, now. Otherwise tell the user the
   command the note names, for a new terminal, and end your turn; when the role's
   `joined` notice arrives, add the line, then send the notice, unchanged, to the
   address its line in `sessions.md` gives. Until that notice the role does nothing.
5. Tell the user in one or two lines who is back and from which step it carries on.
