---
name: pause
description: Pause this lead's crew task - every engineer and QA stops where it is and waits, and the plugin holds everyone, until /crew:continue in this terminal.
argument-hint: [task]
disable-model-invocation: true
---

Pause this session's crew task. $ARGUMENTS

A note from the plugin stands above this text. It starts with `CREW PAUSE`. Work only
from that note. If it is missing, the plugin's hook did not run: tell the user and stop.

1. If the note says there is nothing to pause, or that this session is not the lead of
   the task, tell the user what it says and stop.
2. Otherwise the task is paused now. Send each teammate the notice the note gives,
   unchanged, by the address the note gives. Send nothing else.
3. Wait for each one's `paused` reply. Then tell the user who is paused and, from each
   reply, where it stopped. A teammate that has not replied is still held by the
   plugin: say so.
4. Until the user types `/crew:continue` here, start no step, write no plan change,
   approve nothing and spawn nobody. Answer the user and read files only. The plugin
   refuses your spawns and every notice but pause and carry on, and the engineers' and
   QA's shell commands and edits outside the task folder and of a workspace's code
   inside it. A job that already runs
   finishes by itself.
