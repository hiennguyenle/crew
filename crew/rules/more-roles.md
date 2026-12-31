# Crew rules: more than one engineer or QA

One part of the crew rules, read when its moment comes: the lead plans more than one engineer or a second QA, or the plan of your task names one. `RULES.md`, one folder up, holds the rest and is read first; a section named in quotes that is not in this file is there, or in the file that its heading there names.

## More than one engineer or QA

Team mode only. Every teammate has a fixed name. A team has `engineer-alex` and
`qa-quinn`, and up to four more engineers, `engineer-ben`, `engineer-cara`,
`engineer-dan` and `engineer-emma`, and a second QA, `qa-tess`: at most 5 engineers
and 2 QA. Beyond the first pair a teammate exists only when `plan.md` names it.
Everything above holds for it; for a task whose plan names one, this section wins
where another differs. A plan that names none is worked exactly as the sections above
say.

**Your name and your files.** Your spawn message has the line
`Name on the team: <name>`. That is your name: never assume another.
`engineer-alex` and `qa-quinn` keep the plain files; every other teammate's files carry
its name. Wherever these rules or a role text name a file of your role, read your own:

| Teammate | Files |
|---|---|
| `engineer-alex` | `impl-checklist.md`, `questions-engineer.md`, `standup-engineer.md` |
| another engineer, such as `engineer-ben` | `impl-checklist-engineer-ben.md`, `questions-engineer-ben.md`, `standup-engineer-ben.md` |
| `qa-quinn` | `test-checklist.md`, `qa-report.md`, `questions-qa.md`, `standup-qa.md` |
| `qa-tess` | `test-checklist-qa-tess.md`, `questions-qa-tess.md`, `standup-qa-tess.md` |

**Parts.** When the lead plans more than one engineer, `plan.md` has one section
per part, below its first three lines:

```
## Part <n>: <title>
Engineer: <name>
QA: <name>
Files: <the files and folders this part may change>
<what is built and how it is checked>
```

One engineer per part. An engineer may own several parts and does them in order.
Parts of different engineers never share a file and never need each other's result:
a part that needs another part's result has the same engineer. So no engineer waits
for another, and `## Implementation done` in a checklist covers all parts of its
engineer. The `Engineer:` and `QA:` lines are the team: the plugin refuses to spawn a
teammate beyond the first pair that no such line names.

**Sizing the team** is the lead's, while it plans:

1. Split the work along file boundaries into parts.
2. Count the parts that can go at the same time: no shared file, neither needs the
   other's result, and nothing shared that only one can use (a device, a port, a
   build folder). Parts that fail this go to one engineer, one after the other.
3. Engineers: that count, at most 5. A part too small to be worth a session that must
   first read everything is merged into a neighbour. In doubt, fewer.
4. QA: one. A second only with three or more engineers and test work that splits by
   part.
5. The lead decides the number: it does not ask the user how many engineers to
   use. When it asks for the start, it tells the user the split: who builds what, who
   tests what, and why this many. Approving the start approves the team, and the
   user can ask for more or fewer.

**Spawning.** After the start the lead spawns every name the parts carry. Each
gets the request of its role from the team note, under its own name and with that name
in the prompt line `Name on the team: <name>`.

**What differs in the flow.**

- Each engineer runs the flow on its own checklist: steps, review, `Verdict: approved`,
  build, `## Implementation done`.
- An engineer changes only the files its parts and changes list, `engineer-alex` included.
  An edit it needs elsewhere is a question to the lead, who gives it to the
  owner or moves the file.
- The other engineers' unfinished edits are in the tree. A build or run that fails in
  a file that is not yours is not yours to fix: tell `team-lead`.
- A QA writes cases for the parts that name it, finishes its checklist once the
  checklists of those parts' engineers are approved, and asks each of them for gaps.
