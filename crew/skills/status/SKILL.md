---
name: status
description: Where this session's crew task stands - the report page (a live link to open in the browser, or report.html), the progress block (goal, done, left, now, next, later) and who waits. Reads only; asks no teammate.
disable-model-invocation: true
---

Say where this session's crew task stands. $ARGUMENTS

The plugin answers this command itself, without a model call: its hook ends the prompt and
shows the user the report page, the progress block and who waits. You read this text only
when that did not happen. Either way you write no file, send no notice, start no step and
approve nothing, and no teammate is asked; `/crew:standup` is the command for that.

- **A note starting `CREW STATUS` stands above this text** (the first prompt of a copied
  session). Work only from that note. If it says to report nothing, or that there is no
  `plan.md` yet, tell the user what it says in one line and stop. Otherwise give the lines
  under `Report page:` first, unchanged: a link opens in the browser as it is, key
  included. Then the block under `Progress:`, unchanged, in a code block. Then one line,
  **Blocking**: whoever the note says waits for whom, with the open change if there is
  one, or that nothing waits.
- **Another note of the plugin stands above** (this session is a teammate's, or the task
  moved): do what that note says, and nothing else.
- **No note at all:** the plugin's hook did not run. Tell the user in one line that the
  plugin did not answer and to type the command again, and stop.
