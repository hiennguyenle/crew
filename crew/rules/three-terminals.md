# Crew rules: three terminals

One part of the crew rules, read when its moment comes: a role command starts you in a terminal of your own, or the lead keeps the engineer and QA in panes. `RULES.md`, one folder up, holds the rest and is read first; a section named in quotes that is not in this file is there, or in the file that its heading there names.

## Joining

1. The task folder already exists: the role command created it and gave you its path.
2. Find your own session name and short id: call the session-listing tool (load it
   through tool search if it is not loaded). Its first line names this session, for
   example `battery-fix-engineer [c7a48d]`. The role command has already named this
   session `<task>-<role>`, so the user can reopen it later with
   `claude --resume <task>-<role>`.

   Your session id is on the `Session id:` line the role command gave you (a restore
   note repeats it). It is Claude Code's own id for this session, the one `/usage`
   shows on its Status tab. Copy it exactly. Never work one out or make one up.
3. Write your line in `sessions.md`, one line per role:

   ```
   lead: <session name> [<short id>] session <session id>
   engineer: <session name> [<short id>] session <session id>
   qa: <session name> [<short id>] session <session id>
   ```

   The name and short id are the address for messages; the short id changes each time
   a session is reopened. The session id never changes and is not an address: it is
   how the user matches a line to a terminal (`/usage`, Status tab) and reopens it
   (`claude --resume <session id>`).

   If your role's line already names another session, replace it and tell the user.
4. Say you are here. The engineer and QA always send the lead one notice with
   `ask: <role> joined as <session name> [<short id>] session <session id>`. If the lead has no line
   in `sessions.md` or cannot be reached, tell the user to start the lead first
   (`/crew:lead <task>`) and wait; your line in `sessions.md` is
   enough for the lead to find you when it joins.
5. Read your brief ("The brief") and work out where the flow stands. The files
   say whose turn it is, not the notices: a notice you missed while your terminal was
   closed still counts if the file it pointed at is there.
6. If the task is already under way (`plan.md` carries `Start: approved by the user`),
   every joining role, the lead included, sends the same `joined` notice to each
   other role listed in `sessions.md`.
7. Do your step if it is your turn. Before the start is approved, no step is yours:
   tell the user in one line that you joined and are waiting for the start.

## Panes in three terminals

A lead in three terminals that runs inside tmux can keep the engineer and QA in panes
next to its own, and its note gives the commands (`seat.js`). It runs them only as
written there:

- `open` starts a role's session in a new pane: `--resume <session id>` reopens an
  existing session with its memory; without it a new session starts. Then `type` its
  role command there (`/crew:<role> <task>`), and it joins as in "Joining".
- `peek` shows the last lines of the pane: whether the role works, is stuck, or waits.
- `type` types one line and Enter: the role command, or a short nudge such as
  "read your brief and carry on". It types only into an empty input line, and
  never a text that reads as an answer to a choice (a number, yes or no). Crew notices
  still go by the message tool.
- A pane that asks the user something (a permission prompt, a choice, a yes/no) is the
  user's. `type` refuses it; tell the user which pane asks what. Never try to answer it
  another way.
- Before `--resume`, the user closes the terminal where that session runs: one session
  never runs in two places.
