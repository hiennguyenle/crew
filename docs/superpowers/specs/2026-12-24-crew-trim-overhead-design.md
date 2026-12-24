# Crew 1.9.0: trim the overhead

Follow-up 3 of the comparison with native agent teams. Approved choices (2026-12-24):
on-demand sections for the rules, small safe cuts for the lead's wake-ups, and a
`/crew:status` that the plugin answers by itself.

## Why

One plain run was recorded on 1.8.1: a one-file task, teammates in panes, a Sonnet lead
and Sonnet teammates at low effort, 68 seconds from spawn to close.

| Role | Model calls | Context per call (tokens) | Rules and role text in it |
|---|---|---|---|
| Lead | 26 | 60K growing to 109K | about 28K |
| Engineer | 13 | 14K growing to 54K | about 33K |
| QA | 14 | 14K growing to 56K | about 33K |

- The run read 3.7M input tokens from cache. About 1.6M of them, 44%, are the rules and
  the role text, carried along on each of the 53 calls.
- The lead's first 60K are the session's own tools, skills and plugins. Crew cannot trim
  them.
- Four of the lead's 26 calls did nothing. Three were Claude Code's own idle notices,
  which repeat a Crew notice the lead already had and cannot be switched off. One was
  the engineer's "implementation done" notice, which asks the lead for nothing.
- Two more calls exist only because the lead looked up its message tool and its
  task-stop tool in the middle of a step, and one because it asked for the date alone.
- `/crew:status`: the plugin builds the whole answer, then a model call with the lead's
  context of 100K tokens or more prints it.

## Goals

1. `/crew:status` costs no model call.
2. A role in a normal task reads about a third less of the rules.
3. The lead makes about three fewer calls on a small task.

## Not goals

- No change to the flow: both checklist reviews, the pass, the clean-up and the close
  stay, with their gates.
- No attempt to suppress Claude Code's idle notices.
- No rule file per role, and no rewording of rules to make them shorter.
- Codex keeps its own status path. Its texts get the new file names and nothing else.

## It has failed if

- A role meets one of the moved moments and works without its rules: a pause that is
  not answered in the standup form, a standup in the wrong form, an onboarded teammate
  that skips its `Before crew:` file, a second engineer that writes into the first
  one's files.
- `/crew:status` shows less than it does today, or still calls the model.
- The lead misses a step because a notice was dropped.

## Ways considered

**The rules.** (a) On-demand sections, chosen. (b) A generated rule file per role and
mode: about half the rules for a teammate, but every rule then lives in generated
copies and the tests and the Codex side need rework. (c) Nothing.

**The lead's wake-ups.** (a) Small safe cuts, chosen. (b) No Crew notices to the lead at
all, the lead acting on the idle notice: about four calls fewer on a small task, but the
office page loses the source of its walks, and a missed idle notice stalls the task.
(c) Nothing.

**The status.** (a) The plugin answers, chosen. (b) Keep the model call.

## Design

### 1. The plugin answers `/crew:status`

The prompt hook already builds the `CREW STATUS` note. For this command it now ends the
prompt there and shows the text itself: the report page lines, the progress block, and
one `Waiting:` line built from the same status rows the status line uses (who waits for
whom, anything that waits for the user first, or that nobody waits). A task without a
goal gets one fixed line saying so. A session that is not the lead, holds no role, or
named another task gets the one line the note has today.

How it is shown was tried on Claude Code 2.1.358, with no model call in any variant:

- Chosen: the hook stops the prompt (`continue: false`) with a short reason,
  "Answered by the Crew plugin, no model call.", and gives the status as its message to
  the user. The screen keeps the typed command, then "Operation stopped by hook:" with
  that reason, then the status. The conversation keeps the command's name and the reason,
  about 30 tokens, and not the status text.
- Fallback if that form misbehaves: the hook blocks the prompt with the status as the
  reason. Nothing enters the conversation, but the screen reads "operation blocked by
  hook", like an error.

The skill file stays, because the command must exist. Its body shrinks to the case where
the hook did not run: say so and stop.

### 2. On-demand rule files

Five parts of `RULES.md` are needed only at their own moment. They move, unchanged in
wording, to `crew/rules/`:

| File | Sections | Read when |
|---|---|---|
| `three-terminals.md` | Joining, Panes in three terminals | a role joins in three terminals; never in team mode |
| `standup.md` | Standup, Estimation | `/crew:standup`, `/crew:estimation`, or a `standup` or `estimate` notice |
| `pause.md` | Pause | a pause, restart, teleport, migrate or hand-over command, or a `pause` notice |
| `onboard.md` | Onboard | `/crew:onboard`, or a spawn message with a `Before crew:` line |
| `more-roles.md` | More than one engineer or QA | the lead plans more than one engineer or QA; a teammate whose plan has parts or whose name is not `engineer-alex` or `qa-quinn` |

That is about 23,600 of the rules' 69,100 characters. `RULES.md` keeps each heading with
a stub of one to three lines: what the part is for, when to read the file, and the one
rule that must hold even unread (a `pause` notice stops you; a standup starts no step).

