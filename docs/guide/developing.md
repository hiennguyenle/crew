# Developing the plugin

For changes to Crew itself. Back to the [README](../../README.md).

## The files

```
crew/
  .claude-plugin/plugin.json        the manifest for Claude Code
  .codex-plugin/plugin.json         the manifest for Codex
  RULES.md                          the shared rules, read by every role
  rules/                            the parts of the rules that are read when their moment comes
  agents/                           the engineer and QA that a team's lead spawns
  pages/align.html                  the layout of the lead's alignment pages
  skills/<role>/SKILL.md            the three role texts
  hooks/hooks.json                  wires the hook to Claude Code's events
  hooks/role-hook.js                records the role, names the session, creates the
                                    task folder, restores the role, guards messages
  hooks/start.js                    the start: the lead's question, and the approval the plugin writes
  hooks/mates.js                    whose call it is: which teammate of which task a session is
  hooks/area.js                     the work area: builds, workspaces and scratch of a task
  hooks/pages.js                    the alignment pages: whether one was shown, and the end of their server
  hooks/doctor.js                   /crew:doctor: what team mode needs on this machine
  hooks/panes.js                    shows the engineer and QA when the lead runs outside tmux
  hooks/cleanup.js                  lists and deletes a task's stored files
  hooks/handover.js                 hands a task over (/crew:handoff) and moves it between Claude Code and Codex (/crew:migrate)
  hooks/migrate.js                  converts a task from an older version to the current layout
  hooks/continue.js                 finds the task to continue and says where it stands
  hooks/exit.js                     the line at exit: how to bring the crew back
  hooks/status.js                   the progress board, the status-bar line, and the note for status
  hooks/brief.js                    the brief: one page per role in place of the task folder
  hooks/goal.js                     the goal, the finish line, the Later list and the progress block
  hooks/activity.js                 what a teammate does now, read from its transcript, for the board
  hooks/pause.js                    /crew:pause: paused.md, the notices, what the hook holds
  hooks/teleport.js                 /crew:teleport: the move to another host over ssh
  hooks/restart.js                  /crew:restart: the lead relaunched for an update
  hooks/name.js                     the task's name, confirmed by the user before the start
  hooks/estimate.js                 /crew:estimation: the measured pace, the schedule, estimate.md
  hooks/report.js                   the dashboard: its data, the page, report.html
  hooks/dashboard.client.js         the dashboard's script in the browser
  hooks/dashboard.css               its look, light and dark
  hooks/office.js                   /crew:visualize: the office's scene, its page, the note
  hooks/tasks.js                    /crew:tasks: every task on this machine, with a status each
  hooks/office.client.js            the office in the browser: the room, the crew, what moves
  hooks/office.css                  the frame around it and its motions
  hooks/seat.js                     a three-terminal lead's panes in tmux: open, peek, type
  hooks/onboard.js                  finds a running team lead's name for an outside session (/crew:onboard)
  skills/continue/SKILL.md          the continue command
  skills/cleanup/SKILL.md           the cleanup command
  skills/standup/SKILL.md           the standup command
  skills/status/SKILL.md            the status command
  skills/visualize/SKILL.md         the visualize command
  skills/tasks/SKILL.md             the tasks command
  skills/onboard/SKILL.md           the onboard command
  skills/doctor/SKILL.md            the doctor command
  skills/estimation/SKILL.md        the estimation command
  skills/handoff/SKILL.md           the handoff command
  skills/migrate/SKILL.md           the migrate command
  skills/pause/SKILL.md             the pause command
  skills/restart/SKILL.md           the restart command
  skills/teleport/SKILL.md          the teleport command
  skills/new-task/SKILL.md          the new-task command
  hooks/*.test.js                   the tests, one file for each part
  hooks/test-tmp.js                 one temporary folder per test file, removed at its end
  hooks/test-docs.js                the README and the guide as one text, for the tests
  codex/hook.js                     Crew in Codex: every `$crew` command and hook event
  codex/hooks.json                  wires it to Codex's events
  codex/guards.js                   what a Codex lead or worker may do
  codex/store.js                    the tasks and session records of Codex, and their lock
  codex/confirmation.js             the questions in Codex's own picker
  codex/transfer.js                 the move of a Codex task to another machine
  codex/skills/crew/SKILL.md        the one skill of Codex
```

How the design was reached and what was tested live is in `docs/`.

## Run the tests

```bash
node --test crew/hooks/*.test.js crew/codex/*.test.js
claude plugin validate .
claude plugin validate crew
```

## Try a change without installing anything

```bash
claude --plugin-dir /path/to/this/repo/crew
```

You can also add your clone as the marketplace
(`claude plugin marketplace add /path/to/this/repo`). Claude Code then runs the plugin
live from that folder, so whatever is checked out there is what every session runs:
keep `main` checked out with a clean working tree, and edit on a branch only while no
role session is running. A marketplace name can be added once, so use either the
clone or the GitHub source for `hien-tools`, not both.

## Change the docs

The README is the short way in; each page of `docs/guide/` has one subject. A new page
needs a row in the README's guide table, and a new command a row in its command table.
The tests check that, every link and every anchor, and that the file list above is
complete. Many tests look for a sentence in the README and the guide as one text, so a
section can move to another page without a change to them.

## Release a change

1. Set `version` in `crew/.claude-plugin/plugin.json` and in `crew/.codex-plugin/plugin.json`.
   The tests name the version too.
2. Merge to `main`.
3. Create the release on GitHub, with what changed for the user:

   ```bash
   gh release create v2.5.0 --target main --title "Crew 2.5.0: <what it brings>" --notes-file notes.md
   ```

4. Run the two update commands from [Install](install.md#install) on each machine.
