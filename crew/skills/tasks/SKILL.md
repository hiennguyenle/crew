---
name: tasks
description: Lists every Crew task stored on this machine, grouped by repo - each with one status (planning, in progress, paused, passed, handed over, done, moved), its tool (Claude Code or Codex), whether a lead runs it now and when it last changed. Reads only; takes no role.
disable-model-invocation: true
---

List the Crew tasks stored on this machine. $ARGUMENTS

The plugin answers this command itself, without a model call: its hook ends the prompt and
shows the user the list. You read this text only when that did not happen. Either way you
take no role, read no task file, write no file, start no task and change nothing.

- **A note starting `CREW TASKS` stands above this text** (the first prompt of a copied
  session). Give the user the list under it, unchanged, in a code block, and nothing else.
- **Another note of the plugin stands above** (this session's task moved): do what that
  note says, and nothing else.
- **No note at all:** the plugin's hook did not run. Tell the user in one line that the
  plugin did not answer and to type the command again, and stop.
