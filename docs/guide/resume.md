# Pause, come back, go on

Stopping a task, bringing it back, and what to do when it stalls. Back to the [README](../../README.md).

## Pausing a task

Type `/crew:pause` in the lead's terminal when everything should stop for a while: you
step away, you want to rethink the plan, or the machine is needed for something else.

1. The plugin writes `paused.md` in the task folder, and the lead sends every engineer
   and QA a pause notice.
2. Each one finishes the edit in hand, ticks only what is done, writes its standup file
   saying exactly where it stopped, and replies `paused`. A job it already started (a
   build, a flash, a soak) runs to its end; its result waits in the session.
3. The lead tells you who is paused and where each one stopped.

While the task is paused the plugin holds everyone, whatever they are asked: the lead
spawns nobody and sends no notice but pause and carry on; an engineer or QA runs no
shell command and edits neither a file outside the task folder nor a workspace's code
inside it. The lead still answers you and reads files. The sessions stay open and keep their memory; idle, they cost nothing. The
dashboard, the board and the status-bar line show `paused`.

With two teams at work in one repo, a pause holds its own team only: the plugin knows
the task of a teammate in its own pane from the brief that teammate opened. One limit:
a pane teammate that has not opened its brief yet is held by the one paused task of
its repo, whichever team it is on, and by none while two tasks are paused.

Type `/crew:continue` in the same lead's terminal to go on: the plugin removes
`paused.md`, the lead sends everyone `carry on`, and each picks up from its standup file
and checklist. If the lead's session is gone, `/crew:continue` in a new session takes the
task over as usual and ends the pause; the teammates it spawns start from their standup
files.

## Coming back to a task

- **Reopen a closed session:** `claude --resume battery-fix-engineer`, or
  `claude --resume <session id>` with the id from `sessions.md`. The role comes back by
  itself, and the session updates its line in `sessions.md`.
- **Or start fresh in that role:** open a new terminal and type the role command again.
  The session reads the task folder, tells the others it joined, and the task carries
  on from where the files say it stands.
- **After `/compact`:** the role comes back by itself.
- **After `/clear`:** the role is gone. Type the role command again.

## Coming back in team mode

- **After `/compact`:** the role and the team come back by themselves.
- **After switching accounts, or with a forked session:** in a fresh terminal run
  `claude --resume <task>-lead`. If the session belongs to the other account, Claude Code
  asks; choose "Copy to <account> and continue". The copy is a new session, and with its
  first prompt it takes the lead role and the name `<task>-lead`, also while the old lead
  still runs. The engineer and QA cannot follow: they take orders only from the session
  that spawned them. So the copy spawns its own, from the task files, and the cmux split
  opens with that spawn. If it has not, type `/crew:continue` in the copy: in a session
  that already leads the task it spawns every engineer and QA its team lacks. The old lead is told to stop its teammates: its spawns, its
  notices to them and its writes in the task folder are refused from then on. Close its
  terminal and its engineer and QA panes; until then two crews work on the task.
  A `claude -p` or SDK fork takes nothing.
- **The lead's session is open twice** (`claude --resume <task>-lead` while the old
  terminal still runs it, on the same account): the old process holds the team, and its
  engineer and QA take orders only from it. The new one is told so with its next prompt,
  and the lead asks you once whether to bring the team here. On yes it runs one plugin
  command: it stops the old process and its teammates (an edit in hand there is cut off),
  sets the old team file aside, and gives the spawn requests; the lead spawns the engineer
  and QA in this process, and they carry on from the task files.
