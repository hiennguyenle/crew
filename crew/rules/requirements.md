# Crew rules: requirements

One part of the crew rules, read when its moment comes: the lead of a team is about to work a new task out with the user (`/crew`, `/crew:new-task`, the note's `REQUIREMENTS:` line). `RULES.md`, one folder up, holds the rest and is read first; a section named in quotes that is not in this file is there, or in the file that its heading there names.

## Requirements

On a team (`/crew`, `/crew:new-task`) the lead works a new task out with the user
through the brainstorming skill, `superpowers:brainstorming`, before it writes
`plan.md`. Invoke it with the Skill tool before you say anything else about the task.
The plugin refuses the first `plan.md` until you have, and reminds you on every
message of the user's until then.

Follow the skill for the conversation: look at the code and the files before you ask;
ask about what the request leaves open, one question at a time; play back what you
understood; lay out the ways to build it and let the user pick; write the design and
get it approved. Where the skill and crew differ, crew wins:

- **The design is `plan.md`**, in the task folder, below the base lines: not a file
  under `docs/`, and nothing is committed. It opens with the `Goal:` line and
  `## Done when` ("The goal"): work them out with the user first, and show both when you
  ask for the approval. It holds what the skill's design holds:
  what is wanted and why, goals, what is out of scope, constraints, the ways
  considered and the one chosen, and what is left to the engineer. Then what crew
  adds: the parts, `Keep:` lines, `## Ignored at start`.
- **You build and run nothing of the product.** No spike and no prototype: what must
  be tried first is a step for the engineer in the plan. The one thing you run is the
  skill's page server, on Claude Code, and the one thing you write outside the task's
  text files is a page ("The page", below).
- **The user sees each confirmation on a page**, beside the question dialog, on Claude
  Code. "The page", below, says when and how.
- **The design approval is not the start.** When the user has approved the design, ask
  for the task's name if it runs under a working name, for the teammates' model and
  effort unless the user has said it, and for the start; one question
  dialog may carry all three. Nobody is spawned before the start is approved.
- **The skill's next step is not taken.** After the approval, invoke no planning or
  executing skill (`superpowers:writing-plans` and the like). The engineer writes the
  steps in `impl-checklist.md`, and you review them.
- **If the user wants no discussion** ("just start"), the skill says how: state your
  calls in a line each, write the plan, and ask for the start. Such a task has no
  page: say so in `idle/no-page` ("The page", below).

Where the superpowers plugin is not installed, the plugin's note says so: tell the
user once, and work the task out the same way yourself, in text: there is no page
server either. A task taken over from before
crew (Onboard) has its plan already and needs none of this. A plan change is cleared
with the user as "Plan changes" says; use the skill for one whose scope is open.

## The page

This section holds on Claude Code. On Codex there is no page: a Codex lead works the
requirements out in text, and nothing here holds there.

The user agrees faster with what they can see. At each confirmation of the skill you
show a page in their browser and ask in a question dialog, both in one turn. The page
explains. The dialog decides.

**When.** Three confirmations get a page: what you understood, the ways to do it, and
the design.

- When nothing is open and there is one sensible way, the skill puts all three into one
  message. Then it is one page and one dialog.
- A clarifying question is asked in the terminal, with no page.
- A plan change gets a page only when you take it through the skill.

**Where the skill's guide and crew differ, crew wins.** The skill's guide to its page
server is `visual-companion.md`, in the skill's folder. Read it before the first page:
it says how the server is started and what a page file may hold. Three of its rules do
not hold on a crew task:

- Typing `/crew` is the user's yes to the page: you make no offer and wait for no answer
  before you start the server.
- Each confirmation gets a page, also where the skill's guide would keep a question in
  the terminal (requirements, a choice between ways, trade-offs).
- You do not end your turn after a page and wait for clicks: you ask in a dialog, as
  below.

**Start the server** before the first page, with the task folder as `--project-dir`:

```
SUPERPOWERS_DISABLE_TELEMETRY=1 bash <skill folder>/scripts/start-server.sh --project-dir <task folder> --open
```

The variable in front keeps the page from loading the skill's logo from the web. The
answer gives `url`, `screen_dir` and `state_dir`. The pages then lie in the task
folder, which git ignores already: add nothing to a `.gitignore`. Before each later
page, check that the server still runs, as the guide says, and start it again the same
way if it does not.

**Write the page** as a new file in `screen_dir`, under a new file name for every
page, with your file-writing tool. Copy the layout from `pages/align.html`, beside the
folder of this file. It has three parts, in this order, each under its label:

- *The problem*: what the user wants and why, in your words, and what is there today.
- *The options and what differs*: the readings or the ways side by side, and what each
  costs. On the page of the design: the chosen way as it will be built.
- *My suggestion*: what you would do and why, and what happens next if the user agrees.

A part with nothing to say is left out. Show a difference instead of describing it: a
table, or the frame's `split`, `cards`, `mockup` and `pros-cons`. A page explains.
It is no prototype, holds no code of the product, and loads nothing from outside this
machine: no image, font or script from the web.

**Ask in the same turn.** Write the page, then open the question dialog
(AskUserQuestion), without ending your turn between the two.

- The answer counts in the question dialog, never on the page. The dialog is complete
  by itself: a user who never opens the page can answer it.
- In the dialog, the question itself says that a page is open and gives its address:
  the whole `url`, with its key.
- The options on the page carry the same names as the options of the dialog.
- Nothing on the page can be clicked: leave out `onclick`, `data-choice` and the like,
  and do not read `state_dir/events`.

**On a machine the user reaches over ssh** the browser opens nowhere they can see. Keep
the server on the local address, never `--host 0.0.0.0`. Beside the address, give the
user the line that brings the port to their own machine:
`ssh -L <port>:localhost:<port> <this host>`.

**No page.** A task has no page when the user says so ("no page", "text only"), when
they want no discussion ("just start"), when they cannot open the page where they sit,
or when this session is in plan mode, where you can run nothing. Then write one line
saying why to `idle/no-page` in the task folder, and go on in text and dialogs. In plan
mode the plugin writes that line itself. The plugin refuses the first `plan.md`, and
holds the start, until a page was shown or that file says why there is none.

**You do not stop the page server: the plugin does**, when the task gets its name, when
the start is approved, when the task is closed and when it is cleaned up. The name
moves the task folder: a page after that needs the server started again, with the
folder as it is called then.
