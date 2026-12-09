# crew 0.36.0: a three-terminal lead opens, watches and nudges role sessions in tmux panes

## Why
Onboarding can keep the old sessions, with their memory, as the engineer and QA (0.35.0). The user wants
those sessions under the lead's hand: in tmux panes next to the lead, which the lead can open, read and type into.

## Decided with the user
- Control level: open, watch, nudge. The lead never answers a permission prompt or a dialog for another session: it tells the user.
- A running process cannot move into tmux. The user closes the old terminal, and the same session is reopened in a pane with
  `claude --resume <session id>`, so it keeps its memory. Two copies of a session never run at once.
- Built as a script the lead runs only with the exact commands its note gives (as with the conversion), not as raw tmux commands.

## Approaches
1. Script `hooks/seat.js` (chosen): the guard sits in code.
2. Raw tmux commands by the lead: less code, nothing enforces the guard.

## Design
- `node seat.js open|peek|type --session <lead id> --role engineer|qa [--resume <session id>] [--text <line>]`.
  Only for a session holding the lead role in three terminals, and only inside tmux ($TMUX).
- open: split the lead's pane (`-d`, the focus stays), start `claude [--resume <id>]` in the lead's cwd, record the pane id in
  `<task>/idle/seat-<role>.json`. Refused when that role's pane is still open.
- peek: the last 40 lines of the pane.
- type: one line, at most 300 characters, no control characters, typed literally, then Enter. Refused when the pane's last lines
  show a permission prompt or a dialog.
- The lead's note, in tmux, gives the three commands; outside tmux, how to get there (tmux new -As crew; claude --resume <id>).
- Onboard, keeping the sessions: the user names the engineer's and QA's session ids and closes their terminals; the lead opens
  each with --resume and types its role command.

## Not in scope
Team mode (its own panes), cmux splits, detecting every possible dialog wording.
