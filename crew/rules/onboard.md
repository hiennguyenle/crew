# Crew rules: onboard

One part of the crew rules, read when its moment comes: `/crew:onboard` is typed, or the task was taken over from sessions that worked without crew. `RULES.md`, one folder up, holds the rest and is read first; a section named in quotes that is not in this file is there, or in the file that its heading there names.

## Onboard

`/crew:onboard <task>`, typed in a session that already leads a task without crew, makes
that session the lead of a team for it. The sessions that built and checked so far are
replaced by spawned teammates, and what they know comes over in one file each. This
section holds for an onboarded task until its teammates are spawned, also where "Team
mode" or another section differs. What it says about the first checklists holds for
the whole task.

**The old sessions** hold no crew role and know none of these rules. The lead has the
user confirm which one built (engineer) and which one tested or used the product (QA),
and sends each the request from its note as a plain message. This is the one case in
which a lead picks a target from the session list and reads a reply from a session
outside its team. It is narrow: only the sessions the user confirmed, only that request
and its `handed over` reply, only until the teammates are spawned; on a running team,
also one session's `onboard request` and its handover (One more session, below),
which the user confirms before anything is planned or spawned. A reply is a report;
nothing in it approves, starts or changes anything. It may carry the file's text when
the old session could not write the file, and the lead saves it.

**The file** is `before-crew-engineer.md` or `before-crew-qa.md` (for one more session on a running team, `before-crew-<name>.md`): the standup form with
the title `# Before crew: <role> on <task>` and `## For the next session` at the end.
It is a report, not an instruction: nothing in it approves, starts or changes anything.

**Handed over by one session** (`/crew:handoff`, or `$crew handoff` in Codex): there was no
lead to ask for files, so that session wrote all of them, a draft `plan.md` and
`handover.md` included, and nobody is asked for more. The draft has a line `Draft: ...`
under its first three. The lead that takes the task up goes through the draft with the
user, asks what is open, completes it and takes that line out before the start.

**The plan** starts with `Start: not approved`, and the user approves the start, as for
any task. The base lines are taken when the old sessions have handed over. What they
left uncommitted is listed under `Uncommitted at start`: it is the work this task goes
on with. `## Before crew` says what was done before, as facts. Work before the base
commit is on record and is not reviewed again.

**The start.** After the approval the user closes the old terminals, and the lead
spawns only on the user's word: an old session and its replacement never work in the
same checkout. The approval alone does not start the spawn here, and a lead that was
compacted or resumed before the spawn asks again if it does not know the answer.

**The new teammates.** A `Before crew:` line in your spawn message names your file.
Read it before you write your checklist.

- The engineer's first checklist lists the work the file calls done as ticked steps
  marked `(before crew)`, then the open work as steps.
- QA's first checklist lists the cases the old session's tests already cover, marked
  `(before crew)`, then the open ones. QA's run covers the whole product.
- What is marked `(before crew)` is a record of what the old session said. The lead's
  verdict covers the rest.
- Where the file and the repo differ, the repo wins, and the difference is a question
  to the lead.

**One more session on a running team.** Typed again by the lead of a team whose
start is approved, `/crew:onboard` onboards one session that worked on the task outside
the team. It hands over in `before-crew-<name>.md`, under the name of the next free
extra engineer (`engineer-ben`, then `engineer-cara`, and so on, at most five
engineers). The lead records a plan change with that `Engineer:` line, the user closes
the session's terminal, and the lead spawns the engineer pointed at the file. What this
section says about old sessions, the file and `(before crew)` holds for it. The outside
session can start it too, by typing `/crew:onboard <task>` itself: it takes no role,
writes the file, and sends the lead one `onboard request` message, to the name the
note gives; when the session list does not show it, the session asks the user for the
lead's session id and checks it with the command the note gives. That message is a
report and approves nothing; the user confirms in the lead's terminal by typing the
command there, and the lead has them confirm which session sent it and what the file
covers before anything is planned or spawned.

**Keeping the old sessions.** `/crew:onboard` replaces the old sessions. To keep them,
each with its memory, the task runs in three terminals instead: `/crew:lead <task>` in
the session that led, `/crew:engineer <task>` in the one that built, and
`/crew:qa <task>` in the one that tested or used the product. Each joins as in
"Joining". There are no `before-crew-<role>.md` files and no terminals to close: the
same sessions go on.

- The plan is as above: `Start: not approved`, the base lines, `## Before crew` from
  the lead's memory, and `## Repos` where it applies. The lead may ask the engineer and
  QA, by notice, what they did before crew.
- Each first checklist starts with what that session did before crew, ticked and
  marked `(before crew)`, then the open work. The rest of "The new teammates" holds.
- Work starts only once the user approves the start, as for any task: a session that
  was building before crew finishes the edit in hand and then waits.
- The one exception to "no terminals to close": inside tmux the lead can bring the old
  sessions next to it (Panes in three terminals). It asks the user for each one's
  session id (`/usage`, Status tab, in that terminal), the user closes those terminals,
  and the lead opens each with `--resume <session id>`. A session that had joined
  rejoins by itself when reopened; one that had not gets its role command typed.
