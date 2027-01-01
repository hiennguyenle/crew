# See where a task stands

Every way to follow a task, and the list of all tasks on the machine. Back to the [README](../../README.md).

## Status: ask the lead

Type this in the lead's terminal at any time:

```
/crew:status
```

The plugin answers by itself. Above its answer Claude Code prints
`Operation stopped by hook: Answered by the Crew plugin, no model call.` That line is not
an error: it is how a plugin answers without the model (checked on Claude Code 2.1.358).
You get the task and its stage, the dashboard's link, the progress block, a line for each
teammate and each open plan change, and who waits:

```
Crew status: task weather-face · change open

Report page:
report http://localhost:8765/?k=3f9c1a…

Progress:
Goal   The watch face shows the phone's weather, also offline.
Done   2 of 4 · ✓ It builds · ✓ It shows the weather the phone sends
Left   ☐ It shows the last weather without the phone · ☐ Battery under 1% an hour
Work   1 of 3 done
Now    change 1 offline cache: building 1/3 (engineer-alex)
Next   change 2 battery measurement
Later  2 ideas, not in this task

engineer-alex: working · changes 1, 2
qa-quinn: idle since 14:05 · ran: pass · waits for engineer-alex
change 1 (engineer-alex): steps approved
change 2 (engineer-alex): no steps yet
Changes: 2 in the plan, 2 open
Waiting: qa-quinn waits for engineer-alex
```

