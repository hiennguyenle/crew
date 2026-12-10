---
name: estimation
description: Estimate when this lead's crew task will be done - each engineer and QA estimates its open cards, the plugin checks the guesses against their measured pace, and the lead reports the total and every card.
argument-hint: [task]
disable-model-invocation: true
---

Estimate when this session's crew task will be done. $ARGUMENTS

A note from the plugin stands above this text. It starts with `CREW ESTIMATION`. Work
only from that note. If it is missing, the plugin's hook did not run: tell the user and stop.

1. If the note says there is nothing to estimate, or that this session is not the lead,
   tell the user what it says and stop.
2. Otherwise follow its steps in order: read the task files, send each teammate the
   estimate notice the note gives, unchanged, wait for their `estimate report` replies,
   then run the command it gives, once.
3. Report to the user from what the command printed: the total and the expected finish
   first, then every open card with its hours, who has it and when it is ready, then what
   the estimate does not count and what makes it unsure.
4. An estimate starts no step, changes no plan and approves nothing.
