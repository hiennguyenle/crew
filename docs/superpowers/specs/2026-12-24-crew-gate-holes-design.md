# Crew 1.8.1: the start and the close are held by the plugin

Status: approved by the user on 2026-12-24 ("Approved (Recommended)"). A small change: this
is the short design.

## Why

A comparison of Crew 1.8.0 with Claude Code's native agent teams (five agents, two rounds,
2026-12-24) found two holes at the edges of a task, both confirmed in the source:

- **The start.** The plugin refuses every spawn until line 1 of `plan.md` is
  `Start: approved by the user`, but the lead writes that line itself. Nothing ties it to an
  answer of the user, and a false line outlives its session: `/crew:continue` tells a later
  lead never to ask again for an approval that is in the files. The Codex edition already
  writes the line itself, after a picker.
- **The close.** The lead's `Write` of `done.md` is refused while a teammate owes its
  clean-up file, but a `done.md` written through the shell closes the task all the same.
  That breaks the owner's decision that the close waits for the clean-up.

The README also says things the code does not hold, or that Claude Code has since changed.

## Goals

1. On Claude Code the plugin writes the start approval, and only after the user picked
   "Start" in a question dialog.
2. A task does not count as closed while a clean-up file is owed, however `done.md` came
   to be there.
3. The README and the hints say what is true on Claude Code 2.1.358.

Non-goals: the hook that lets a call through when it fails; the pause mix-up of two teams
on one repo; a `/crew:status` that costs no turn; enforcing the reviews in code. Each has
its own later change.

Anti-goals: an approval written on anything but the user's own picked answer; a task that
was closed before this release showing as open again; any change to the Codex edition's
own code. (It reads the same closed check, and its close guard already requires the
clean-up, so only a `done.md` written past that guard is read differently there.)

## Seen live (Claude Code 2.1.358, a private scratch session, 2026-12-24)

- `PostToolUse` fires for `AskUserQuestion`. Its input has `tool_input.questions` and
  `tool_response.answers`, an object from each question's exact text to the label picked:
  `{"Start Crew task demo?":"Start (Recommended)","Which model for the teammates?":"Opus medium (Recommended)"}`.
- In-process teammates: Down opens the list under the input line ("↓ to manage"), Up and
  Down select, Enter opens the teammate ("enter to view · x to stop"). Shift+Down lowers
  the session's effort and does not reach the teammates.

## Approaches

1. **A picker whose answer the plugin reads (chosen).** One fixed question; the
   `PostToolUse` hook writes the line. It is what Codex does, the owner prefers pickers for
   every confirmation, and it adds no command.
2. **A typed `/crew:start`.** Only the user can type a prompt, so it is the strongest tie.
   Rejected: a nineteenth command, and typed where a click does.
3. **Only document it.** Rejected: it fixes nothing.

For the close there is one sensible way: "closed" is already read from the files
(`closedIn`, which ignores a `done.md` with an open "Done when" item), so the clean-up
joins that reading.

## Design

### The start