- **The page.** A link to the [dashboard](dashboard.md#the-dashboard): click it and it opens in
  your browser. If no board serves it, `/crew:status` starts the server in the
  background. It costs no model turn. The page holds the plan change by change.
  `/crew:status` costs no turn of the lead: the plugin answers it, and the model is not
  called.
- **The block.** The plugin builds it from the task files. `Done` and `Left` are the
  "Done when" items of [the goal](planning.md#the-goal-and-the-later-list), `Work` counts the parts
  and plan changes, `Now` is what is being worked on, `Next` what waits its turn.
- **You see it without asking.** In Claude Code the same block appears under the lead's
  turn whenever it changed: something was finished, new work started, or something waits
  for you. It costs no model turn. In Codex, type `$crew status`.
- **Waiting** is who waits for whom: a teammate with an unanswered question first, then
  one that waits for the lead's review. Each teammate's own line stands above it.
- **It interrupts nobody.** No engineer or QA is asked, and the lead writes no file and
  approves nothing. For each role's own words, hold a standup.
- **No task name.** The lead reports on its own task. Typed in the engineer's or QA's
  terminal, it only tells you to use the lead's terminal.

## See the progress

Three views show where a task stands. None asks a teammate anything, and none costs a
model turn: all are read from the task files and from Claude Code's own record of the
team.

- **The dashboard** in your browser: a kanban of the task's parts and changes, and the
  team at work. `/crew:status` gives its link. See [The dashboard](dashboard.md#the-dashboard).
- **The board** in a terminal, by hand (below).
- **The line in the status bar** (below).

**The board.** Since 0.39.0 the plugin no longer opens it in a pane: the dashboard took
its place. Run it by hand in any terminal on the machine, and it redraws every 2 seconds:

```bash
node <plugin folder>/hooks/status.js --watch <task folder>
```

It looks like this:

```
crew battery-fix · building  14:02:31

engineer-alex   ● working          part 1 slugify   building 3/5 · Bash: npm test
engineer-ben    ⏳ running 12m     part 2 clamp     change 3: steps approved · emulator test run
qa-quinn        ○ idle 1m          parts 1, 2       cases approved · Ready once alex is done. · waits for engineer-alex
```

- The first line is the task and its stage: `planning`, `steps` (the engineers write
  their steps and the lead reviews them), `building`, `testing`, then `failed` or
  `blocked`, `change open` while a plan change is not finished, `passed, not closed`
  once QA passed it, and `done` only when the lead has checked the diff and
  written `done.md` (its closing report). A task that stays at `passed, not closed` is not done
  yet: the plugin reminds the lead on every turn until it closes it.
- `● working` and `○ idle` come from Claude Code's team record. The idle time is how
  long ago the teammate stopped. `gone` means its pane no longer exists, `not spawned`
  that the plan names it and it is not on the team now, `stopped` that the task has
  passed and the lead stopped it.
- `building 3/5` counts the ticked steps in the engineer's checklist. An engineer with
  several open changes shows their numbers (`changes 4, 8, 13`); each one's state is on
  its row below.
- What the teammate does now comes from its own transcript: `⏳ running 12m` and the job
  while a background job it started still runs (it is idle while it waits for it), its
  last command while it works, else the last sentence it said. No model turn is spent.
- `waits for` says who a teammate is waiting on: the teammates, `lead` or `user` that its
  last sentence names, else what the task files say. A row that waits for the lead's review
  or for an answer is shown in yellow: there the lead, or you, hold the team up.
- Open plan changes are listed under the teammates.

When the task has passed, the lead closes every engineer and QA before its closing
report, so a finished task holds no memory on the machine. The board then shows them as
`stopped` and ends by itself. Closing the board stops nothing.

**The line in the status bar.** The same, in one line, for the lead's own session:

```
battery-fix building · alex ● 3/5 · ben ○ done 13:58 · quinn ○ waits alex 14:01
```

The time after an idle teammate is when it stopped. A plugin cannot set your status bar,
so this takes one entry in your own settings. The command prints nothing in a session
that is not a crew lead, so it is safe to leave on:

```bash
node "$(ls -d ~/.claude/plugins/cache/*/crew/*/hooks/status.js | sort -V | tail -1)" --line
```

- With no status bar of your own, put it in `~/.claude/settings.json`:
  `"statusLine": { "type": "command", "command": "<the command above>", "refreshInterval": 10 }`
- With `ccstatusline`, add a widget of type `custom-command` whose `commandPath` is the
  command above.

Without `refreshInterval` the bar is redrawn when the lead prints something, which is
also when most things change: the lead is woken each time a teammate stops.

What the views do not show: a teammate that waits for a permission reads as `working`
(the dialog is in the lead's pane). With three terminals, and with teammates that run
inside the lead's terminal, there is no working or idle. With three terminals the
status-bar line shows the stage only; `/crew:status` shows the steps.

## Standup: where the task stands

Type this in the lead's terminal at any time:

```
/crew:standup
```

It works like a daily standup. Every role reports its own work, and the lead
gives you one summary. It takes no task name: the lead holds the standup for its
own task and no other.

1. The lead writes its own report and asks the engineer and QA for theirs. It
   tells you at once who was asked, who has not joined and whose terminal is closed.
2. Each role writes its report: what is **done**, what is **in progress**, what is
   **pending**, and who it is **waiting on**.
3. When all reports are in, the lead checks them against the task files, writes
   the summary and gives it to you: where the task is in the flow, each role's
   progress, and what is needed from you.
4. With three terminals the engineer and QA get the summary too, so everyone has the
   same picture. On a team only you get it: waking each teammate for it costs tokens
   and changes nothing.

What to know:

- **It is read-only.** A standup starts no step and approves nothing. A role whose turn
  it is lists that step as pending and does not do it because of the standup.
- **A role that does not answer** is waiting in a dialog, a permission prompt or plan
  mode. Look at that terminal, or tell the lead "report now": it then marks that
  role `no report` and fills it in from the task files.
- **Where the reports are:** `standup-<role>.md` per role and `standup.md` for the
  summary, in the task folder. Each standup replaces the previous one.
- Typed in the engineer's or QA's terminal, the command only tells you to use the
  lead's terminal.
- Roles opened with plugin 0.9.0 or earlier do not take part until you reopen them
  (`claude --resume <task>-<role>`).

## Estimation: when will it be done?

Type `/crew:estimation` in the lead's terminal.

1. The lead reads the plan and the checklists, and asks every engineer and QA for its
   own estimate: one line per open card (part or change) it has, in hours of its working
   time, with a low and a high. Each writes `estimate-<role>.md` and replies.
2. The plugin measures how fast each teammate really ticked its checklist steps so far
   (from its transcript, in team mode). A guess far from that pace is scaled to it, and
   the estimate says so.
3. It lays the cards out in order: an engineer builds its cards one after another, and QA
   tests a card after its build. It writes `estimate.md` in the task folder.
4. The lead gives you the total first, with a range and the expected finish time, then
   every open card: who builds and tests it, the hours of each, and when it is ready.

```
Total: 6.5h (4h-11h), done around 2026-12-10 18:40

| Card    | Title        | Engineer      | Build | QA       | Test | Ready at         |
| Part 2  | Parser       | engineer-alex | 2h    | qa-quinn | 1h   | 2026-12-10 15:10 |
| Part 3  | Export       | engineer-ben  | 3.5h  | qa-quinn | 1.5h | 2026-12-10 17:40 |
```

The dashboard shows the total above the board and each card's ready time on the card
(its hours in the card's details). The time counts the team's work only: the lead's
reviews and your answers come on top. Type it again for a fresh estimate; the old one is
replaced.

## Every task on this machine

`/crew:tasks` (`$crew tasks` in Codex) lists every Crew task stored on this machine, of
both tools, grouped by repo. Type it in any session, with or without a role: it takes no
role, starts nothing and writes nothing. In Claude Code the plugin answers it itself, so
it costs no model turn.

```text
Crew tasks on this machine: 5 in 2 repos

shop  /home/me/shop  (this repo)
  checkout-flow  in progress  Claude Code  lead running  3 min ago
  tax-rules      planning     Codex                      2 h ago
  search-speed   paused       Claude Code                yesterday
  old-banner     done         Claude Code                2026-11-02

site  /home/me/site
  dark-mode  passed  Claude Code  5 days ago

Go on with one in its repo: /crew:continue <task> in Claude Code, $crew continue <task> in Codex.
```

Each task has one status, the first of these that applies:

| Status | Meaning |
| --- | --- |
| moved | teleported to another host, where it goes on |
| handed over | let go by its lead for a team that comes later, in either tool |
| done | closed by the lead |
| paused | held by `/crew:pause` |
| passed | passed by QA and not closed by the lead; when a `done.md` is there and what is left in the work area keeps the task open, the line says so |
| in progress | the start is approved |
| planning | no approved plan yet |

Beside it stand the tool whose store holds the task, `lead running` when a lead session
of the task runs on this machine now, and when the task folder, or a file directly in
it, last changed.

- **Order.** The repo of the session first, then the others by their newest change. In a
  repo: the tasks whose lead runs, then the other unfinished ones, then the finished ones.
- **What is left out.** Every unfinished task is listed; of a repo's finished tasks the 3
  newest, with a count of the others. The list is held to 9,000 characters (a hook's
  answer is cut at 10,000) and ends with a count of what did not fit.
- **Which repos are found.** The repo of the session, every repo with tasks in the old
  shared home (`~/.crew`), and every repo that a Crew session record of either tool on
  this machine names. A repo that none of these names is listed only from inside it.
- **Time.** It reads for at most 1.5 seconds, then shows what it has and counts the
  rest, so it answers within the prompt hook's time limit on a machine with thousands of
  session records too. One read that hangs (a dead network drive) is not interrupted.
- **Two sessions get another answer.** The old session of a task that moved to a copy
  gets its "task moved" note instead of the list, and a Codex session whose own task is
  stopped (moved to another host, or led by another session) gets that stop. In Codex
  the command takes the session's lock like every `$crew` command, so its first use in a
  new Codex profile makes Crew's own folder in the Codex settings folder; that is all it
  writes.
- The same task name in Claude Code and in Codex is two tasks. The status is read at the
  moment of the call; nothing is cached, and no other machine is asked.
