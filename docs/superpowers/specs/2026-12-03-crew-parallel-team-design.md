# Crew: more than one engineer and QA

Date: 2026-12-03. Plugin version at the time of writing: 0.18.0. Target: 0.19.0.

## Intent

Today a crew is one principal, one engineer and one QA. The user wants the principal to
size the team: work out how many engineers can work at the same time, and spawn that
many, up to 5 engineers and 2 QA. When the user brings something new after the start
and the engineer is busy, the principal decides whether the request waits for that
engineer or goes to a new one.

Why: a task with independent pieces should not queue behind one engineer, and a new
request should not wait for unrelated work to finish.

## Goals

- A team of 1 to 5 engineers and 1 to 2 QA on one task, in team mode (`/crew <task>`).
- The principal estimates the team size while planning and writes it into `plan.md`,
  so the user approves it together with the start.
- After the start, a plan change names its engineer. The principal decides between
  "wait for a busy engineer" and "a new engineer" from the task files, and tells the
  user the decision and its reason before recording the change.
- A plan with no parts behaves exactly as 0.18.0. The 144 existing tests pass with no
  edit other than the version string. A task already stored (one engineer, one QA)
  continues unchanged.

## Non-goals

- The three-terminal way (`/crew:engineer`, `/crew:qa`) stays one engineer and one QA.
- No worktrees, no branches, no commits by a role. All roles keep working in one
  checkout.
- No use of Claude Code's shared task list. The task files stay the only record.
- Engineers do not message each other. What crosses two engineers goes through the
  principal, who owns the split.

## Anti-goals

- More sessions than the work can use. Each teammate is an Opus session that first
  reads the rules, its role text and the task folder. When the split is not clean, the
  answer is fewer engineers.
- A principal that spawns on a teammate's idle wake-up, or a second teammate nobody
  approved.

## Constraints found in the code and by a live probe

Probe (Claude Code 2.1.335, 2026-12-03): seven teammates named `engineer`,
`engineer-2` … `engineer-5`, `qa`, `qa-2` spawn and answer, with the two existing agent
types.

- In its own pane a teammate's hook input carries its own session id and
  `agent_type` `crew:engineer` or `crew:qa`, and nothing that says which engineer it is.
  The team file lists names without session ids. So the plugin can tell an engineer
  from a QA there, but not `engineer` from `engineer-2`.
