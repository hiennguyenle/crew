# Crew rules: pause

One part of the crew rules, read when its moment comes: a command that pauses the task is typed, or a `pause` notice arrives. `RULES.md`, one folder up, holds the rest and is read first; a section named in quotes that is not in this file is there, or in the file that its heading there names.

## Pause

A task is paused by these commands, all typed in the lead's terminal:

- **`/crew:pause`**, typed in the lead's terminal: the user wants everything to stop for
  a while. The plugin writes `paused.md` in the task folder. Until `/crew:continue` in
  that terminal, the plugin holds everyone: the lead spawns nobody and sends only pause
  and carry-on notices, and an engineer or QA runs no shell command and edits neither a
  file outside the task folder nor a workspace's code inside it. A job that already runs
  finishes by itself. The lead starts
  no step, writes no plan change and approves nothing; it answers the user and reads.
  `/crew:continue` in that terminal removes `paused.md` and the lead sends every role
  `ask: carry on: ...`. `/crew:continue` in another session, which takes the task over,
  removes it too; the roles it spawns start from their standup files.
- **`/crew:doctor`**, typed in the lead's terminal, brings a task from an older crew
  version to the current layout. Before the task files are converted, every engineer and
  QA is paused and closed; afterwards the lead spawns them again, or the user reopens
  them.
- **`/crew:restart`, `/crew:teleport`, `/crew:migrate` and `/crew:handoff`** pause the task
  first, in the same way, and then stop the teammates. Their note gives each step.

The lead sends each role one notice with `file: <that role's standup file>` and
`ask: pause: ...`. When it arrives and passes the checks of every notice:

1. Finish the edit in hand. Start no new step. Revert nothing. A job that already runs
   (a build, a flash, a soak) is left to finish.
2. Tick the steps that are done in your checklist, and nothing that is not.
3. Write the file the notice names, in the standup form ("Standup"). Under
   `## In progress` say exactly where you stopped and which files hold unfinished
   changes. If the notice or `paused.md` asks for `## For the next session` as well,
   the task is being handed over and you are not coming back: write there what the one
   who takes your place needs and your files do not say.
4. Reply to the lead with one notice: `file:` the same file, and
   `ask: paused: <one line: where you stopped>`.
5. Do nothing more, whatever arrives, until you are stopped or a notice from the lead
   says `ask: carry on`. One exception: a second pause notice that asks for
   `## For the next session` (the task is handed over after all) is answered as above.
   On `carry on` read that file and your brief again and carry on where
   you stopped. After the doctor's pause, when your session is opened again, or a new
   one is opened in your place, the pause is over (while `paused.md` exists it is not:
   wait for `carry on`): read the rules and your brief again, and carry on
   from your checklist and that file.

A `paused` notice is never answered.

## The standup form

The file that a pause notice names is written in this form ("Standup", in `standup.md` beside this file, has the rest):

```
# Standup: <role> on <task>
Time: <date and time>

## Done
## In progress
## Pending
## Waiting on
```

Report your own work only, one line per item, and write `none` under an empty heading.
Take it from the task files and the repo as they are now, not from memory. Under
`## Waiting on`, name the role or the user.