- **The question.** The lead asks with `AskUserQuestion`. One of the dialog's questions has
  the exact text `Start Crew task <task>?` (the words of the Codex edition), with the
  options `Start` and `Not yet`; the lead may mark `Start` as recommended. Other questions
  (the teammates' model and effort) may sit in the same dialog.
- **Before the dialog** (`PreToolUse`, the lead's own session only): a dialog with the
  start question of the lead's task is refused, with the reason, when the start cannot be
  approved as things stand: the task's name is not confirmed; `plan.md` is missing; its
  first line is not `Start: not approved` (when it is approved already, the refusal says
  so and that nothing is left to ask); or the plan has no goal or no "Done when" items
  (`goal.startRefusal`). The user is never asked for a start the plugin would then refuse.
- **After the answer** (`PostToolUse`, matcher `Agent|AskUserQuestion`): when the answer to
  the start question begins with `Start`, the plugin checks the same conditions again and
  rewrites the first line to `Start: approved by the user`. It tells the lead so in one
  note: the line is written, leave plan mode if in it, spawn with the requests. Any other
  answer writes nothing.
- **The lead's own write** (`Edit`, `MultiEdit`, `Write` on `plan.md`): a write that makes
  the first line the approval when it was not before is refused, with the question to ask
  instead. A plan that is approved already is edited as before.
- **Unchanged:** the spawn guard still reads the line, so the files stay the only record;
  a later lead never asks again; a task approved before this release stays approved;
  handover, migrate, onboard and new-task still reset the line, and the next lead asks
  with the same question. Three terminals: the same hook serves the lead there. Codex: no
  change.
- **The limit, said in the README:** the lead's shell can still write the line. The change
  stops a lead that drifts, not one that works around the plugin on purpose.

### The close

- `closedIn(dir)` in `continue.js` also requires that nobody owes a clean-up file
  (`uncleaned(dir)` is empty), for a `done.md` written on or after 2026-12-24. An older
  `done.md` is read as before: the clean-up rule is newer than many closed tasks, and they
  must not reopen.
- A `done.md` that does not close leaves the task at "passed, not closed": the board, the
  dashboard and the office show it open, and the lead's end-of-turn check sends it back
  for the close, as it does today when QA has passed. When the clean-up files arrive the
  task is closed without a new `done.md`.

### The README and the hints

1. Teammates inside the lead's terminal: "Shift+Down shows them" becomes Down, then Up and
   Down to select and Enter to open one (`README.md`, two notes in `role-hook.js`, one
   line in `doctor.js`).
2. "The gates that are never skipped" gains one sentence: the plugin holds the start and
   the close; the reviews and the ownership between them are held by the roles'
   instructions, as "What is enforced, and how" lists.
3. "While the task is paused the plugin holds everyone" gains the known limit: with two
   teams at work in one repo, a teammate in its own pane is held by the pause of either
   task when exactly one is paused, and by neither when both are.
4. `/crew:status`: the page and the block under the lead's turn cost no model turn;
   typing the command is one turn of the lead.
5. "What is enforced, and how": the start approval moves to the plugin's list with its
   shell limit, and the `done.md` sentence covers the clean-up.

## Calls I made (not the user's words)

- The approving answer is exactly the label `Start` or `Start (Recommended)`. Text the
  user types in the dialog ("Start tomorrow") approves nothing, and a start question
  without those options, or for another task name, is refused before it opens.
- The date in `closedIn` is a constant in the code, the day of this release.
- The version is 1.8.1: fixes, no new command.
- RULES.md keeps "Gates that are never skipped": it is the roles' rule. Only its step
  about who writes the approval changes.

## Left to the builder

The texts of the refusals and of the note; which of the lead's instructions name the old
step (`crew/skills/crew/SKILL.md`, `crew/skills/lead/SKILL.md`, `crew/RULES.md`, the notes
in `role-hook.js`); the tests. A live check with a real lead and the real picker ends the
work.

## As built (2026-12-24)

What the build and its review changed against the text above:

- The goal check before the start is `goal.refusal` on the plan with its whole first
  line replaced, not `goal.startRefusal`. A blank before the first line cannot hide the
  approval from it, and a task that came from another host is checked on Claude Code as
  it was before this release.
- A dialog that asks the start in other words (its question says "approve the start",
  or an option is labelled `Start`) is refused before the approval and sent to the exact
  form. After the approval only the exact question is refused.
- A start question whose call brings `answers` along is refused. On Claude Code 2.1.358
  such a call still shows the dialog and the user's pick wins (tried live); the refusal
  is there for a version where it does not.
- When the start question was asked and no answer to it comes back, the lead gets a note
  and nothing is written.
- On an onboarded task the note after the approval holds the spawn until the old
  terminals are closed.
- The conversion of `/crew:doctor` keeps file times, also of the files it writes again,
  so a close of long ago stays one.
- The end-of-turn check sends a team lead back to the close when the teammates that owe
  a clean-up are stopped or gone. In three terminals it waits as before.
- The lead's role text points to "The flow", step 1, for the exact question: its restore
  note has no room for more.
