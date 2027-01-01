# Rules, settings and limits

What the plugin holds in code, what rests on instructions, and what you can set. Back to the [README](../../README.md).

## What is enforced, and how

Checked by the plugin's hook, in code:

- A role command without exactly one valid task name is refused.
- A session keeps one role on one task, and the way it started (three terminals or a team).
- A task file of more than 50 KB is not read whole by a lead, engineer or QA: [the brief](files.md#the-brief-a-long-task-stays-small).
- `/crew:doctor` changes only two keys of your settings file, only after you
  confirm, and never from an engineer's or QA's session.
- Team mode: `/crew <task>` stores nothing while agent teams are off. The engineer
  and QA cannot be spawned before `plan.md` carries `Start: approved by the user`,
  while the lead is in plan mode, or a second time under a name that is on the team.
- The start approval is written by the plugin, not by the lead. The lead asks
  `Start Crew task <task>?` in a question dialog; when you pick Start, the plugin writes
  `Start: approved by the user`. The question is refused while the plan has no goal and
  "Done when" items, and so is the lead's own edit that would write the approval. One
  limit: the lead has a shell, and a line written through the shell is not stopped.
- The lead cannot write a new plan change without its `For:` line, or `done.md` while
  an item is open or a clean-up file is owed. Written through the shell instead, such a
  `done.md` does not close the task while an item is open or a clean-up file is owed,
  and the lead is told about such a change.
- Team mode: a team has at most 5 engineers and 2 QA, under fixed names, and a
  teammate beyond the first pair (`engineer-ben`, `qa-tess`) is spawned only when a
  part or a plan change in `plan.md` names it.
- Team mode: a notice goes to the team name of the role it names, under the sender's
  own role. A teammate cannot open a question dialog to you.
- A crew notice can only be sent by a session that holds a role, for its own task,
  under its own role, to the session its task lists for the target role, pointing at a
  file in its task folder.
- A role session cannot send any message to a session listed for another task.
- The lead, and any subagent of its own, cannot edit or create a file outside the
  task folder (its plan-mode plan and its memory excepted). Every message you type to
  the lead carries a one-line reminder that it plans and hands the work on.
- The engineer's and QA's sessions cannot open a question dialog to you. Only the
  lead's can.
- While a task is paused (`/crew:pause`): the lead cannot spawn an engineer or QA or
  send any notice but pause and carry on, and an engineer or QA cannot run a shell
  command or edit a file outside the task folder or a workspace's code inside it.
- An engineer or QA cannot edit or create a file outside the task folder and its work
  area, or a file of a git checkout inside them (a workspace), until the lead
  approved its checklist: its own one, `impl-checklist.md` or `test-checklist.md`, or
  the one that carries its name. The last verdict in that file counts, so a rejected
  review of a plan change holds the teammate's other work too, until the steps are
  fixed and approved. In Claude Code an engineer is refused again while the steps of a
  plan change of its own wait for the lead's approval and it has nothing else approved
  to build. An engineer that has no part of the first build is held for its first
  change only. Each refusal names what to do next. The limits: a file changed through a
  shell command is not stopped; nothing is held before the start is approved; and the
  plugin knows a teammate in its own pane only from the first brief of its role that
  teammate opened with the Read tool, so an edit before that is refused with one line
  that asks for the read. Where `CREW_HOME` is set to a path without `.crew` in it, or
  a team's task folder lies in such a place, a read there does not reach the plugin,
  and a pane teammate it has not placed is not held. The same where a teammate's
  terminal has another `CREW_HOME` than its lead and the task lies in the lead's: the
  plugin cannot place that teammate, so it holds none that it has not placed.
- The role and the task folder are given back to the session after resume and compaction.

Followed by the roles from their instructions:

- The other gates and the ownership rules in [the flow](start.md#the-flow-step-by-step).
- Acting only on notices for their own task from a session listed for it.
- Never approving a checklist or a report from a message.
- Not building a wish that you type to a teammate.
- With several engineers: each staying inside the files of its own parts, and QA
  running only when every engineer is done. The plugin knows which teammate a session
  is, but not whose part a file belongs to, so it cannot hold this.
- The lead's estimate of the team size. The plugin holds who may be spawned,
  never whether the split was wise.
- The lead running nothing itself. Shell commands are not blocked, because the
  lead needs the shell to read the diff: a build, a flash or a file changed
  through the shell is held by its instructions and the reminder only.

The full rules the roles read are in `crew/RULES.md`. The parts that are read only when
their moment comes are in `crew/rules/`: requirements, three terminals, standup and
estimation, pause, onboard, clean-up, and more than one engineer or QA.

## Settings and limits

- **Models and effort:** the lead runs on whatever model and effort its session has.
  On a team (`/crew`) you choose for the engineers and QA. Say it in the request
  (`/crew fix the login bug, engineer on sonnet with high effort`), or wait: when the
  requirements are clear the lead suggests a model and effort for this task, and you pick.
  The models are `opus` (the newest one), `sonnet`, `haiku` and `fable`; the effort is
  `low`, `medium`, `high`, `xhigh` or `max`. The choice is a line of `plan.md`,
  `Teammates: sonnet high` or `Teammates: engineer opus high, qa sonnet medium`, so it
  holds after a restart, a teleport and a new lead. The default is Opus 5.6 with medium
  effort, and it fills in what you leave open: `Teammates: high` is Opus 5.6 with high effort. The plugin refuses a spawn with anything else than the line says.
  You can change it at any time: tell the lead. A teammate that is running keeps its model
  until the lead stops it and spawns it again. Only the environment variable
  `CLAUDE_CODE_EFFORT_LEVEL` still wins: Claude Code puts it above everything.
  In three terminals a role does not switch the model: the engineer and QA warn once
  when their session runs a different model from the one they expect.
- **Permission mode:** use the same mode for all three sessions, never plan mode.
- **`CREW_DOCTOR_SETTINGS`:** points `/crew:doctor` at another settings file
  than `~/.claude/settings.json`. Meant for testing.
- **`CREW_HOME`:** names another folder than `~/.crew` for the tasks from before 0.22.0,
  and for a task whose repo cannot hold a `.crew`. It no longer moves new tasks out of
  the repo. It must be the same for every session.
- **Session names:** the role command replaces any name you gave with `-n` or `/rename`.
- **One machine:** the roles reach each other only on the same machine.
- **Other skills:** a role may use other installed skills as its method. The role's
  files, gates and limits win over them.
- **No commits:** no role commits or pushes unless you ask it to.
- **Team mode is built on an experimental feature.** Agent teams may change. Teammates
  are not restored when the lead's session ends. In a pane, the engineer and QA
  run on the plugin's agent definition instead of Claude Code's default system prompt.
  For a teammate in its own pane the plugin checks a notice against its task folder
  once that teammate opened its brief; before that, only the notice's form and address.