- **After the lead's terminal was closed:** open a terminal in the repo, start
  `claude` and type `/crew:continue`. It lists the repo's tasks that QA has not passed
  and where each stands (start, checklists, implementation, QA verdict). With one
  such task, or with a name (`/crew:continue battery-fix`), the session becomes the
  lead, reads the task files, and spawns the engineer and QA again. With several
  it shows the list and you choose; each further task needs its own terminal.
  On a task that has passed it spawns nobody: the lead gives you the closing report,
  and spawns again only when you ask for more.
  - Nobody's conversation comes back this way: all three carry on from the task
    files, and a role has lost what it had in mind in the middle of a step. To keep
    the lead's conversation, run `claude --resume battery-fix-lead`
    instead and type `/crew:continue` there: it then only brings back the engineer and
    QA.
  - A task whose lead is running in another terminal is not taken: the command
    stores nothing and names the session that leads it. Close that terminal first.
    `/crew <task>` and `/crew:onboard <task>` refuse such a task the same way.
    Typed without a name, the command does not take a task either whose lead's
    team still lists a teammate.
  - Before it spawns, the lead asks you once if another session still holds the
    task or the task was run in three terminals. Close those first: two crews on one
    task write over each other. If you say that another session still holds the
    task, this one gives it back and holds none.
  - A task from before crew is not in the list: take it over with
    `/crew:onboard <task>` in the session that led it.
  - If an old engineer or QA pane is still open, close it first.
- **After the host went down** (a power cut, a crash, a restart nobody planned): no hook
  runs at that moment, so nothing can be told then. The task files stay as they were
  written. There are two ways back, in a terminal in the repo:
  - `claude --resume <the lead's session id>`, then `/crew:continue`: the old lead comes
    back with its conversation and spawns its engineer and QA again.
  - `claude`, then `/crew:continue <task>`: the new session becomes the lead from the
    task files. It asks you first whether the old lead's terminal is closed.

  Crew shows what to type, in two places:
  - **At a normal exit** of a lead whose task is not finished, below Claude Code's own
    lines:
    `Crew task <task> is not finished. To bring the crew back: claude --resume <session id>, then type /crew:continue`.
    Claude Code puts a line `SessionEnd hook [...] failed:` above it. That is how it
    shows a hook's line at exit: nothing failed.
  - **At the next start** of `claude` in that repo, for each unfinished task whose lead
    is not running:
    `Crew task <task> has no lead running. To bring the crew back: claude --resume <lead's session id>, then type /crew:continue. Or type /crew:continue <task> in this session.`
    It names three tasks at most, costs no model turn, and shows at each start until
    the task has a lead again, is closed or is removed.

  After a restart the old lead's process number can belong to another program. A process
  that started after the session's record is not read as that session, so a number
  alone holds no task, and `/crew:continue <task>` is not refused because of it.
  An engineer or QA that joins a task with its checklist on file is told to look at what
  is on disk for its first open step (`git status`) and to keep what is there and right.

  Limits: Codex leads and tasks run in three terminals get neither line. Crew does not
  repair files that a power cut damaged: an empty `plan.md` reads as "start not
  approved", an empty checklist as "not reviewed". A lock file that a cut-off git command
  left behind (`.git/index.lock`) is yours to remove.

  On Linux the rule leans on the host's clock. If the clock is set forward by more than
  5 seconds while a lead runs (a paused virtual machine, a large time correction), that
  lead reads as not running. `/crew:continue <task>` and `/crew <task>` in another
  session are then not refused: they ask first whether the old terminal and its panes
  are closed. Answer no while that lead is at work.
- **A pane was closed by hand, or a role is stuck:** tell the lead. It stops that
  teammate and spawns it once more.
- **The team cannot be brought back** (agent teams changed, or are off): the task is
  not lost. Open three terminals and type the three role commands for the same task.
  Each role reads the task folder and carries on. Use one way at a time.

## Restarting for an update

When Claude Code says "✔ Update installed · Restart to update", type `/crew:restart` in
the lead's terminal of a team:

1. The task is paused, as with `/crew:pause`: each engineer and QA writes where it
   stopped in its standup file and replies "paused".
2. The lead stops each teammate.
3. A few seconds later the lead's own terminal starts a fresh
   `claude '/crew:continue <task>'`, which runs the new version. You type nothing. In tmux
   the pane is replaced; in cmux 2 (a tab on this machine or a `cmux ssh` terminal) the old
   `claude` is ended and the new one is started at the same shell prompt. That lead takes the
   task over, ends the pause and spawns the engineer and QA again; they carry on from the
   task files. The new sessions start without the old conversations: what matters is in the
   task files.
4. The new lead gets the options you started the old one with, `--model`,
   `--permission-mode` and `--dangerously-skip-permissions` among them. The lead names
   the ones it kept and the ones it could not. In tmux on a Mac, options that come after the
   prompt or hold more than one word are not kept.
