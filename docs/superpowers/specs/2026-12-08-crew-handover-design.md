# /crew:handover: the lead hands its task to a new lead

## Why

The user switches Claude Code accounts in the middle of a task (for example from one
login to another when a quota runs out). The old lead keeps running in its terminal,
so the new session's `/crew:continue` (and `/crew`, `/crew:adopt`) refuses the task:
"led by another session that is running now". Closing the old lead works today, but
everybody then loses what they had in mind: the lead's talk with the user, and the
engineer's and QA's step in hand. The engineer and QA cannot move to the new session:
they belong to the old lead's agent team, and only their lead can message or stop them.

Wanted: one command, typed in the old lead's terminal, that writes down everything a
new lead needs, closes the old team cleanly and gives the lead role up, so that
`/crew:continue` in the new account's terminal takes the task without a conflict and
carries on from the handoffs.

Seen while checking (background, no work here): Claude Code 2.1.339 is not the cause
of the missing cmux split. In a live `/crew` run on 2.1.339 from a cmux tab the split
opened. The split comes with a spawn by the session that holds the lead role; after a
handover the new lead spawns its own team, so its split opens as usual.

## Goals

- `/crew:handover`, typed in a team lead's terminal, on a task that has not passed or
  has: the engineer and QA each write a handoff, are stopped, the lead writes its own
  handoff and its role record is removed.
- `/crew:continue` in another session (any account, same machine, same config folder)
  then takes the task with no refusal and no "ASK FIRST" about the old lead, points the
  new lead at the lead's handoff, and spawns each teammate pointed at its own handoff.
- Tested in `role-hook.test.js`, documented in README and RULES, run live once.

## Non-goals

- Moving a running teammate to another team (Claude Code does not allow it).
- Handover in three-terminal mode (there each role already has its own terminal and
  `--resume`; the lead's terminal can be resumed under the new account).
- Handover across machines or across config folders (`CLAUDE_CONFIG_DIR`).
- The PM, standup, status: unchanged.

## Anti-goals

- Two leads at once. After the handover the old session must hold no role, and a
  crew command there must say so.
- A handoff file from an earlier layoff being read as fresh.
- The old lead spawning, stopping or messaging anything after it gave the role up.

## Approaches

- **A. `/crew:handover` in the old lead (picked).** Same shape as `/crew:layoff`, for
  every open seat, plus a lead handoff and the role release. `/crew:continue` already
  takes a task once no other running session leads it; it only learns to read the
  handoffs. Reuses the layoff notice, `spawnRequest(..., handoff)` and `leave`.
- B. The new lead pulls: `/crew:continue` messages the running old lead to hand over.
  One command, but depends on cross-session messages reaching a lead that may be busy
  or in a dialog. Rejected as fragile.
- C. No command: close the old lead, then `/crew:continue`. Works today; loses every
  role's in-progress context. Rejected: the user asked for more.

The user picked A, and for the teammates: handoff, then stop.

## Design

### Old lead: `/crew:handover`

A new skill `skills/handover/SKILL.md` (`disable-model-invocation: true`) and a hook
note `CREW HANDOVER`, built in `role-hook.js` like `layoffNote`. It changes nothing.

Refusals (note says change nothing, skill tells the user and stops): the session holds
no role; it holds a role other than lead; it is a three-terminal lead (no team mode);
an argument is given that is not the session's task.

Otherwise the note gives, per seat that is staffed, not laid off and on this session's
team (my call: a staffed seat not on the team gets a `no handoff` line and no notice):
- its address and the layoff-style notice, unchanged except `ask: handover:` in place
  of `ask: layoff:`; file `handoff-<seat>.md`.
- After every `handed over` reply (or the user says to go on without one): a stop,
  `TaskStop` with the seat's name.

Then the lead's own steps:
1. Write `handoff-lead.md` in the task folder, the standup form plus
   `## For the next lead`: what the user asked and decided that the plan does not carry
   yet, open questions to the user, the review or step that was the lead's next, plan
   changes in flight.
2. Write `handover.md` in the task folder: one line `handed over <date time>` followed
   by one line per seat, `<seat>: handoff` or `<seat>: no handoff`. This is the marker
   that the handoff files are fresh (a `handoff-<seat>.md` from a layoff is told apart by
   `layoffs.md`, as now).
3. Run the release command the note gives, once:
   `node "<continue.js>" handover-release <session id>`. It replaces this session's
   role record with `{ role: "handed-over", task, dir }`. Unlike `leave`, it does not
   require another lead; it refuses when the record is not a team lead's. Teammates on
   the team are not checked (the team file may still list stopped teammates).
   (My call, from the review:) the hooks treat a `handed-over` record as no lead: a crew
   seat spawn (`Agent` with a seat name), a `SendMessage` to a seat and `TaskStop` are
   refused there, and every crew command but `/crew:continue` is refused with "this
   session handed task X over". `/crew:continue` there is allowed and is the undo: it
   is refused like anywhere else while the new lead runs, and otherwise takes the task
   back as a new lead would. `TaskStop` joins the PreToolUse matcher in `hooks.json`.
4. Tell the user in a few lines: the task, who handed over, and to open a terminal in
   the repo on the new account and type `/crew:continue <task>`. The old terminal can be
   closed; it holds no role now.

The skill opens no dialog while a `handed over` reply is owed (same rule as layoff).
A teammate that does not reply: tell the user; go on without its handoff only when the
user says so (its line in `handover.md` is then `no handoff`).

### New lead: `/crew:continue`

`block()` in `continue.js`, when `handover.md` exists and its first line starts
`handed over` and it has no `taken over` line:
- adds `Lead handoff: <path> (read it right after the task files, before you tell the
  user where the task stands)` when `handoff-lead.md` exists;
- passes `handoff-<seat>.md` to `spawnRequest` for each seat whose line says `handoff`
  (the first engineer and QA are built in `teamRequests` in `role-hook.js`, so the
  handoff goes through there too);
- adds the step: append `taken over <date time> by <session id>` to `handover.md` once
  the lead has read `handoff-lead.md`, and `<seat>: spawned` after each spawn.
  (My call:) a seat's handoff stays in force until its own `spawned` line, so a seat
  that is held back (start not approved, extra engineer with no open work, a
  `/crew:continue` that spawns later) still gets its handoff when it is spawned. The
  lead's handoff is offered until `taken over`.

The engineer and QA role texts (`agents/*.md`, `skills/engineer`, `skills/qa`) learn
`ask: handover:` beside `ask: layoff:`. A second handover overwrites `handover.md`.

Nothing else in `/crew:continue` changes: no running lead holds the task after a
release, so neither the busy refusal nor the `ASK FIRST` about another lead fires.

### Old session after the handover

It holds no role. `/crew:handover` typed again there is refused as "no role". Its old
`claude-swarm-<pid>` tmux server and cmux split end when the teammates are stopped or
when the user closes the terminal.

## Constraints

- Hook notes stay under the UserPromptSubmit size cap the existing tests check
  (four seats).
- Names and paths go through `fileKey` and the task-name checks, as layoff does.
- Version bump (0.29.0) and README table row.

## Left to the builder

- Exact wording of the notes and the skill, following layoff's.
- Whether the release lives in `continue.js` next to `leave` or in `role-hook.js`.
- Test layout in `role-hook.test.js`.
