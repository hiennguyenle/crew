---
name: visualize
description: The office - a page that shows this session's crew task as a small pixel-art office, live - who is typing, who waits, where each card of the plan lies, who asked a question. Gives the link to open in the browser. Reads only; asks no teammate.
disable-model-invocation: true
---

Give the user the link of the office page of this session's crew task. $ARGUMENTS

The plugin's hook has already done everything the page needs. A note above this text,
starting `CREW OFFICE`, names the task and gives, under `Office page:`, the link
(`office http://localhost:<port>/office?k=<key>`) and how to open it. Work only from
that note. If the note is missing, the plugin's hook did not run: tell the user and stop.

You write no file, send no notice, start no step and approve nothing. No teammate is asked.

1. If the note says there is nothing to show (this session is not the lead, holds no role,
   another task was named, the task has no `plan.md` yet, `CREW_REPORT=file` is set, or no
   page server could be started), tell the user what it says and stop.
2. Give the lines under `Office page:` unchanged. The link opens in the browser as it is:
   give it whole, key included.
3. Then one line: the page shows the team as a pixel office that follows the task live,
   and its `Status` button leads to the report page.

The answer has this form:

````
office http://localhost:8765/office?k=3f9c1a0b7d2e4f6a8b9c0d1e2f3a4b5c
Open the link in the browser; the page reloads by itself when a task file changes. From another machine, forward the port first (ssh -L 8765:127.0.0.1:8765 builder-105; an editor's port forwarding, like VS Code Remote's, does it by itself).

The page shows the team as a pixel office that follows the task live; its Status button leads to the report page.
````
