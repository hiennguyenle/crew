# `/crew:layoff` and `/crew:rehire`: design (0.25.0)

Status: approved by the user on 2026-12-06.

## Intent

The user wants to close one engineer or QA of a running task on purpose: the teammate
hands its current work over to the lead in writing, and its session is closed. Each
teammate is a Claude Code process of its own; closing one frees memory and usage, drops
a role the task no longer needs, or gets rid of a session that works badly.

Today nothing supports this. The lead can stop a teammate with `TaskStop`, but the
rules then say "a role that is missing is spawned again", and `/crew:continue` spawns
every name the plan staffs that is not on the team. A teammate that was closed on
purpose comes straight back.

## Goals, non-goals, anti-goals

Goals:

- `/crew:layoff <name>`, typed in the lead's terminal, closes one engineer or QA after
  it wrote a handoff.
- The task remembers that the seat is closed on purpose. Nothing spawns it again by
  itself: not the lead on a wake-up, not a new lead, not `/crew:continue`, not
  `/crew:migrate`.
- The seat's unfinished steps wait for the seat. Nobody else does them.
- `/crew:rehire <name>` brings the seat back: a new session that reads the handoff and
  carries on.
- It works on a team and in three terminals.

Non-goals:

- No automatic layoff (an idle timer, a memory limit).
- No reassigning of the seat's steps. That is a plan change, as today.
- The lead is never laid off.
- No record of how long a seat was closed, and no usage numbers.

Anti-goals (a failure even if it works):

- A laid-off teammate that is spawned again without the user asking.
- A layoff that loses work: an edit cut in the middle, or steps done and not ticked,
  when the teammate could have written them down.
- The lead doing the laid-off seat's steps itself.

## Decided by the user (2026-12-06)

- One command for all three reasons: free the machine for now, a role that is no longer
  needed, a role that works badly.
- The unfinished steps wait for the seat until the user has it brought back.
- The task remembers the layoff by a line the lead writes in a file in the task folder
  (approach A below).
- A second lead-only command, `/crew:rehire <name>`, brings a seat back.

## What exists today

- **The pause** (0.24.0, `## Pause` in `crew/RULES.md`): a notice `ask: pause: ...`
  makes a teammate finish the edit in hand, start no new step, tick what is done, write
  a file in the standup form and reply `ask: paused: <one line>`. Seen live three times.
  The notice says in its own text what to do, so a session on older rules can follow it.
- **The message guard** (`onSendMessage` in `crew/hooks/role-hook.js`) checks a notice's
  first line, its `file:` line (inside the task folder) and the address. It does not
  read the text after `ask:`.
- **The spawn gate** (`onAgent`): on a team it refuses a spawn before the start is
  approved, in plan mode, of a name the plan does not staff, without the line
  `Name on the team: <name>`, and of a name that is already on the team.
- **Who is spawned:** the names the plan staffs that are not on the team; an engineer
  beyond the first only while it has work. Two places say it: `block()` in
  `crew/hooks/continue.js` writes the `/crew:continue` note, and `toSpawn` (same file)
  serves `/crew:migrate`. A test holds that the two agree.
- **The lead's restore note** (`onSessionStart`, after a resume or a compaction) tells
  the lead to "spawn only a role that is missing".
- **The spawn requests** come from `teamBlock` (`role-hook.js`): ready-made for
  `engineer-alex` and `qa-quinn` (name, subagent type, prompt, to be used unchanged);
  for any other seat it only describes the pattern.
- **What a teammate reads first** is set by `crew/agents/engineer.md` and
  `crew/agents/qa.md`, and by its role text.
- **The board** (`crew/hooks/status.js`): one row per staffed name; a name that is not
  on the team shows `not spawned`, or `closed` once the task has passed. `/crew:status`
  and `/crew:brief` print the same rows.
- **The lead writes only in the task folder** (`onWrite`). It already writes lines the
  hooks read: `Start: approved by the user`, `Verdict: approved`.
