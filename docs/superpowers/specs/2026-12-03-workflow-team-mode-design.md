# Workflow team mode: design

Date: 2026-12-03. Plugin version at the time of writing: 0.11.0. Target: 0.12.0.

## Intent

Today a developer opens three terminals and types three role commands. Claude Code's
agent teams let one session (the lead) open teammates, as tmux panes, by itself.

New way to start a task:

```
/workflow <task>
```

The session becomes the principal engineer. It collects the idea and the requirements
and works out the plan with the user, alone. Once the user approves the start, the
principal creates the engineer and QA itself, and the flow runs as it does today.

Why: one command and one terminal instead of three, and nobody exists to hand work to
before the user and the principal agree on the task.

## Goals

- `/workflow <task>` in one session. No other terminal is opened by hand.
- The engineer and QA are created only after `plan.md` carries
  `Start: approved by the user`.
- The same task files, flow, gates, review rules, question channel, standup and
  cleanup as today.
- The guards hold in team mode: the start gate, "only the principal asks the user",
  and the notice form.
- The three-terminal commands keep working unchanged. The existing 74 tests pass
  without edits.

## Non-goals

- Using the team's shared task list (`TaskCreate` and the like). The task files stay
  the only record.
- Running one task both ways at the same time. A task is worked either by a team or
  by three terminals. Switching is allowed between sessions (see "If the team cannot
  be brought back"), and the plugin does not police it beyond one session.
- Restoring a teammate's conversation after the principal's session was closed.
- Switching agent teams on for the user. A plugin cannot.

## Anti-goals

- An engineer or QA that exists before the user approved the start.
- A task that cannot be continued after the terminal was closed.
- Team mode quietly falling back to ordinary subagents when agent teams are off.
- Any change in behaviour for a task run with the three role commands.

## What is proven (Claude Code 2.1.335, live, 2026-12-03)

| Fact | Evidence |
|---|---|
| With `CLAUDE_CODE_EXPERIMENTAL_AGENT_TEAMS=1` and the lead inside tmux, the lead spawns teammates as panes of the same window by calling the `Agent` tool with a `name` | panes `%1`, `%2` next to the lead's `%0`; hook log `tool: Agent, name: engineer, subagent_type: teamprobe:eng, model: haiku` |
| A plugin agent definition can be the teammate's type; its body and `model` apply | teammate of type `teamprobe:eng` began its first message with the token its definition demands |
| Teammates and lead message by plain name | `SendMessage to: "qa"`, `to: "team-lead"` |
| Two teams on one machine with the same teammate names stay separate | team A's `qa` received `TOKEN-A`, team B's `qa` received `TOKEN-B`, at the same time |
| Plugin hooks run inside teammates | `SessionStart`, `PreToolUse`, `TeammateIdle` logged from each teammate |
| No `UserPromptSubmit` fires in a teammate for its spawn prompt | none logged |
| Split panes: a teammate has its own session id, and `agent_type` is its definition's type | `sid 93dfce2b`, `agent_type: teamprobe:eng`, no `agent_id` |
| In-process (no panes): a teammate shares the lead's session id, has an `agent_id`, and `agent_type` is its **name** | `sid 238639f0` (the lead's), `agent_id: aengineer-…`, `agent_type: engineer` |
| A split-pane teammate's question dialog opens in the lead's pane | "Permission request sent to team leader"; the dialog appeared in the lead's pane |
| A hook deny stops that dialog before it reaches the lead | tool result `PreToolUse:AskUserQuestion hook error: PROBE-DENY…`; no dialog anywhere |
| An in-process teammate has no question tool at all | "no AskUserQuestion tool is available" |
| A hook deny on `Agent` stops a spawn | "the spawn was refused by a hook … It never started" |
| The hook process sees the flag when it is set through settings `env` | `CLAUDE_CODE_EXPERIMENTAL_AGENT_TEAMS=1` in the hook's environment, lead and teammates |
| A plugin skill named like its plugin runs from the bare command, and the hook sees the bare form | typing `/teamprobe hello-args` ran `teamprobe:teamprobe`; hook prompt `/teamprobe hello-args` |
| No built-in `/workflow` command exists | the menu for `/workflow` lists only this plugin's skills |
| Closing the lead stops its teammates | exit dialog "The following will stop when you exit: teammate …"; panes closed, team folder removed |
| A teammate starts in the lead's permission mode | teammate started with `--permission-mode auto` |
| Spawning a second teammate under a name that is alive is not refused: it is renamed | second `engineer` became `engineer-2`, a second live teammate |
| The team file lists the live teammates by name, and a teammate that shut down is removed | `~/.claude/teams/session-<first 8 of the lead's session id>/config.json`: after the first `engineer` shut down, members were `team-lead` and `engineer-2` |

From the documentation, not run: `/resume` does not bring teammates back; a teammate
spawned while the lead is in plan mode starts in plan mode; in split panes the agent
definition's body replaces the default system prompt, in-process it is appended.

