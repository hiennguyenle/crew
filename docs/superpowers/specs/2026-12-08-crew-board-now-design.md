# Crew board: what each agent does now, and whom it waits for

## Why
On a long task (support-slate-device: three engineers, one QA, 22 changes) the board
can't tell the user what is going on; they ask the lead each time. The board reads only
gates in the task files: stale rows (engineer-3 "change 12" while it runs Change 20's
tests), "idle" for a teammate whose background job runs, and standups unwritten since
Dec 5. Each teammate's own transcript is current.

## Goals
- Each teammate row says what it does now and whom it waits for, live, at no model cost.
- Same in the status-bar line (short).

Non-goals: a second pane; the lead summarising; teammates writing status files.
Anti-goal: the board lying more confidently than today. When a transcript is not found,
the row stays as it is now.

## Approaches
- **A, picked:** extend `status.js` (board + `--line`) with a "now" column from the transcript.
- B: a separate activity pane. Rejected: two panels to read, the stale rows stay.
- Lead summarising every few minutes: rejected, it costs turns and is today's manual work.
- Teammates write a status line: rejected by the user (costs turns, goes stale).

## Design
- **Find the transcript:** in the lead's project folder (`~/.claude/projects/<cwd>/`), the
  newest `*.jsonl` whose lines carry `"agentName":"<name>"` of this team (session-<8>).
  Cache name → file. Read only its tail (about 256 KB).
- **now:** a background job started (a tool result with `backgroundTaskId`) with no
  `<task-notification>` for that id since → `running <age> <its description or command, cut>`.
  Else, when working: the last tool call (`Bash: <command, cut>`, `SendMessage → <to>`). When
  idle: its last sentence, cut to the pane width.
- **waits for:** when idle with no running job, the staff names, `lead` (team-lead), or
  `user` that its last sentence names, in order. It replaces today's guess only when found.
- **Fixes:** an engineer shows all its open changes (`change 20, 22`), not the first;
  a change heading with text after the number (`## Change 20 (engineer-2: …)`) counts as
  its steps.

## Left to the builder
Cut lengths, the cache's refresh, the exact column order, tests with fixture transcripts.