- In-process (teammates inside the lead's terminal) the hook input carries the lead's
  session id, an `agent_id`, and the teammate's name as `agent_type` (`engineer-2`).
  Today `teamRole` knows only `engineer` and `qa`, so an in-process `engineer-2` would
  be taken for the principal: its product edits would be blocked by the principal's
  write gate, and its notices refused.
- Text a hook injects is capped at 10,000 characters. The team note already came close.
- `/crew:continue` runs after the team file is gone. Only `plan.md` can say who was on
  the team.
- One checkout: a build or test run by one engineer sees the unfinished edits of the
  others. A device, a port or a build folder that only one process can use is shared
  by all of them.

## Approaches

**How several engineers share the repo** (the user picked A):

- **A. One checkout, split by files (picked).** The plan splits the work into parts
  with separate files, one engineer per part. Nobody commits. Limit: runs see the
  others' unfinished edits, so QA's run waits until every engineer is at rest.
- B. A worktree per engineer. Clean builds, but every engineer must commit and someone
  must merge, which drops the rule that no role commits unless the user asks, and each
  worktree needs its own full build (heavy on the embedded repos this is used on).
- C. Both, chosen per task. Twice the rules and twice the tests.

**Where each teammate's work is recorded** (my call):

- **Own files per teammate (picked).** `impl-checklist-engineer-2.md` has the same form
  and the same one-shot markers as `impl-checklist.md`, so every existing gate reads
  "your checklist" and stays as it is. No two sessions write one file.
- Sections per engineer inside the shared files. Fewer files, but up to five sessions
  tick steps off in one file, and every marker needs a part number.

**What the second QA does** (my call):

- **One run, one report (picked).** `qa-2` writes test cases and test code for the
  parts that name it. `qa` alone runs: its own tests, `qa-2`'s tests and the repo's
  existing tests, and writes the one `qa-report.md`. Writing tests is the QA work that
  can go side by side; runs cannot, in one checkout. The verdict is always one run on
  the whole tree, and `stage`, cleanup and the pass rule keep reading one report.
- A report per QA. Two runs in one checkout disturb each other, a fix after one QA's
  failed run leaves the other QA's pass standing on an older tree, and nobody owns the
  regression run on the final tree.

**What a notice header carries** (my call): roles, as today (`from=engineer to=qa`),
with the team name as the address (`qa-2`). Names in the header would be more explicit
but change every notice check, and in its own pane the plugin cannot verify which
engineer wrote `from=engineer-2` anyway. Claude Code shows the sender's name with each
message, and the file in the notice names the teammate.

## Design

### Names

Engineers are `engineer`, `engineer-2`, `engineer-3`, `engineer-4`, `engineer-5`. QA are
`qa`, `qa-2`. The agent types stay `crew:engineer` and `crew:qa`. A name's role is the
name without its number. `engineer` and `qa` exist on every team; a numbered teammate
exists only when the plan names it.

### Files

A teammate's files carry its name. For `engineer` and `qa` they keep today's names.

| Teammate | Files |
|---|---|
| `engineer` | `impl-checklist.md`, `questions-engineer.md`, `standup-engineer.md` |
| `engineer-<k>` | `impl-checklist-engineer-<k>.md`, `questions-engineer-<k>.md`, `standup-engineer-<k>.md` |
| `qa` | `test-checklist.md`, `qa-report.md`, `questions-qa.md`, `standup-qa.md` |
| `qa-2` | `test-checklist-qa-2.md`, `questions-qa-2.md`, `standup-qa-2.md` (no report: `qa` runs and reports) |

Each file has today's form and markers. The principal appends its review verdicts to
the file it reviewed.

### Parts: the team is a fact in `plan.md`

When the principal plans more than one engineer, `plan.md` gets one section per part,
below its first three lines:

```
## Part <n>: <title>
Engineer: <name>
QA: <name>
Files: <the files and folders this part may change>
<what is built and how it is checked>
```

- One engineer per part. An engineer may own several parts and does them in order.
- Parts of different engineers never share a file and never need each other's
  result. A part that needs another part's result has the same engineer, who does
  them in order. So no engineer ever waits for another, and there is no per-part
  marker: `## Implementation done` in a checklist covers all parts of its engineer.
- A plan with no parts is today's plan: `engineer` builds all of it, `qa` tests it.

The `Engineer:` and `QA:` lines are the staffing. The plugin and `/crew:continue` read
them; nothing else records the team.

### Sizing the team (principal, while planning)

1. Split the work along file boundaries into parts.
2. Count the parts that can go at the same time: no shared file, neither needs the
   other's result, and no shared thing that only one can use (a device, a port, a
   build folder). Parts that fail this go to the same engineer, one after the other.
3. Engineers = that count, at most 5. A part too small to be worth a session that must
   first read everything is merged into a neighbour. In doubt, fewer.
4. QA = 1. A second QA only with three or more engineers and test work that splits by
   part.
5. When asking for the start, the principal tells the user the split: who builds
   what, who tests what, and why this many. The user's approval of the start approves
   the team.

### Spawning

After the start the principal spawns every name the parts carry (`engineer` and `qa`
when there are no parts). Later it spawns a new name when a plan change names one.

The team note keeps the two ready-made requests for `engineer` and `qa`, unchanged,
and adds one short rule for a numbered teammate: the same request with the name in
place of `engineer` or `qa`, and one more prompt line, `Name on the team: <name>`.
That keeps the note inside the 10,000-character cap.

The spawn gate (`onAgent`) refuses:

