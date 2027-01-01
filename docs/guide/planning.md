# Agree on the task

How you and the lead settle what gets built, and how new wishes are handled later. Back to the [README](../../README.md).

## Requirements through the brainstorming skill

With `/crew` and `/crew:new-task` the lead works a new task out with you through the
brainstorming skill of the superpowers plugin (`superpowers:brainstorming`) before it
writes the plan: it looks at the code first, asks about what your request leaves open,
plays back what it understood, lays out the ways to build it, and gets the design
approved by you.

- The plugin's note tells the lead to invoke the skill before anything else, and
  repeats it on each of your messages until it has. The plugin refuses the lead's first
  `plan.md` until then.
- The approved design is `plan.md` in the task folder. Nothing is written under `docs/`
  and nothing is committed.
- The lead builds and runs nothing of the product while planning: what must be tried
  first becomes a step for the engineer. The one program it starts is the page server of
  the brainstorming skill (see [The alignment page](#the-alignment-page)).
- Your approval of the design is not the start. The lead then asks for the task's name
  (when it has a working name) and for the start.
- The skill's own next step, a detailed implementation plan, is not taken: the engineer
  writes the steps and the lead reviews them.

Crew does not load without the superpowers plugin (see
[Superpowers comes with Crew](install.md#superpowers-comes-with-crew)). A
task that already has its plan (continued, or taken over with `/crew:onboard`) is left
alone. Three terminals (`/crew:lead`) are not forced: there the skill stays the lead's choice.

### The alignment page

From 2.0.0 the lead shows you a page in your browser at each point where it needs your
agreement. You see the problem, the choices and the lead's suggestion side by side
before you decide.

- **When.** Up to three times: what the lead understood, the ways to do it, and the
  design. The lead may put what it understood on the page of the ways, and when nothing
  is open and there is one sensible way, it is one page. A plain
  clarifying question comes in the terminal, with no page. The first page opens without
  a question: typing `/crew` asks for it.
- **What is on it.** The same three parts every time: the problem, the options and what
  differs, and the lead's suggestion. A part with nothing to say is left out. A page
  explains. It is no prototype of the product.
- **Where you answer.** The page has nothing to click: you answer in the terminal, in
  the question dialog that the lead opens in the same turn. The dialog is complete
  without the page and its question gives the page's address, so you can also decide
  without the browser.
- **No page.** Say "no page" (or "just start") and the lead works in text, as before
  2.0.0. It notes the reason in one line in the task folder (`idle/no-page`).
- **Plan mode.** A lead in plan mode can run nothing, so it shows no page: pages need a
  lead started outside plan mode.
- **On a builder.** A browser does not open over ssh. The page server stays on the
  local address, and the lead gives you the address together with the line that brings
  the port to your machine, `ssh -L <port>:localhost:<port> <host>`.
- **What is held.** The plugin refuses the lead's first `plan.md`, and holds the start,
  until a page was shown or `idle/no-page` says why there is none.
- **Where the pages are, and when they go.** In the task folder, under
  `.superpowers/brainstorm/`, which git ignores with the rest of the task folder. The
  plugin stops the page server when the task gets its name, when you approve the start,
  when the task is closed, when it is cleaned up and when it is migrated.
  `/crew:cleanup` removes the pages with the folder. A task that is migrated to Codex
  leaves its pages behind: they are removed, and Codex shows none.
- **What leaves the machine.** The page server listens on the local address only. The
  lead is told to start it with the skill's logo request switched off
  (`SUPERPOWERS_DISABLE_TELEMETRY=1`) and to load nothing from the web into a page. The
  plugin does not check what a page loads.
- **What it rests on.** The plugin finds the pages and the page server by the file
  layout of superpowers 7.0.2. If a later superpowers moves its files, the plugin's
  refusal says where it looks, and one line in `idle/no-page` lets the plan through.
- **Codex.** On Codex the lead works the requirements out in text. Pages come with
  Claude Code only.

## The goal and the Later list

A task has one goal and an end. Without them a task that takes in every new wish runs for
days, and nobody can say how far it is.

- **The goal.** `plan.md` carries `Goal:`, one sentence, and `## Done when`, 3 to 7 results
  that can be checked. You approve both with the start. The plugin refuses a start without
  them.
- **Progress** is how many of those items are proven. The lead ticks one only when QA's
  report or a checklist shows it.
- **A new wish** is sorted by the goal. The goal needs it, or it corrects what this task
  built: it joins the task as a plan change, with a line `For: <item>` or `For: fix of
  change 2`. The plugin refuses a change without that line. Anything else goes to
  `later.md`, and the lead tells you so in one line. If you want it in this task all the
  same, say so: the lead adds it to "Done when", and you see the finish line move.
- **The end.** When every item is ticked, QA has passed and no change is open, the lead
  closes the task. It shows you the Later list and asks which idea, if any, is the next
  task (`/crew:new-task` takes the list along). `done.md` is refused while an item is open.
- **The lead stays on it.** When the lead ends a turn while a step of its own is open, the
  plugin sends it back and names the step: a question of the engineer or QA without an
  answer, a checklist that waits for its review, a run QA could not make, or the close
  after the pass. It happens once for each step, so a lead that has to wait for you says
  so and stops. A lead that waits for the engineer or QA is left alone, and so is a paused
  task. A review is held only on a team: in three terminals the plugin cannot tell a
  finished checklist from one that is still being written. This is Crew's own check, read
  from the task files. Claude Code's `/goal` is not used for it: it judges from the
  conversation and not from the files, you would have to type it in each lead session, and
  every turn costs one more model call. Claude Code only.
- **A task that already runs without a goal** (started before 1.5.0) is not stopped. At
  your next message, or at `/crew:continue`, the lead proposes a goal from the plan, ticks
  what is already proven, and sorts the changes nobody has started into this task and
  Later. You confirm once. If you want no goal there, say so (`Goal: none`).

## Asking for more after the start

The lead plans and never does the work, also when you ask it directly. What you ask it
for after the start ("build the profiler image and flash it", "also handle the empty
list") becomes a plan change when it serves [the goal](#the-goal-and-the-later-list), and
an entry in the Later list when it does not:

1. The lead clears it with you by reading and asking. It does not build, run or
   edit anything to find out: if a fact needs a run, that run is the change.
2. Once you agree it appends `## Change <n>` to `plan.md` and notifies the engineer,
   and QA unless the change only runs things (a build, a flash, a capture).
3. The engineer writes its steps, the lead reviews them, the engineer does the
   change and writes the results under `## Change <n> done` in `impl-checklist.md`.
4. QA tests it when files changed, and the lead reports back to you.

`/crew:continue` lists a task as unfinished while a change is open.

A session stays the lead after the closing report: the block on its edits and the
reminder last until you run `/clear` in it or delete the task with `/crew:cleanup`.
For work outside the crew, use another terminal.

## Only the lead asks you

The plan comes from the lead, so the engineer and QA follow it and do not come to
you with questions. Every question to you appears in the lead's terminal.

- **The plan or the repo decides it:** the engineer or QA decides, carries on and notes
  the choice in its checklist.
- **It does not:** the role writes the question in `questions-<role>.md` in the task
  folder, tells the lead, and carries on with everything that does not depend on
  the answer.
- **The lead answers** from the plan without asking anyone when the plan decides
  it. Only when it does not does the lead ask you, in its own terminal, and it
  records your decision in the plan.
- **QA's dead ends** (tests that cannot be run, two failed runs in a row on the same piece of work) also go to the
  lead, who brings them to you.

The plugin blocks the question dialog in the engineer's and QA's sessions, so this
holds even when another skill or your own Claude settings tell every session to ask.

**When you type to a teammate.** You can type to the engineer or QA directly: in its
pane, or after opening it below the lead's input (Down, pick it, Enter). Ask anything
about its work, and "stop" or "wait" holds it until you say go on, there or through
the lead. A wish that changes what is built is not built from there, however small,
and neither is a run the plan does not have: the teammate passes your words to the
lead, and the lead asks you to confirm before it becomes a plan change. The roles'
instructions hold this, not code.

What it does not cover: **permission prompts**. Those belong to Claude Code, each
session shows its own, and the lead cannot approve one for another session. To
keep the engineer and QA from stopping on them, start those sessions in auto mode.

An answer from the lead approves nothing: the start, the checklist verdicts and
the QA verdict stay where the flow puts them.