- Only `qa-quinn` runs, and only when the tree is at rest: the checklist of every engineer
  that owns a part carries `## Implementation done`, and every plan change whose
  steps are approved carries its done marker. An engineer that finishes notifies
  `qa-quinn` and the QA of its part; `qa-quinn` opens its brief and waits while
  another engineer is still open.
- `qa-tess` writes its cases and, after its checklist is approved, its test code. When
  the tests are in the repo it appends `## Tests written` to its checklist (for a plan
  change: `## Change <n> tests written`) and notifies `qa-quinn`; like a "done" or a pass, that
  line waits until its part of the work area is cleaned up ("Clean up"). It builds and runs nothing
  and writes no report. `qa-quinn` waits for that line too, then runs its own tests,
  `qa-tess`'s and the repo's existing tests, and writes the one `qa-report.md`.
- A failed run goes from `qa-quinn` to the engineer whose part failed; when `qa-quinn` cannot
  tell, to `team-lead`. A test the engineer disputes goes to the QA that wrote it,
  under `## Disputed tests` in that QA's checklist.
- The task has passed as always: `qa-report.md` says `Verdict: pass` and no plan
  change is open.

**Plan changes** name who does them:

```
## Change <n> (user, <date>): <title>
Engineer: <name>
QA: <name> | not needed (<why>)
Files: <the files and folders this change may touch>
For: <number of the Done when item> | fix of <what this task built>
<what is wanted, what is in and out of scope, how it is checked>
```

The `Files:` line is the change's boundary, as a part's is: with more than one
engineer on the team a change always has one, and it shares no file with work another
engineer still has open. Without an `Engineer:` line the change is `engineer-alex`'s, and
`QA: needed` means `qa-quinn`.
The engineer writes its steps and `## Change <n> done` in its own checklist; the named
QA writes its cases in its own checklist; `qa-quinn` runs and writes `Change <n>: pass`. The
notice goes to the named engineer and QA, and to `qa-quinn` when the change's QA is `qa-tess`.

**Wait, or a new engineer.** For each plan change the lead decides who takes it,
in the "Clear it" step, from the task files and never from a teammate's idle wake-up.
An engineer is busy while it owns a part and its checklist lacks
`## Implementation done`, or a change it owns lacks its done marker. Several requests
in one message are decided one after the other: an engineer that was just given a
change is busy for the next.

1. The change touches files of work an engineer still has open, or needs that work's
   result: it goes to that engineer and waits its turn.
2. Otherwise an engineer that is not busy takes it, by preference the one whose files
   are nearest.
3. Otherwise every engineer is busy and the change is independent: a new engineer, if
   there are fewer than five and the change is worth a session that must first read
   everything. A small change waits for the engineer that will be free first.
4. With five engineers it waits.

The lead tells the user the decision and its reason in one line, with what it
writes down ("goes to a new engineer-ben: engineer-alex is in part 1, no shared files"). It
does not ask first; the user can overrule it. Then it records the change, spawns the
new engineer if there is one, and sends the notice. An engineer that owns only changes
has a checklist that holds only those, and never writes `## Implementation done`.

**Addresses.** `team-lead`, and the names on the team. The header of a notice keeps
the roles (`from=engineer to=qa`); the address is the name (`qa-tess`). Engineers send
no notice to each other: what crosses two engineers goes to `team-lead`. The two QA
may notify each other. The standup asks every teammate on the team, each with its own
standup file.

**Coming back.** `/crew:continue` reads the team from `plan.md`. Of the engineers
beyond `engineer-alex` it brings back only those with open work. To finish such a task
in three terminals, the lead first gives every part and open change to
`engineer-alex` and `qa-quinn` in `plan.md`: their files are the plain ones.

**What the plugin cannot hold.** The plugin knows which teammate a session is, and holds
its edits until its own checklist is approved. It does not know whose part a file
belongs to. That an engineer stays inside its parts' files, and that `qa-quinn` waits
for the tree to be at rest, is held by this text alone.