Each moment has a text that is in front of the role when it comes, and that text names
the file by its full path: the role command's note in three terminals, the plugin's
pause text, the standup and estimation skills and their notices, the onboard skill and
the `Before crew:` line, and the spawn request of a plan with parts. The role texts and
agent files that say "(Pause, in the rules)" and the like point at the file instead.

Tests read "the rules" as `RULES.md` plus the five files, so every pinned phrase stays
pinned. New tests: each stub names its file, each moment's text names the file's path,
and `RULES.md` stays under 50,000 characters.

### 3. Three small cuts in the lead's calls

- **"Implementation done" goes to QA only.** Flow step 5 has the engineer notify QA and
  the lead; the lead has no step then, and `impl-checklist.md` carries the fact.
- **The lead loads its tools once.** In team mode the lead needs its message tool and its
  task-stop tool. "Team mode" tells it to load both with its first reads when they are
  not loaded yet, not in the middle of a review or the close.
- **The date comes with the last check.** Flow step 8 has the lead run `git status
  --short` once more before `done.md`; the date it needs goes in the same command.

## Checks

- The whole suite, and both plugin validations.
- Live, the status: no assistant line in the session's record, the text complete, for
  the lead, for a session without a role, and for a task without a goal.
- Live, one team task from spawn to close on the trimmed rules, with a pause and a
  standup in it: the records show each role reading the on-demand file at its moment.
- The same count as above on that run, against 53 calls and 3.7M tokens, reported as
  measured, also if the saving is smaller than estimated.

## Left to the builder

The exact wording of the stubs and of the `Waiting:` line; the order of the three parts;
where "Team mode" puts the tool sentence.

## As built and as measured (2026-12-24)

Built as designed, with these differences:

- **`RULES.md` is 29% smaller, not a third**: 69,119 → 49,232 characters. Each of the
  seven moved headings keeps a short stub that names its file and states the rule that
  holds while the file is unread.
- **How a role learns the file.** A crew command's note ends with one `RULES FOR THIS:`
  line that gives the file's full path. A role that never sees that note learns the file
  from its brief, whose head names the files the state of the task calls for (a paused
  task, an onboarded one, a plan that names a teammate beyond the first engineer and QA,
  three terminals). `/crew:doctor` gets no such line: its note has a fixed ending.
- **`rules/pause.md` repeats the standup form**, so a paused role needs one file.
- **`/crew:status` in a copied session's first prompt** still goes to the model, as
  before: that prompt has to reach it.

Measured on one scratch task of the same shape as the 1.8.1 baseline (one engineer, one
QA, Sonnet at low effort, Claude Code 2.1.358). One run each, so the totals carry the
noise of a single run:

| | 1.8.1 | 1.9.0 |
|---|---|---|
| A teammate's context after its first read | 46,870 / 47,069 | 40,114 / 40,302 |
| The lead's growth from its rules read | 28,220 | 22,015 |
| Context at the end: lead / engineer / QA | 108,595 / 53,845 / 56,090 | 99,133 / 46,213 / 49,093 |
| Model calls: lead / engineer / QA | 26 / 13 / 14 | 25 / 14 / 17 |
| Cache-read tokens, all three | 3,680,050 | 3,409,850 |

- Each role carries about 6,800 tokens less from its first read on. The total of
  cache-read tokens fell by 7%, not more, because QA took three more calls on this run.
- Of the three small cuts, two saved a call (the tool lookup rode along with the spawns;
  the date came with the last `git status`). The third did not: the engineer told only
  QA that it had finished, but Claude Code still wakes the lead with its own idle notice
  whenever a teammate's turn ends, so the lead's calls that do nothing stayed where they
  were (10 → 11). The plugin cannot switch that notice off.
- `/crew:status` cost no model call in every place tried: an idle lead, a lead in the
  middle of a turn (Claude Code queued it and the plugin answered at the turn's end), a
  session without a role, and a task without a goal.
- On a second run with a standup and a pause, every role read `rules/standup.md` at the
  standup; the lead and QA read `rules/pause.md` at the pause, and the engineer paused
  correctly from the stub and the notice without opening it. Nobody read the files for
  three terminals, onboarding or more roles on any run.

After the review of the whole branch (one fix pass, a failing test first for each):

- Every pause notice now carries the standup form in words, and the pause stub names the
  one exception to "do nothing more" (a second pause notice of a hand-over). The run
  above had its standup before its pause, which hid that a role could pause without ever
  having seen the form. Tried live afterwards (Sonnet at low effort, a pause 26 seconds into
  the build, no standup before): both teammates wrote their pause file in the form within
  28 seconds, and QA did so without opening `rules/pause.md`.
- A refused command, and a word that only looks like a command, get no `RULES FOR THIS:`
  line.
- The `Waiting:` line keeps an unanswered question or an open review of a teammate that
  is not running, and drops only what such a teammate said last.
- The status answer is stripped of terminal control codes, since it prints text from task
  files straight to the terminal.
- The two skills that cite "Wait, or a new engineer" name `rules/more-roles.md`, and the
  README shows the status as the plugin prints it, with the line Claude Code puts above.
