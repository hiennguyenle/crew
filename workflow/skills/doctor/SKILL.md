---
name: doctor
description: Check what team mode (/workflow <task>) needs on this machine - settings, environment and terminal - and set up the settings after you confirm.
disable-model-invocation: true
---

Check this machine for workflow team mode. $ARGUMENTS

This command takes no role. Team mode (`/workflow <task>`) runs on Claude Code's agent
teams, which need a switch in the settings, a setting for panes, and a terminal that
can show panes. The doctor checks all of it and can add the two settings itself.

A note above this text, starting `WORKFLOW DOCTOR`, lists every check and, when
something can be set up, the exact command that does it. Work only from that note. If
the note is missing, the plugin's hook did not run: tell the user and stop.

1. Show the user the checks, one line each, in three groups: what is fine, what the
   doctor can set up (the lines marked `TO SET UP`), and what only they can do (the
   lines marked `FOR THE USER`, such as installing tmux or starting `claude` inside
   tmux). Say what each missing thing costs them: without the switch `/workflow <task>`
   refuses; without panes the engineer and QA run inside the principal's terminal.
2. If the note gives no command, stop there. Change nothing.
3. If the note gives a command: tell the user exactly which keys it adds to which
   file, and that a copy of the file as it was is kept next to it. Ask once to confirm.
4. Only after the user confirms, run the exact command from the note, once, and report
   what it printed. If it is refused or fails, do not try another way: show the user
   what it printed and the lines the note gives to add by hand, and stop.
5. After a change, tell the user to close this session and start Claude Code again,
   inside tmux for a pane per role, and then to type `/workflow <task>`. A session
   that was already running cannot make a team, even though it sees the new setting.

Never edit a settings file yourself, with any tool, and never install software: the
command from the note is the only change this skill makes. Never show the user any
other content of their settings file.
