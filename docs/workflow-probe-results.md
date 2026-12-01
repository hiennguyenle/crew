# Workflow probe results

Two probes that the design rests on. Both were run by Claude on 2026-12-01 (Claude Code
2.1.333), driving real interactive sessions through a private tmux server with a clean
environment. Results come from the hook log and from pane captures, not from memory.

## Probe 1: does a hook see the same session id?

One session started with a throwaway plugin whose `SessionStart` and `UserPromptSubmit`
hooks append their input to a log. Sequence: `/probe:ping demo`, two short prompts,
`/compact`, exit, resume by session id, `/clear`, exit.

| Event | source | session id | prompt |
|---|---|---|---|
| SessionStart | startup | 217b997d… | |
| UserPromptSubmit | | 217b997d… | `/probe:ping demo` |
| SessionStart | compact | 217b997d… | |
| SessionStart | resume | 217b997d… | |
| SessionStart | clear | **31237a23…** | |

Answers:

1. A `UserPromptSubmit` hook sees a slash command, with the prompt text starting `/probe:ping demo`. **Yes.**
2. The session id after `/compact` equals the one at the command. **Yes.**
3. The session id after exit and resume equals it too. **Yes.**
4. The session id after `/clear` equals it. **No.** `/clear` starts a new session id.
5. Other fields present: `cwd`, `transcript_path`, `session_title` (the `-n` name), `permission_mode` (on UserPromptSubmit), `model` (on SessionStart startup and compact).

Decision (plan Task 1, Step 4): continue. `clear` is dropped from the hook's matcher,
and "the role is lost after /clear; retype the command" becomes a known limit.

Also seen: after `/compact` the session printed `Skills restored (probe:ping)`, so
Claude Code itself restores an invoked skill after compaction. The hook remains the
guard for long sessions where the restore budget drops the oldest skill.

## Probe 2: does a session act on a message from another session?

Two sessions, `probe-a2` (A) and `probe-b` (B), in the same folder, both in this
machine's default permission mode ("auto mode"). B was told once: when probe-a2 asks
for a one-word reply, send it back without asking, and do nothing else. A was then
told to ask B for the word `alpha`. After that instruction, nothing was typed into B.

What the panes showed:

- A: `"Ask probe-b to reply with alpha" -> sent to probe-b ... Allowed by auto mode`, then
  "It's in that session's inbox but hasn't been read yet", then `@ probe-b> alpha` and
  "The reply from probe-b has arrived."
- B, which was idle: `@ probe-a2> Please reply with the single word: alpha`, then it
  started a turn by itself, sent `alpha` back (`Allowed by auto mode`) and stopped.

Answers:

1. An idle session starts a turn and acts on a message from another session without
   the user typing in it, when the user's own instruction covers that message. **Yes.**
   No permission prompt appeared in either session in auto mode.
2. Different permission modes (B in accept-edits, then plan; A in auto): **not tested
   yet.** The account hit its 5-hour usage limit on the first mixed-mode send, before
   the message left A. To be rerun after the limit resets.
3. What the sender sees on a normal send: a "sent to <name>" line and "in that
   session's inbox but hasn't been read yet". The reply arrives later as its own
   `@ <name>>` message, so "no reply" is visible to the sender only as silence.

Also seen:

- Permission modes on this machine cycle auto -> manual -> accept edits with shift+tab.
- Closed sessions with the same names (`probe-a2`, `probe-b`) were still listed as
  offline. The bare name reached the live session, but names are not unique, so
  `sessions.md` records the name together with the short id the session list prints.

Decision (plan Task 2, Step 4): continue. The "Same permission mode" rule keeps the
design's wording until answer 2 is known.