- **Names:** on a team `engineer-alex`, `engineer-ben`, `engineer-cara`, `engineer-dan`,
  `engineer-emma`, `qa-quinn`, `qa-tess`; the first engineer and QA keep the plain files
  (`fileKey`: `engineer-alex` -> `engineer`, `qa-quinn` -> `qa`). In three terminals
  the roles are `engineer` and `qa`, addressed by their line in `sessions.md`.

## Approaches

1. **The lead writes a line in a file (chosen).** `layoffs.md` in the task folder holds
   one line per event. The hooks read the last line per name. Small, survives a closed
   lead, and fits how the plugin already works.
2. **A script writes a marker.** The lead runs a script from the note, as for cleanup
   and migrate. Stricter, but more code and a third exception to "the lead runs no
   script" for a change that is one line of text.
3. **Nothing stored.** Only the note tells the lead not to spawn the name again. The
   first new lead or `/crew:continue` brings it back. Rejected.

## Design

### The record: `layoffs.md`

In the task folder, written only by the lead, one line per event, never rewritten:

```
engineer-ben: laid off 2026-12-06 14:02
engineer-ben: back 2026-12-06 15:40
```

- A seat is laid off when the last line that starts with `<name>: ` continues with
  `laid off`. `back`, or no line, means not laid off. Anything after those words is
  free text. Lines that do not match are ignored.
- Names: on a team the teammate's name; in three terminals `engineer` or `qa`. The
  reader takes both in either mode and returns team names: `engineer` reads as
  `engineer-alex`, `qa` as `qa-quinn`.
- One reader, `laidOff(dir)`, returns the names. Everything below uses it.

### `/crew:layoff [name]`

Lead only. The hook puts a note in front of the skill text, starting `CREW LAYOFF`. The
hook changes nothing.

Refusals (the note says so and "change nothing"): the session holds no role; it holds
another role; the name is not a teammate name the plan staffs or the team lists; the
task has passed (everyone is closed already); the seat is laid off already (the note
names `/crew:rehire`).

With no name the note lists the seats and their state (open, not spawned, laid off);
the lead asks the user which one, with the question tool, and the user types the
command again with the name.

For a seat that can be laid off the note gives:

- its state: on the team, or not on the team (never spawned, or its pane is gone);
- its progress, as the board has it;
- when it is on the team: its address and the ready-made notice;
- the exact line for `layoffs.md`, without the time;
- the handoff file's path.

The steps (skill text):

1. No question when the user named the seat: typing the command is the instruction.
2. On the team: send the notice, unchanged. Tell the user, end the turn, open no dialog
   while the reply is owed.
3. When the `handed over` reply arrives, read the handoff file. A teammate that does not
   reply is stuck or in a dialog: the lead says so, and goes on when the user says so.
4. Write the line in `layoffs.md`, with the time. This comes before the stop: from then
   on the gate holds.
5. Close it. On a team: one `TaskStop` with the name as `task_id`. In three terminals:
   ask the user to close that terminal.
6. Tell the user: who was laid off; where it stopped, from the handoff, or "no handoff,
   its checklist shows what was ticked"; which steps now wait for the seat; and that
   `/crew:rehire <name>` brings it back.

A seat that is not on the team (never spawned, pane gone): no notice. The lead writes
the line; in the pane-gone case it also stops what the team still lists. This is how a
seat that is no longer needed is closed before it ever started.

### The notice and the handoff

```
[crew] task=<task> from=lead to=<role>
file: <task folder>/handoff-<key>.md
ask: layoff: finish the edit in hand and start no new step; tick what is done in your
checklist; write this file in the standup form, with "## For the next session" at the
end: what a new session in your place must know; reply with one notice
"ask: handed over: <one line>"; then wait
```

(One line in the real notice.) `<key>` is `fileKey(name)`: `handoff-engineer.md` for
`engineer-alex` and for the three-terminal engineer, `handoff-engineer-ben.md` for
`engineer-ben`.

The handoff file is the standup form plus one section:

```
# Handoff: <role> on <task>
Time: <date and time>

## Done
## In progress
## Pending
## Waiting on
## For the next session
```

"In progress" says exactly where it stopped and which files hold unfinished changes.
"For the next session" holds what the checklist does not: what was tried and failed,
commands still running, anything a new session would otherwise find out again.