- a name outside the seven, or a name paired with the other role's type (as today);
- a spawn before the start is approved, in plan mode, or under a name already on the
  team (as today);
- a numbered name that no `Engineer: <name>` or `QA: <name>` line in `plan.md` carries;
- a numbered name whose prompt lacks the line `Name on the team: <name>`.

So the caps of 5 and 2 are enforced, and nobody is spawned that the plan does not name.

### The flow with several teammates

Each engineer runs today's flow on its own checklist: steps, review, `Verdict:
approved`, build, `## Implementation done`. What differs:

- An engineer changes only the files of its parts. A needed edit elsewhere is a
  `question` to the principal, who gives it to the owner or moves the file.
- The others' unfinished edits are in the tree. A build or run that fails in a file
  that is not yours is not yours to fix: tell `team-lead`.
- A QA finishes its test checklist once the checklists of the engineers it tests are
  approved, and asks each of those engineers for gaps.
- **Only `qa` runs, and only when the tree is at rest:** the checklist of every
  engineer that owns a part carries `## Implementation done`, and every plan change
  whose steps are approved carries its done marker. An engineer that finishes
  notifies `qa`, the QA of its part and `team-lead`; `qa` checks the files and waits
  if another engineer is still open.
- `qa-2` writes its cases and, after its checklist is approved, its test code. When
  the tests are in the repo it appends `## Tests written` to its checklist (for a plan
  change `## Change <n> tests written`; the fact `qa` waits for) and notifies `qa`. It builds and runs nothing. `qa` runs
  its own tests, `qa-2`'s and the repo's existing tests, and writes `qa-report.md`.
- A failed run goes from `qa` to the engineer whose part failed; when `qa` cannot
  tell, to `team-lead`. A test the engineer disputes goes to the QA that wrote it.
- The task has passed as today: `qa-report.md` says `Verdict: pass` and no plan change
  is open.

### Plan changes with several teammates

The change section names who does it and who tests it:

```
## Change <n> (user, <date>)
Engineer: <name>
QA: <name> | not needed (<why>)
Files: <the files and folders this change may touch>
<what is wanted, what is in and out of scope, how it is checked>
```

With more than one engineer a change always has its `Files:` line: it is the boundary
of an engineer that owns no part (added after the final review).

