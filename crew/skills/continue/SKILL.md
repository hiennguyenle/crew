---
name: continue
description: End a pause (/crew:pause) in the lead's terminal, or bring a stored task back in one terminal - lists this repo's unfinished tasks, makes this session the lead of one, and spawns the engineer and QA the task still needs, who carry on from the task files.
argument-hint: [task]
disable-model-invocation: true
---

Continue a crew task. $ARGUMENTS

A note from the plugin stands above this text. It starts with `CREW CONTINUE`, or with
`Task folder:` and has a block starting `CREW CONTINUE for task`. Work only from that
note. If it is missing, the plugin's hook did not run or was cut off by its time limit (a
busy machine). Tell the user to type the same command once more, and to type
`/crew:doctor` if the note is missing again, and stop.

## The note starts with `CREW CONTINUE: the pause of task`

You already lead that task, and its pause (`/crew:pause`) is over. Take no other role and
spawn nobody for this. Send each teammate the carry-on notice the note gives, unchanged,
by the address it gives, tell the user in one line that the task goes on, and carry on
with your own next step.

## The note has no block starting `CREW TEAM MODE`

No role was taken, and you take none. Show the user what the note says: the tasks of
this repo and where each stands, or why the command was refused. If it lists more
than one unfinished task, ask the user which one they mean and tell them to type
`/crew:continue <task>`. Then stop. Create nothing, spawn nobody, and never use an
ordinary subagent in place of a role.

## The note has the `CREW TEAM MODE` block

You hold the lead role on the task the note names, as the lead of an
agent team. The task is not new: its files say where it stands.

1. Read the crew rules, `RULES.md`, all of it and its "Team mode" section last, and
   your role text, `skills/lead/SKILL.md`, at the paths the note gives.
   Wherever the role text says `$ARGUMENTS`, read the task the note names. "Team
   mode" wins wherever another text differs.
2. Read your brief, `idle/brief-lead.md` in the task folder, not the folder. Change nothing yet. `plan.md` is kept: keep its
   first three lines, write no new plan over it, and never ask again for an approval
   the files already carry (the start, a checklist verdict, the QA verdict).
3. Tell the user in two or three lines where the task stands and what happens next.
4. If the note has a line starting `ASK FIRST`, put it to the user once, and wait for
   the answer before any spawn. Without a yes, spawn nobody. If the line gives a command for a no, run it once
   on a no: it gives this session's role back. Then do nothing more as the lead and
   tell the user what it printed.
5. If the note says the task has passed, spawn nobody but a role it marks "clean-up
   not done" (for the clean-up only, "Clean up", in the rules): give the closing report if the
   user has not had it. Otherwise, with the start approved: spawn each role the note
   marks "not on the team", with its
   spawn request from the note, unchanged: it carries the model and effort the user chose. Do not
   spawn a role that is on the team. Another teammate the plan names (`engineer-ben`,
   `qa-tess`) is spawned the way the team note's last line says; of those engineers,
   spawn only the ones the note marks "work open". The spawn is that role's wake-up: it reads its
   brief and does its next step, so you send no notice after it. It has no
   memory of the earlier session; what it needs is in the files.
   The start is not approved: spawn nobody, and carry on with the plan and the user
   as your role text says.
6. Then do the step that is yours, if the files show one: a review that is waiting, a
   question in `questions-<role>.md`, a plan change whose results are in, the closing
   report.

If the note, or a note after a spawn, has a line starting `PANES:`, tell the user what
it says, once: it is how they get to watch the engineer and QA at work. Do not run the
commands in it yourself. A line starting `BOARD:` is handled the same way: it is how the
user learns of the dashboard, where they see who is working and how far the task is.

A spawn must give a teammate. If it comes back as an ordinary subagent instead (it ran
and returned a result, or the Agent tool took no name), this session cannot make a
team: stop, and tell the user to close this session, start Claude Code again and type
`/crew:continue` once more.

You are `team-lead`; the others are `engineer-alex` and `qa-quinn`, and the names the
plan gives. You never do their work: if a
role is missing or does not answer, bring it back as "Team mode" says. What the user
asks for from here on is sorted by the goal ("The goal", in the rules): a plan change,
written into `plan.md` and sent to the engineer, or a line in `later.md`; never work for
you. If the note has a line starting `FOCUS:`, the task has no goal yet: do what it says
right after step 3.
