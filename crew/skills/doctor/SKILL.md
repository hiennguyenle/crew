---
name: doctor
description: Check that everything is current for crew - this machine for team mode (settings, environment, terminal) and, in the lead's terminal, the task's layout - and convert or set up what is old after you confirm, until it says PASSED.
disable-model-invocation: true
---

Check this machine and, in the lead's terminal, this session's crew task. $ARGUMENTS

This command takes no role.
- **The machine.** Team mode (`/crew <task>`) runs on Claude Code's agent teams, which
  need a switch in the settings, a setting for panes, and a terminal that can show
  panes. The doctor can add the two settings itself.
- **The task.** In the lead's terminal the doctor also checks the task. A task started
  on an older crew version may have its folder in the old place, carry names the
  rules no longer use, or have a team that still reads everything in it instead of a
  short brief. The doctor converts it while it is running: the engineer and QA
  are paused and stopped, the plugin's script converts the files, and the team comes
  back on the new layout.

A note above this text, starting `CREW DOCTOR`, lists every check. Where something can
be set up or converted, it gives the exact command. Its last line says `PASSED` or
`NOT PASSED`. Work only from that note. If the note is missing, the plugin's hook did
not run: tell the user and stop.

1. **Show the checks** to the user, one line each, in four groups:
   - what is fine;
   - what the doctor can set up (the lines marked `TO SET UP`);
   - the task, if the note has a `Task` line: `current`, `TO CONVERT`, or `FOR THE USER`;
   - what only the user can do (the lines marked `FOR THE USER`, such as starting
     Claude Code again after the switch was added);
   - advice (the lines marked `ADVICE`, such as running `claude` inside tmux for a
     pane per role): team mode works without it, and it does not stop `PASSED`.

   Say what each missing thing costs: without the switch `/crew <task>` refuses, and
   without panes the engineer and QA run inside the lead's terminal. If the last line
   says `PASSED`, say so and stop. Change nothing.
2. **The task comes first**, when its line says `TO CONVERT`.
   1. Tell the user what will change, from the note:
      - where the folder goes, or why it stays;
      - which files get a new name, and in which files names are replaced;
      - from a `Notes:` line: how large the folder is and how little each role reads of
        it from now on; the notes themselves stay as they are;
      - that links in the folder are copied as the same links;
      - that the engineer and QA are paused, stopped and brought back;
      - that no backup is kept once the conversion is complete.

      Then ask the user once, with the question tool: convert now, or not. On a no,
      change nothing in the task and go on to step 3.
   2. **Pause.** Send each teammate the notice the note gives for it, unchanged, to the
      address the note gives. A name the note says to stop gets no notice. Tell the
      user who was asked, then end your turn. Ask the user nothing and open no dialog
      while replies are owed: a session in a dialog receives no notices.
   3. Each time a `paused` notice arrives, read the file it points at.
      - While a teammate still owes its reply, tell the user in one line who has paused
        and who is owed.
      - A teammate that does not reply is waiting in a dialog or a permission prompt;
        the user can tell you to go on without it.
      - If the user calls the conversion off instead, send each teammate you asked its
        notice again with the `ask:` line replaced by
        `ask: carry on: the migration is called off`, change nothing, and go on to
        step 3.
   4. **Stop.** When every teammate you asked has replied, or the user says to go on:
      - On a team: stop every teammate the note lists, one `TaskStop` each, with the
        teammate's name as `task_id`.
      - In three terminals: ask the user to close the engineer's and QA's terminals,
        and to say when that is done.
   5. **Convert.** Run the exact command from the note (the `migrate.js` one), once.
      Never build it yourself, and never move, rename or edit a task file by hand. Running this one
      command is the exception to "the lead runs no script", as the cleanup command is.
      - If it says a teammate is still on the team: wait a few seconds and run it once
        more.
      - If it says nothing was changed for another reason: tell the user why. On a
        team, bring the team back with the spawn requests it printed. Then go on to
        step 3.
      - If it says the task was converted but the run did not finish, or that the run
        stopped before it finished: tell the user the reason it gives and spawn nobody.
        The task files are whole. When the user says the cause is gone, run the same
        command again; it finishes what is left. Until it says done, start no step.
   6. Read what it printed. The `Task folder:` line is the task folder from now on: use
      that path and no other. Read the rules and your role text again, then your
      brief (`idle/brief-<role>.md` in it).
   7. **Carry on.** After `Spawn now:`, spawn each name in that line with its spawn
      request from the output, unchanged. After `Spawn nobody:`, spawn nobody. In three
      terminals, give the user the commands the output names for opening the engineer
      and QA again.
3. **The settings come last**, because a settings change needs a new session.
   1. If the note gives a `--fix` command, tell the user exactly which keys it adds to
      which file, and that a copy of the file as it was is kept next to it. Ask once to
      confirm.
   2. Only after the user confirms, run that exact command, once, and report what it
      printed. If it is refused or fails, do not try another way: show the user what it
      printed and the lines the note gives to add by hand.
4. **Then:**
   - Tell the user in a few lines what was converted and set up, what was left alone
     and why, and who is back.
   - After a settings change, tell the user to close this session and to
     start Claude Code again, inside tmux for a pane per role. A session that was already running cannot
     make a team, even though it sees the new setting.
   - Unless the last line said `PASSED`, tell the user to type `/crew:doctor` again
     until it does.

Never edit a settings file yourself, with any tool, and never install software. The
`--fix` command and the `migrate.js` command from the note are the only changes this
skill makes. Never show the user any other content of their settings file.
