# /crew:continue and a lead that is running: design

Status: the user chose "Fix the bare continue" on 2026-12-07: the bare form, and a
declined takeover giving the role back. The refusals of the named form, of `/crew <task>`
and of `/crew:adopt <task>` are my additions (see My calls) and are named in the ship
question.

## Intent

On builder-105 the user typed `/crew:continue` with no task name in the session of an
old task. Crew knew one unfinished task in that repo, another one, whose lead and team
were working in another terminal. The command stored the session as a second lead of
that task and only then asked whether to take over. The user said no; the record
stayed. Every later `/crew:continue <task>` in that session was refused, and after a
compaction the session would have been told to spawn a second crew on the running task.

## Goals

- `/crew:continue` with no name never takes a task whose lead is running, or whose
  lead's team still lists teammates. It stores nothing and says where the task runs.
- `/crew:continue <task>` is refused while that task's lead is running. Nothing is
  stored and nothing is asked: the answer is known.
- A session that took a task, asked the user, and got a no, gives the role back.

## Non-goals

- Reading tasks of the old `workflow` plugin (`~/.workflow`). The user chose not to.
- Dropping the records of sessions that have ended.

## Anti-goal

A takeover the user wants becoming harder: with the old lead's terminal closed, the
named command works as today, with one question.

## Approaches

1. **Know that the lead runs (chosen).** Claude Code keeps one file per running
   session, `<config>/sessions/<pid>.json`, with its session id. A lead is running when
   such a file names it and that pid is alive. Exact, and the same in tmux, cmux or a
   plain terminal.
2. Guess from tmux panes or from how recently the task folder changed. Misses a lead
   outside tmux and a lead that waits for the user.
3. A bare continue never takes a task that has any other lead record. Safe, but an old
   record is always there after a normal close, so the bare form would stop working.

## Design

- `running(sessionId, env)` in `continue.js`: approach 1. Any unreadable file counts
  as not running.
- `resolve()`:
  - no name, one unfinished task, and another lead of it is running or its team file
    lists a teammate: a note, nothing stored. The note names the session, says how to
    move the task here (close that terminal, then the named command), and shows the
    list, with a line that a task that ran without crew is taken over with
    `/crew:adopt <task>`.
  - a name, and another lead of that task is running: a note, nothing stored.
  - otherwise as today: the role is taken, and `ASK FIRST` is in the note when another
    lead record exists.
- `leave(sessionId, env)` in `continue.js`, run as `node continue.js leave <id>`: removes
  the session's lead record only when the session holds a team lead's record, its team
  lists no teammate, and another session leads the same task. The `ASK FIRST` line and
  the continue skill tell the lead to run it on a no.
- The not-found note names `/crew:adopt` too.
- After the final review: the way back is given only to a session that did not hold the
  task before the command, and `/crew <task>` and `/crew:adopt <task>` refuse a task whose
  lead is running, as the named continue does.
- Version 0.28.1.

## My calls

- Beyond what the user picked: the named continue, `/crew <task>` and `/crew:adopt <task>`
  are refused while the task's lead is running. Each of them stored the same second lead
  record; with the lead known to run there is nothing to ask.
- The team file counts as "running" only for the bare form. It can outlive a lead that
  was killed; a wrong yes there costs one typed task name, on the named form it would
  lock the task.
- A pid that was reused after a crash reads as running. Not handled.
- The role is given back by a script the lead runs, not by the hook: the hook does not
  see the user's answer.

## Checks

Unit tests for each branch above; one live run with two scratch sessions.