5. In any other terminal nothing can type for you. The lead gives you two steps: type
   `/exit`, then run the line it prints.

A task in three terminals is not restarted this way: in each terminal type `/exit`, then
`claude --resume <that session's id>` (the id is in `/status`); each one rejoins by itself.

## The next task in the same session

A lead's session holds one task. When that task is closed (QA passed, and the lead wrote
`done.md` and gave you the closing report), `/crew:new-task` opens the next one in the
same terminal. The lead keeps the conversation: what it learned about the code, and what
you decided and prefer.

```
/crew:new-task                      # the lead asks what the task is; working name "task" (task-2 if taken)
/crew:new-task battery-icons        # a name
/crew:new-task now make the frog blink when the battery is low
```

The new task is named as with `/crew`: a name is taken as it is; a request, or nothing,
gives a working name, and the lead asks you for the real one when the plan is ready.

- The closed task stays as it is, in its folder. The lead reads it and never writes to it.
- The new task has its own folder, requirements, `plan.md` and start approval. Nothing
  of the old plan or its approvals counts for it.
- Nobody of the old team comes along: while an engineer or QA of the closed task is
  still on the team, the command is refused, the lead stops them, and you type it
  again. The new ones are spawned after you approve the new start.
- The session takes the new task's title, `<task>-lead`.

It is refused, with the reason, when the task is not closed yet (the lead closes a task
QA passed, then you type it again), when the task is paused or its folder is gone, in an
engineer's or QA's session, for a task run in three terminals, and for a name that a
task or a crew command already has. A
task that has nothing to do with this one is better started in a new terminal with
`/crew`: it does not carry this conversation along.

## Several tasks at once

The task name is the key. Each task has its own three sessions and its own folder, and
tasks never talk to each other:

- A session holds one role on one task. For another task, open new terminals, or run
  `/clear` in a session and then the role command for the new task. A second role
  command in a session that still holds a role is refused.
- A role session cannot message a session that belongs to another task, in any form.
  The plugin blocks the send. Crew notices are held tighter still: they go only to
  the session listed for the role in the sender's own `sessions.md`, by short id.
- If a notice for another task does arrive (for example from a stale `sessions.md`
  line), the receiving role does not act on it and tells you.

## When something stalls

After every handoff a role tells you what it sent, to whom, and what should appear
next. If that does not appear, look at the terminal it named.

| What you see | Why | What to do |
|---|---|---|
| A role says another role cannot be reached | That terminal is closed | Reopen it (`claude --resume <task>-<role>`) or type its role command in a new terminal |
| Nothing happens after a notice was sent | The receiving session is waiting in a dialog or a permission prompt | Answer the dialog in that terminal |
| Same, and no dialog | The receiving session is in plan mode | Switch it out of plan mode; role sessions must never be in plan mode |
| Engineer or QA says "start the lead first" | It was opened before the lead | Open the lead; it finds them in `sessions.md` |
| Everyone has joined and nobody moves | You have not approved the start | Approve it in the lead's terminal |
| You cannot tell where the task stands | A handoff may have gone nowhere | Type [`/crew:status`](progress.md#status-ask-the-lead) in the lead's terminal for what the files show, or [`/crew:standup`](progress.md#standup-where-the-task-stands) to ask every role |
| A role says the plugin blocked a message | It addressed a session outside its task, or by a stale name | Let it re-read `sessions.md`; a reopened role has a new short id there (its session id stays the same) |
| A role asks for permission to read the task folder | The session is in manual or accept-edits mode, and the folder is not under its own (a subfolder, a linked worktree, or an older task in `~/.crew`) | Allow the folder for the session |
| A role asks for permission to read `RULES.md` or a file in `rules/` beside it | The session is in manual or accept-edits mode, and the plugin's folder is not in your repo. A part of the rules is read when its moment comes (a pause, a standup), so the question can come in the middle of a task | Allow the plugin's folder for the session, not the one file |
| "This session already holds the … role" | A session works one role on one task | Open a new terminal, or `/clear` and retype |
| The engineer or QA warns about its model | The session runs a different model from the one the role expects | `/model`, or carry on |
| QA reports `Verdict: blocked` | It could not run the repo's tests | Tell QA how to run them, or document it in the repo's `CLAUDE.md` |