## Approaches

1. **Agent teams with plugin agent definitions (picked).** The principal is the team
   lead and spawns `engineer` and `qa` from the plugin's own agent definitions. Panes,
   naming, messaging and "prompts appear in the lead's terminal" come from Claude
   Code. Costs: an experimental feature the user must switch on, and teammates are
   not restored after the lead is closed.
2. **The plugin drives tmux itself.** `/workflow <task>` runs `tmux split-window`,
   starts `claude` in each pane and types the existing role commands. No experimental
   flag, and the three-session flow is reused as it is. Costs: the plugin scripts the
   user's terminal and sends keystrokes, works in tmux only, and breaks whenever a
   start-up dialog (trust, login) appears in a pane.
3. **Ordinary subagents.** No flag needed. Costs: no panes, the user cannot watch or
   talk to the engineer and QA, they cannot message each other, and they do not stay
   alive between steps.

The user asked for agent teams by name and chose to add team mode beside the
three-terminal flow rather than replace it.

## Design

### The command

- New skill `workflow/skills/workflow/SKILL.md`, name `workflow`, so the command is
  `/workflow <task>`. The hook accepts `/workflow <task>` and
  `/workflow:workflow <task>`.
- The hook treats it as the principal's role command with one more fact in the role
  record: `{ role: 'principal-engineer', task, cwd, dir, mode: 'team' }`. As today it
  creates the task folder, names the session `<task>-principal-engineer`, and hands
  over `Task folder:` and `Session id:`.
- Its note also hands over the two spawn requests ready-made (teammate name, agent
  type, and the spawn prompt with the absolute paths of the task folder, `RULES.md`
  and the role text), so the principal builds none of it by hand.
- Agent teams off (`CLAUDE_CODE_EXPERIMENTAL_AGENT_TEAMS` is not `1` in the hook's
  environment): nothing is stored. The note says team mode is not available, how to
  switch it on, and that the three role commands work without it.
- A missing or invalid task name is refused exactly as for the role commands.
- **The mode belongs to the session and is fixed with its role.** A session that holds
  a role is refused any role or team command that differs in role, task or mode. So
  `/workflow:principal-engineer X` in a team principal's session is refused (it would
  drop team mode), and `/workflow X` in a three-terminal principal's session is
  refused. Repeating the very same command is accepted and changes nothing.
- `/workflow X` in a fresh session for a task that already has files is the intended
  way back when the old session cannot be resumed: the new principal reads the task
  folder and carries on. No marker is written to the task folder.

### The principal in team mode

The skill text is the team-mode difference plus a pointer to the principal's existing
role text and the rules, which stay the single source:

1. Plan with the user. Nobody else exists yet. `plan.md` starts with
   `Start: not approved`.
2. Ask the user to approve the start. On approval, set
   `Start: approved by the user`.
3. Spawn `engineer` (type `workflow:engineer`) and `qa` (type `workflow:qa`) with the
   spawn prompts from the note. Never while in plan mode.
4. Run the flow as the rules say, with the team's addresses.

### The engineer and QA

- New agent definitions `workflow/agents/engineer.md` and `workflow/agents/qa.md`
  (types `workflow:engineer`, `workflow:qa`), `model: opus`, no tool limits.
- The body is short and holds what must survive a compaction, because in split panes
  it is the teammate's system prompt: the role, who owns product code and tests,
  follow `plan.md` and the principal, never ask the user, the gates as facts in the
  files, the three addresses, the notice form, and "your spawn message names the task
  folder, the rules and your role text: read them first; if you no longer have them,
  ask `team-lead`".
- The full role text stays in `skills/<role>/SKILL.md` and is read from the path in
  the spawn prompt.

### Rules: one new section, "Team mode"

It lists only what differs from the three-terminal flow:

- No "Joining", no `sessions.md`, no `joined` notice.
- The addresses are `team-lead` (the principal), `engineer` and `qa`, and nothing else.
- A received notice counts when its `task=` is your task, it comes from one of those
  three, and its file is inside the task folder.
- Claude Code wakes the principal whenever a teammate goes idle. That text is not a
  notice and approves nothing: the files say where the flow stands.
- A role that cannot be reached: the principal spawns it again (the start is already
  approved in `plan.md`). The engineer and QA tell `team-lead`.
- After the principal's session is reopened the teammates are gone. The principal
  spawns both again, and each reads the task folder and carries on from the files.
- Standup: same reports and files; "not joined" means "not spawned".
- Permission prompts and nothing else from a teammate may appear in the principal's
  terminal. Questions still go through `questions-<role>.md`.

### The hook: a branch beside the existing paths

