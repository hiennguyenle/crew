# Crew 0.20.0: human names for teammates, and `lead` for the principal

Date: 2026-12-04. Status: waiting for approval.

## Intent

The user watches the team in panes and reads its notices. Today the names are
`engineer`, `engineer-2`, `qa`, `principal-engineer`. They want names that read like a
team of people, and a shorter name for the principal's role.

Two changes, one release:

1. Every engineer and QA on a team carries a fixed human name: `engineer-alex`, `qa-quinn`.
2. The role `principal-engineer` is renamed `lead`, everywhere.

## Goals, non-goals, anti-goals

Goals:

- On a team, every teammate is spawned, addressed and shown under `<role>-<human name>`.
- The role is `lead` in the command, the session name, notice headers and all text.
- A task started before 0.20.0 continues without anyone converting its files.

Non-goals:

- The form `engineer:alex`. Claude Code accepts only letters, digits, `_` and `-` in a
  teammate name (the Agent tool's `name` pattern is `^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$`).
- Names the user or the lead can choose. The list is fixed in the plugin.
- Names in three-terminal mode. It stays one engineer and one QA, known by role.
- Renaming `team-lead`. Claude Code fixes that address for the lead of a team.

Anti-goal: a rename that leaves two words for one role, or two name sets in the rules.

## Approaches

Names:

- **A. A fixed name for every seat (picked by the user).** Seven names in the plugin.
  The plugin checks spawns and addresses against the list, as today.
- B. Names for the extra seats only. Smaller, but the first pair, the one seen most,
  stays `engineer` and `qa`.
- C. The lead invents names per task. The plugin could check only the shape, and would
  have to count the limits from `plan.md`.

Rename:

- **A. Everything (picked by the user).** Identifiers and prose. The old command is dropped.
- B. Identifiers only. The prose would keep saying "the principal".
- C. Everything, and `/crew:principal-engineer` stays as a second spelling.

## Design: names

Seats, in order:

| Seat | Engineer | QA |
|---|---|---|
| 1 | `engineer-alex` | `qa-quinn` |
| 2 | `engineer-ben` | `qa-tess` |
| 3 | `engineer-cara` | |
| 4 | `engineer-dan` | |
| 5 | `engineer-emma` | |

- Seat 1 of each role is on every team and is spawned at the start. The others are
  spawned only when a line in `plan.md` names them (`Engineer: engineer-ben`, `QA: qa-tess`).
  A part or change with no `Engineer:` line belongs to `engineer-alex`.
- Every spawn request carries the line `Name on the team: <name>`, seat 1 included, and
  the plugin refuses a spawn without it. A teammate takes its name from that line.
- **Files.** Seat 1 keeps the plain files: `impl-checklist.md`, `test-checklist.md`,
  `questions-engineer.md`, `questions-qa.md`, `standup-engineer.md`, `standup-qa.md`.
  Every other seat's files carry its full name: `impl-checklist-engineer-ben.md`,
  `questions-engineer-ben.md`, `standup-engineer-ben.md`, `test-checklist-qa-tess.md`.
  This is why an old one-engineer task continues unchanged, and why three-terminal mode
  and the one-engineer text in the rules need no change.
- Only `qa-quinn` runs and writes `qa-report.md`. `qa-tess` takes the part `qa-2` has today.
- Notice headers keep roles (`from=engineer to=qa`). The address is the name.

Old tasks:

- `Engineer: engineer` or `QA: qa` in an old plan means seat 1. It is spawned under the
  new name and finds its plain files.
- `engineer-2` to `engineer-5` and `qa-2` stay valid names, with their own files, only
  where a plan already names them. No rule text mentions them any more.
  Known limit: a plan that mixes old and new names could pass five engineers; nothing
  checks that.

## Design: `lead`

- `ROLES` becomes `['lead', 'engineer', 'qa']`. The skill folder is `skills/lead`, the
  command `/crew:lead <task>`, the session title `<task>-lead`, the standup file
  `standup-lead.md`, the notice header `from=lead` / `to=lead`.
- All prose says "the lead": rules, role texts, agent texts, hook notes and refusals,
  README, the plugin description.
- Read as `lead`, so that old tasks keep working:
  a stored role record with `role: "principal-engineer"`, and a
  `principal-engineer:` line in a three-terminal task's `sessions.md`.
- Not kept: the command `/crew:principal-engineer`, and `to=principal-engineer` in a new
  notice (the refusal lists the three roles).
- Old design docs and old ledger entries stay as written. They are history.

## Constraints

- The lead's restore note must stay under the limits the tests hold (9,500 and 9,800
  characters). Measured estimate with the name line in both requests: about 45
  characters more than today, which breaks the 9,500 test by about 20. The builder trims
  wording in the team note until both tests pass; the limits are not raised.
- Names are lowercase ASCII and none is the start of another.
- An ordinary subagent with a name like `engineer-helper` and another agent type is left
  alone, as today.

## Left to the builder

- How the seat table is held in the hook (`nameRole`, `TEAM_ORDER`, `TEAMMATES`), and the
  helper that maps a name to its file key.
- The exact wording of notes and refusals.
- Test changes: the role name and the team names appear in about 150 test lines.

## Checks before it ships

- `node --test crew/hooks/role-hook.test.js` passes.
- One short live team run on cheap models: the panes and the team list show
  `engineer-alex` and `qa-quinn`, a second engineer is spawned as `engineer-ben`, notices
  reach each name, and `/crew:lead` and `/crew:continue` take the role.

## As built (0.20.0), where it differs

- **Where the name shows.** The ship check above says "the panes … show `engineer-alex`". Seen live: the name is in each pane's prompt line (`@engineer-alex`), in the lead's list of teammates and in the team file. The terminal title of a teammate's pane is its agent type (`crew:engineer`, the same for every engineer). Claude Code sets it, and no hook of the plugin runs in a teammate's session where a title could be given.
- **A team still running from before 0.20.0.** Its first engineer and QA are on the team as `engineer` and `qa`. A spawn of `engineer-alex` or `qa-quinn` is refused until the old one is stopped, so the plain files never have two writers.
- **The team note is shorter in two places.** The spawn request no longer says "a teammate on the lead's team" (the agent definition does), and a team's folder note no longer says "the one /usage shows on its Status tab". That made room for the longer names under the limits, which did not change.
- **No "at most 5 engineers and 2 QA" refusal for a name like `engineer-6`.** A wrong name with a crew agent type gets the pairing refusal, which lists the valid names.
- **The other lead session is named by its id** in the "ask first" note of `/crew:continue` (`claude --resume <session id>`), because a session from before 0.20.0 is still titled `<task>-principal-engineer`.
- **Reviews written before 0.20.0** (`## Review <n> by principal-engineer (Change <n>)`) are still read by `/crew:continue`.
- **`marketplace.json`** was outside the plan's replace and is renamed too.
