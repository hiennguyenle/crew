---
name: report
description: Write one HTML page for this session's crew task - the plan, each change with its steps, reviews, QA results and questions - to read in a browser. Reads only; writes report.html in the task folder.
disable-model-invocation: true
---

Write the report page of this session's crew task. $ARGUMENTS

This command takes no role. The plugin's hook writes `report.html` in the task folder
before you see this text, and a note above it says where the page is and how to copy
it, or why there is no page.

Pass that note's lines on to the user unchanged. Write no file, send no notice, read no
task file and start nothing. If the note is missing, the plugin's hook did not run: tell
the user and stop.