1. **Team command** in `onPrompt`, as above.
2. **Which role a hook call belongs to.** Before any role-record lookup:
   - `agent_type` is `workflow:engineer` or `workflow:qa`: that role (split panes).
   - `agent_id` is set, `agent_type` is `engineer` or `qa`, and the session's role
     record has `mode: 'team'`: that role (in-process; such a call carries the
     principal's session id and must not pass as the principal).
3. **Spawn gate.** `PreToolUse` also matches `Agent`. In a session whose record has
   `mode: 'team'`, a call whose `name` is `engineer` or `qa`, or whose type is
   `workflow:engineer` or `workflow:qa`, is denied unless: name and type pair up
   (`engineer` with `workflow:engineer`), `plan.md` carries
   `Start: approved by the user`, the session is not in plan mode, and the team file
   lists no member of that name yet. Without the last check a second spawn would
   create `engineer-2`: a second engineer in the same checkout, under a name no guard
   knows. The team file is found from the principal's session id; when it does not
   exist there is no team yet and the spawn is allowed. Other `Agent` calls, and
   every session that is not a team-mode principal, are left alone.
4. **Questions.** A call that belongs to a teammate role is denied the question
   dialog, with the route through `questions-<role>.md`.
5. **Notices.**
   - From a teammate role: the header form, `from=` its own role, and the address must
     be the target role's team name. (A split-pane teammate has no role record, so its
     task and folder are not checked by the hook.)
   - From a team-mode principal: `task=`, `from=`, the address must be `engineer` or
     `qa` to match `to=`, and the file must be inside the task folder. No roster.
   - The existing block on messages to sessions listed for another task stays.
6. **Standup note** for a team-mode principal: the addresses are the names; no
   `sessions.md`. A role with no member in the team file is "not spawned".
7. **Restore** for a team-mode principal: the principal's role text and the team-mode
   text, under the 10,000-character cap. After a compaction the teammates are still
   running; after a resume they are gone. One line covers both: look at the team,
   spawn only a role that is missing, and the plugin refuses a second one.
   Nothing is restored into a teammate: a `SessionStart` that carries an `agent_id`
   or a teammate's `agent_type` gets no role text, so an in-process teammate, which
   shares the principal's session id, never receives the principal's text.
8. **Cleanup** is unchanged: the principal's terminal can confirm a delete.

### Documentation

README: `/workflow <task>` as the main way, with its requirements (the flag, tmux or
iTerm2 for panes, `teammateMode`), what happens after closing the terminal, and the
three role commands as the way that needs none of that.

### If the team cannot be brought back

Agent teams are experimental. If respawning fails, or the flag is off when the user
comes back, the task is not lost: the task files are the same in both modes. The user
opens three terminals and types the three role commands for the same task; each role
reads the task folder and carries on. The README says so, and says to use one way at
a time.

## Prove first

Each of these is run with the built plugin before the feature is called done. Items
1, 2, 3, 5 and 6 block the release. If item 4 fails, team mode ships for split panes
only and the README says so.

1. With all six skills installed, `/workflow <task>` runs the new skill and not
   another `/workflow:*` one.
2. A real task end to end in split panes: the engineer builds, QA tests, the
   principal closes. No engineer or QA pane exists before the start is approved.
3. Close the principal's terminal mid-task, `claude --resume`, the principal spawns
   both again, and the task continues from the files.
4. One in-process pass (no panes) at least through both checklist reviews.
5. With the flag off, `/workflow <task>` stores nothing and says how to enable it.
6. A three-terminal task still runs, with a team task open on the same machine.
7. A team task whose principal was closed is finished with the three role commands.

## Known limits

- Agent teams are experimental and off by default. Their behaviour may change.
- Teammates are not restored after the principal's session ends. A respawned role
  starts from the task files and has lost what it had in mind mid-step.
- In split panes the agent definition replaces Claude Code's default system prompt
  for the engineer and QA. Item 2 above is what shows whether that costs quality.
- The principal is woken after every teammate turn, so it takes more turns than in
  the three-terminal flow.
- A split-pane teammate's notices are checked for form and address only, not for the
  task folder, because the hook cannot tell which task a teammate belongs to.

## Left to the builder

Wording of the skill, agent and rule texts; test names; the exact text of the notes.

## Built: 0.12.0 (2026-12-03)

Built as designed. All seven "Prove first" items passed; the evidence is in
`docs/workflow-probe-results.md`. Changes against this design, from probes run before
the build:

- A teammate whose pane was closed by hand stays listed in the team file, so "listed"
  does not mean "alive". The spawn gate still refuses a listed name, and its refusal
  names the way out: the principal stops the dead teammate (`TaskStop`, the name as
  task id) and spawns once. After a resume the team file lists the lead only, so a
  respawn is allowed and keeps the plain name.
- A workflow command typed in a teammate's pane gets one note for every command: do
  nothing, type it in the principal's pane.
- In a team lead's session a call that carries an agent id and is not a teammate (an
  ordinary subagent) is not the principal: it sends no notice.
- Notice headers keep the role names; the refusal for `to=team-lead` says so.

