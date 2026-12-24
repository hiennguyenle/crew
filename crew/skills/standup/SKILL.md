---
name: standup
description: Collect where every role on this session's crew task stands, and report it to the user.
disable-model-invocation: true
---

Hold a standup for this session's crew task. $ARGUMENTS

Like a daily standup: every role says what it has done, what it is doing and what is
still pending, and the lead gives the user one summary. It is held in the
lead's terminal. It is read-only: it starts no step, approves nothing and changes
no task file except the standup files. The rules say what each role does
("Standup", in `rules/standup.md`: the note gives its path).

A note above this text, starting `CREW STANDUP`, names this session's task and
role, the standup files, each other role's address and the exact notice to send it.
Work only from that note. If the note is missing, the plugin's hook did not run: tell
the user and stop.

1. If the note says to send nothing at all (this session is not the lead, holds
   no role, or another task was named): tell the user what it says and stop.
2. Call the session-listing tool (load it through tool search if it is not loaded).
   Its first line names this session. If the note says you have no line in
   `sessions.md`, or your line gives another name or short id than that first line,
   rewrite your line first (Joining, step 3 in the rules); reports come back to the
   address on your line.
3. Write your own report to the path the note gives, in the form the rules give.
4. For each role the note gives an address for:
   - The session list shows exactly that name and short id: send the notice from the
     note to that address, unchanged.
   - It does not: send nothing to that role. Never pick a session with a similar name.
5. Tell the user, one line per other role: not joined (with the role command that
   opens it); joined but not in the session list, so its terminal is closed or it was
   reopened and has not rewritten its line (`claude --resume <task>-<role>`); or asked,
   with what the session list says about it (busy or idle). Say which roles still owe
   a report, and that one which does not answer is waiting in a dialog, a permission
   prompt or plan mode, or took its role before the plugin knew the standup. Then end
   your turn. Ask the user nothing and open no dialog until the summary is given: a
   session in a dialog receives no reports.
6. Each time a `standup report` notice arrives, read the file it points at. While a
   role you asked still owes its report, tell the user in one line who reported and
   who is still owed.
7. When every role you asked has reported, or the user asks for the report now, close
   the standup as the rules say (Standup, step 3): write the summary file, give the
   user the report, and send each role that reported the `standup summary` notice.
   If you asked no role, close it right after step 5.

On a team (the note says "as the lead of a team"): skip step 2, there is no
`sessions.md`. In step 4 send each notice to the name the note gives, such as
`engineer-alex` or `qa-quinn`, unchanged. A role the note calls not spawned gets nothing: in step 5 say it is
not spawned, and that you spawn it once the start is approved. In step 7 send no `standup summary`
notice: on a team the report for the user ends the standup.
