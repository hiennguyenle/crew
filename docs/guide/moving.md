# Move a task

To the other tool, to a team that comes later, or to another machine. Back to the [README](../../README.md).

## Moving a task between Claude Code and Codex

A task belongs to one tool at a time. `migrate` moves it to the other one, on the same
machine and in the same checkout, in either direction and as often as you like. Both
tools need crew 1.3.0 or later.

| | From Claude Code to Codex | From Codex to Claude Code |
|---|---|---|
| 1. In the lead's session | `/crew:migrate` | `$crew migrate` |
| 2. In the other tool, opened in the same checkout | `$crew migrate <task>` | `/crew:migrate <task>` |

**Step 1** pauses the team. The lead writes `handover.md` (what you decided that the plan
does not say, what is open, the next step), stops its engineers and QA, and lets the task
go. Codex asks you to confirm in its picker. The lead then prints the folder and the line
for step 2. Until you do step 2 the task waits where it was: `/crew:continue <task>` or
`$crew continue <task>` there takes it back.

**Step 2** moves the task folder (`.crew/<task>` to `.crew-codex/<task>`, or back), makes
that session the lead, and starts a new team from the files. Without a name, the command
lists the tasks that can come over. A start you approved stays approved.

**What stays as it is:** your code. Nothing is committed, pushed or stashed, so work that
is half done is there for the new team. The plan, the checklists, the verdicts and the
evidence move with the folder. The teammates' model and effort were chosen for the other
tool's models, so the new lead asks you once which to use.

**What does not come along:** the conversation and what the teammates remember.
`handover.md` is there for that.

**When the old lead cannot answer** (out of usage, crashed, closed): do step 2 only. The
new session asks you once whether the old terminals are closed, and works from the files
without a new `handover.md`. It does not take a task while a Claude Code session of it is
still running: type `/crew:migrate` in the lead's terminal, or close the task's terminals
first. (If Claude Code runs with `CLAUDE_CONFIG_DIR`, set it for Codex too, or Codex cannot
see that and only asks.) Codex keeps running in the background after its terminal closes,
so for a Codex lead only you can say.

**The old session** has no role on the task any more. It is told so, and the plugin stops
it from spawning a team for the task or writing into its folder.

**What cannot move**, with the reason given and nothing changed: a task with no plan, with
an unconfirmed name, closed, or moved to another machine; one whose name the other tool
uses already; one still in crew's old place or with names from an older crew version
(`/crew:doctor` converts both); and one whose work is in another worktree (open the other
tool there). A task in three terminals is not handed over by its lead: close the three
terminals, then do step 2.

## Handing work over to a team that comes later

`/crew:handoff` (Claude Code) and `$crew handoff` (Codex) write down everything a new crew
team needs and let the work go. The next team can start in the same tool or in the other
one, today or next week. Both tools need crew 1.4.0 or later.

| | You type | What happens |
|---|---|---|
| A plain session, no crew | `/crew:handoff <task>` or `$crew handoff <task>` | It writes the files below from its conversation, then stops. Without a name it suggests some. |
| The lead of a crew task | `/crew:handoff` or `$crew handoff` | The team is paused, every engineer and QA says what only it knows, the lead writes `handover.md`, and all of them stop. |

A plain session leaves four files in the task folder:

| File | For | Holds |
|---|---|---|
| `plan.md` | everyone | a draft: the goal, the requirements, your decisions, what is done and what is left |
| `handover.md` | the lead | what is open with you, the next step, what was learned the hard way |
| `before-crew-engineer.md` | the engineer | what was built and where, how to build and run it, unfinished edits, what failed |
| `before-crew-qa.md` | QA | what was tested and how, and what was not |

**To go on**, close the old session, open the tool you want in the same checkout and type
the line the command printed:

| Handed over in | Go on in Claude Code | Go on in Codex |
|---|---|---|
| Claude Code | `/crew:continue <task>` | `$crew migrate <task>` |
| Codex | `/crew:migrate <task>` | `$crew continue <task>` |

The new lead goes through the draft with you, asks what is open and which model and effort
the teammates use, and starts the engineer and QA only after you approve. A start you had
approved in a crew task stays approved.

Your code stays as it is: nothing is committed, and what is uncommitted is listed in
`plan.md`. The session is told to write no passwords or keys, only where they are kept;
nothing checks that, so look before you pass the files on.

**Interrupted?** If the session closed before it printed `HANDED OVER`, resume it and type
the same command again. If it is gone, type the command with the same name in a new session
of the same tool: it finishes from the files that are there.

**Which command?** `handoff`: the next team comes later, or you do not know yet in which
tool. `migrate`: you go on now, in the other tool. `/crew:restart`: the same team again
after an update. `/crew:onboard`: this plain session itself becomes the lead.

**No crew in that session?** The command needs the plugin in the tool that hands over. If
Codex was open before you installed crew there, close it and reopen it with `codex resume`;
if `$crew handoff` still does nothing, type this instead:

```
Stop working on the code. Write a handover to /tmp/handover.md for another agent that has not seen this chat: the goal, my requirements and decisions, what is done, what is left, the files changed, how to run and test it, known problems, and what you tried that failed. Do not commit anything.
```

Then, in the new session: `/crew Continue the work described in /tmp/handover.md`.

## Teleporting a task to another host

Type `/crew:teleport <host>` in the lead's terminal to move a running task to another
machine, for example `/crew:teleport buildhost`. `<host>` is what you give `ssh`: a
name from `~/.ssh/config`, or `user@host`. Without it, the lead asks you.

1. The task is paused first, as with `/crew:pause`: each engineer and QA writes down
   where it stopped.
2. The lead runs the plugin's teleport script. In this order, it:
   - checks the host: `ssh` logs in without a password, and `git`, `node`, `tmux`, `tar`,
     `claude` and crew at the same version are there. It installs nothing; on a miss it
     stops and says what to set up (`ssh-copy-id <host>` for the login).
   - commits everything in the lead's checkout on a new branch `wip/<task>`, listing the
     files, and pushes it to `origin`. It never commits on your own branch. Untracked
     files go to the remote only after you say yes: the lead shows you the list first.
     Your checkout stays on `wip/<task>` afterwards.
   - on the host: uses the repo at the same path if it is a checkout of the same remote,
     else clones it to `~/<repo name>` (or the path you give: `/crew:teleport <host>
     /path/to/repo`), and checks out `wip/<task>`. A checkout there with uncommitted
     changes is refused.
   - copies the task folder `.crew/<task>` there, with its file times, without this
     machine's session names.
   - starts `claude "/crew:continue <task>"` in a tmux session `crew-<task>` there.
3. When it worked, the lead here stops its teammates and gives its role up. The task
   folder stays here with a `teleported.md`, so `/crew:continue` here says where the task
   went.

Then attach on the other host: `ssh -t <host> tmux attach -t crew-<task>`. Answer there
the folder-trust prompt (on a fresh clone) and the lead's one question whether the plan
is yours. The lead takes the task up, the pause ends, and fresh teammates start from
their standup files: the sessions' conversation memory does not move.

If a step fails, nothing after it runs, the task stays paused here, and the output says
how to fix it. Fix it and type `/crew:teleport <host>` again: it goes on where it stopped.
Up to the copy you can also type `/crew:continue` to go on here instead. Once the folder is
copied, this machine lets the task go (`teleported.md`): no role command takes it up here
again until you remove that file. On the other host the lead keeps the task paused until
you have answered its question there. What does not travel: files git ignores (`.env`, build output) and jobs still
running here.