Rules, a new short section `## Layoff` after `## Pause`:

- For the engineer and QA: the steps of the pause (finish the edit in hand, start no new
  step, revert nothing, tick what is done), the handoff file, the reply
  `ask: handed over: <one line>`, then nothing more until stopped. A `handed over`
  notice is never answered.
- Only the session that `/crew:rehire` brings in reads the handoff: it is told to (see
  `/crew:rehire`). A session that comes in any other way later (a replacement for a
  dead pane, `/crew:continue`, a migration) is not told, because by then the handoff is
  old and its "In progress" may point at the wrong step. The file stays; the next layoff
  of the seat replaces it.
- For the lead: a laid-off seat is never spawned and its steps are nobody else's. When
  the next step in the flow is a laid-off seat's, the lead tells the user once that the
  task waits for that seat and names `/crew:rehire <name>`. A notice from another role
  about a laid-off seat is answered with exactly that.
- "A role that is missing is spawned again" gets "unless it is laid off". "Before the
  pass a teammate is stopped only to be replaced, or for a migration" gets "or a
  layoff".

### What holds the layoff

- **Spawn gate** (`onAgent`): a spawn of a laid-off name is refused: the name is laid
  off, and it is spawned again only when the user asks for it with `/crew:rehire`.
- **`block()` and `toSpawn`** (`continue.js`): laid-off names are left out of who is
  spawned, so `/crew:continue` and `/crew:migrate` do not bring them back, and the two
  still agree. The continue note names them: laid off, spawned only on
  `/crew:rehire <name>`.
- **The lead's restore note**: next to "spawn only a role that is missing" it names the
  laid-off seats as not to be spawned.
- **Board, `/crew:status`, `/crew:brief`**: a laid-off name that is not on the team
  shows `laid off` instead of `not spawned`. In three terminals, where the rows carry no
  state today, a laid-off row gets `laid off` and the other rows stay as they are.

### `/crew:rehire [name]`

Lead only. Note `CREW REHIRE`; the hook changes nothing.

Refusals: no role; another role; the name is not laid off (the note lists who is); the
task has passed.

With no name the note lists the laid-off seats; with exactly one it treats that one as
named.

For a laid-off seat the note gives the handoff file (or that none was left), the exact
line for `layoffs.md` (`<name>: back`, the lead adds the time), and:

- on a team: the ready-made spawn request for that name. The builder of the request is
  taken out of `teamBlock` so that it serves every seat. When a handoff file exists the
  prompt carries one more line, `Handoff: <path>`; the rules, the role texts and the
  agent definitions say: with such a line, read that file before your checklist.
- in three terminals: the role command the user types in a new terminal
  (`/crew:engineer <task>` or `/crew:qa <task>`; a resumed session must be given the
  same command), and a ready-made notice for the role once it has joined:
  `file:` the handoff, `ask: rehired: read this file first, then carry on from your
  checklist`.

The steps on a team: write the `back` line first (the gate refuses the spawn until
then), then spawn once. In three terminals: tell the user the command; when the role's
`joined` notice arrives, write the `back` line and send the notice. Typing
`/crew:rehire` is the instruction: no question.

### Three terminals

- The lead cannot close a terminal and cannot open one. Layoff: notice, reply, the line,
  then the user closes that terminal. Rehire: the line, then the user opens one.
- The address comes from `sessions.md`. As in the migrate note, a line that does not
  read as a session name is not printed: that role gets no notice and the user closes
  its terminal.
- Nothing spawns by itself in three terminals, so the record there serves the board,
  `/crew:status`, and a lead that must know not to wait for a notice from that role.
- A laid-off role that is opened again without `/crew:rehire` (its role command typed,
  or its session resumed): the hook's note for that session says the role is laid off on
  this task, to do no step, and to tell the user to type `/crew:rehire <role>` in the
  lead's terminal. It still joins, so the lead hears of it; the lead tells the user the
  same. The `rehired` notice is what lets it work.

### Everything else the change reaches

