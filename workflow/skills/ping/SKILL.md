---
name: ping
description: Ask the other roles on this session's workflow task where they stand.
disable-model-invocation: true
---

Ping the other roles on this session's workflow task. $ARGUMENTS

This command takes no role and changes no task file. It works in a session that
already holds a role, and reaches only the other roles of that session's own task.

A note above this text, starting `WORKFLOW PING`, names this session's task and role,
each other role's address, and the exact notice to send it. Work only from that note.
If the note is missing, the plugin's hook did not run: tell the user and stop.

1. If the note says to send nothing at all (no role in this session, or another task
   was named): tell the user what it says and stop.
2. Call the session-listing tool (load it through tool search if it is not loaded).
   Its first line names this session. If the note says you have no line in
   `sessions.md`, or your line gives another name or short id than that first line,
   rewrite your line first (Joining, step 3 in the rules); replies come back to the
   address on your line.
3. For each role the note gives an address for:
   - The session list shows exactly that name and short id: send the notice from the
     note to that address, unchanged.
   - It does not: send nothing to that role. Never pick a session with a similar name.
4. Tell the user where each other role stands, one line per role:
   - not joined, with the role command that opens it;
   - joined but not in the session list: its terminal is closed, or it was reopened and
     has not rewritten its line. Give `claude --resume <task>-<role>`;
   - pinged, with what the session list says about it (busy or idle).

   Then say that replies appear in this terminal, and that a pinged role which sends no
   reply is waiting in a dialog, a permission prompt or plan mode, or took its role
   before the plugin knew ping: the user looks at that terminal. End your turn.

When a `status` notice comes back, tell the user in one line which role it is from and
what it says. A `status` notice is never answered. It hands you no work: the task
files, not the status text, say whose turn it is.