- Without an `Engineer:` line the change is `engineer`'s, and `QA: needed` means `qa`
  (today's form keeps working).
- "Done in that order" becomes: each engineer does its own changes in number order.
- The engineer writes `## Change <n>`, and later `## Change <n> done`, in its own
  checklist. The named QA writes its cases in its own test checklist; `qa` runs and
  writes `Change <n>: pass` in `qa-report.md`. The notice goes to the named engineer
  and QA, and to `qa` when the change's QA is `qa-2`.

**Wait, or a new engineer.** The principal decides in the "Clear it" step, from the
files, never from an idle wake-up. An engineer is busy while it owns a part and its
checklist lacks `## Implementation done`, or a change it owns lacks its done marker.
An engineer that owns only changes never writes `## Implementation done`.

1. The change touches files of work an engineer still has open, or needs that work's
   result: it goes to that engineer and waits its turn.
2. Otherwise an engineer that is not busy takes it, by preference the one whose files
   are nearest.
3. Otherwise, every engineer is busy and the change is independent: a new engineer,
   if there are fewer than five and the change is worth a session that must first read
   everything. A small change waits for the engineer that will be free first.
4. With five engineers it waits.

The principal tells the user the decision and its reason in the message where it says
what it will write down ("goes to a new engineer-2: engineer is in part 1, no shared
files"), and the user can overrule it. A new engineer that owns no part has a
checklist that holds only its changes.

### Addresses and notices

- Addresses are `team-lead` and the names on the team. The header keeps roles.
- The lead's notice to an engineer or QA must be addressed to a name of that role that
  is on the team.
- A teammate's notice goes to `team-lead` or to a name of the other role. A notice from
  an engineer to an engineer is refused with: tell `team-lead`. The two QA may notify
  each other (`from=qa to=qa`): `qa-2` hands its tests to `qa`, and `qa` sends a wrong
  test back.
- The standup asks every teammate on the team, each with its own standup file.

### What the plugin changes

| Place | Change |
|---|---|
| `role-hook.js` `teamRole` | an in-process `engineer-2` is an engineer, never the principal (write gate, notices, question dialog) |
| `onAgent` | the seven names, the staffing check, the name line in the prompt |
| `onSendMessage`, `mateNotice`, `crossTask` | addresses by role pattern and team membership |
| `teamBlock` | the rule for a numbered teammate |
| `standupNote` | one notice per teammate on the team |
| `onAskUser` | the question file carries the name when the hook knows it |
| `continue.js` `stage` | reads the checklist of every engineer the plan staffs; change markers are looked up across them; the QA verdict and `passed` are read as today |
| `continue.js` `block` | lists every name the plan staffs as on or not on the team, and for a numbered engineer whether its work is open; only teammates with open work are spawned again (a plan with no parts: both, as today) |
| `cleanup.js` | no change |
| `RULES.md` | a section "More than one engineer or QA" under Team mode; "Plan changes" and "Working in one checkout" adjusted |
| role texts, agent definitions, `crew` skill, README | names, own files, parts. Sizing and wait-or-spawn go into `RULES.md` and the `crew` skill, with one pointer line in the principal's role text: that text must stay under 9,800 characters with the team note, which existing tests check |

Names echoed from `plan.md` into a note are only the seven fixed strings.

## What stays text, with no gate

- That an engineer edits only its own parts' files, in its own pane: the plugin cannot
  tell engineers apart there.
- That QA waits for the tree to be at rest.
- The principal's estimate itself. The plugin enforces who may be spawned, never
  whether the split was wise.

## Known limits

- Up to seven Opus sessions on one task.
- With a steady stream of changes QA's run keeps waiting for a quiet tree.
- A stored task that names numbered teammates cannot be finished in three terminals
  until the principal gives every part to `engineer` and `qa`.
- Seven panes in one tmux window are small.

## Tests

Tests first, in `crew/hooks/role-hook.test.js`:

- in-process `engineer-2`: product edit allowed, notice checked as an engineer's, question dialog blocked;
- spawn gate: `engineer-2` refused without a staffing line, allowed with one;
  `engineer-6` and `qa-3` refused; `engineer-2` with `crew:qa` refused; a prompt
  without the name line refused;
- notices: lead to `engineer-2` on and off the team; engineer to `qa-2`; engineer to
  `engineer-2` refused;
- standup with numbered teammates;
- `stage` and `block` with parts, a change owned by `engineer-2`, and an engineer that owns only changes;
- the team note with the continue block and the PANES line stays under 10,000 characters;
- the 144 existing tests, with only the version string edited.

Live, on cheap lead models with a toy repo: a two-part task that yields two engineers
and one QA through to `Verdict: pass`; then a new request while one engineer is busy.

## As built (0.19.0), where it differs from the text above

- One existing assertion was edited beyond the version string: a QA in its own pane
  sending a notice to `qa` is no longer refused as "to yourself", because the two QA
  may notify each other and the plugin cannot tell `qa` from `qa-2` there.
- The two ready-made spawn requests lost three redundant phrases, to make room for the
  numbered-teammate rule under the size cap. Name, type and the paths are unchanged.
- Added after the design was approved: QA-to-QA notices, `qa-2`'s
  `## Tests written` marker, the `Files:` line of a change, and the rule that several
  requests in one message are assigned one after the other.
- `/crew:continue` treats every part's engineer as having open work after
  `Verdict: fail`, and a change's engineer until QA passes the change.

## Left to the builder

Exact wording of the texts, the regular expressions, and how `stage` words a task with
several checklists, as long as a one-engineer task reads exactly as it does today.