- `COMMANDS` in `role-hook.js`: `layoff`, `rehire`.
- `crew/skills/layoff/SKILL.md`, `crew/skills/rehire/SKILL.md`
  (`disable-model-invocation: true`; work only from the note; if it is missing, the hook
  did not run).
- One pointer line each in `crew/skills/engineer/SKILL.md`, `crew/skills/qa/SKILL.md`,
  `crew/agents/engineer.md` and `crew/agents/qa.md`.
- `onPrompt` (role commands) and `onSessionStart` (restore notes) in `role-hook.js`: the
  lines for a laid-off role that is opened again, and for the lead's restore.
- `crew/RULES.md`: the section above; the task-files table gets `layoffs.md` (lead) and
  `handoff-<role>.md` (engineer, qa).
- `README.md`: two rows in the command table, a section "Laying off and rehiring", the
  contents entry, the file tree, the task-files list.
- `/crew:migrate`: `handoff` joins the kinds of files that carry a teammate's name
  (`KINDS`), so a converted task keeps its handoffs with the right names. `layoffs.md`
  is plain text and gets its names replaced like every other `.md` file.
- `plugin.json`: `0.25.0`.

## Constraints

- A hook answers within 5 seconds and its note stays under 9,800 characters.
- The hook's note changes nothing; only the lead writes `layoffs.md`.
- No name or text from a file that may have come with a cloned repo is printed
  unchecked: teammate names only when `nameRole` knows them, a `sessions.md` address
  only when it reads as a session name, nothing from `layoffs.md` but the names it was
  searched for.
- The notice passes the plugin's own message guard on a team and in three terminals, and
  so does the `handed over` reply.
- Tests first; every behaviour here has a test that failed before the code.
- The user's own tasks and records are not touched; live runs use a scratch repo, a
  scratch `CREW_HOME`, cheap models.

## Left to the builder

- The exact wording of the notes, the refusals and the skill texts.
- Where `laidOff` lives and how the board's row state is threaded through.
- Whether `/crew:layoff` and `/crew:rehire` share one note function.

## Checks before it ships

- The suite, with new tests for: the reader (last line wins, junk ignored); both notes
  and every refusal; the notice and the reply through the guard, team and three
  terminals; the spawn gate; `toSpawn` and the continue block; the board and the status
  note; the rehire request through the spawn gate after the `back` line; migrate's file
  kinds.
- One live team run on Sonnet in a scratch repo: lay off the engineer in the middle of
  slow steps; the handoff is written, the line is in `layoffs.md`, the engineer is
  stopped, and the lead does not spawn it again on the next wake-ups; then
  `/crew:rehire`: a new engineer reads the handoff and carries on from the right step.
- A fresh reviewer on the whole branch before merging.

## Not covered

- A teammate that is laid off in the middle of a long shell command loses that command:
  it is told to start no new step, not to wait for a build.
- If the lead writes the line and then the stop fails, the seat reads as laid off while
  the session is still open. The board then shows it as it is (working or idle), and
  `/crew:layoff <name>` says it is laid off already; the user closes the pane.
- A lead that writes `back` without being asked is held by the rules only, not by a
  hook.
- Three terminals were not run live for 0.24.0 and will not be for this either.
- A rehired teammate that dies before it did anything is replaced by the plain request,
  without the `Handoff:` line. The lead can point the new one at the file with a notice.

## My calls after the builder check (2026-12-06)

A reviewer read this design against the code. It found four claims about the code that
were wrong or incomplete (who writes the `/crew:continue` note, the lead's restore
note, ready-made requests for the first seats only, the agent definitions) and asked
three questions. All were mine to settle:

- **Who reads the handoff:** only the session `/crew:rehire` brings in, told by a
  `Handoff:` line in its spawn prompt (team) or by a `rehired` notice (three terminals).
  Reading it "whenever the file exists" would feed an old handoff to later sessions.
- **A laid-off role reopened in three terminals without a rehire:** the hook tells that
  session to do no step and to send the user to `/crew:rehire`. It is not refused: the
  session exists either way, and the lead should hear of it.
- **Status in three terminals:** a laid-off row shows `laid off`; nothing else changes
  there. The record's `engineer` and `qa` read as the first seats' names.
