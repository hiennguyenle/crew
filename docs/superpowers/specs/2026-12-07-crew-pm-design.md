# Crew PM: a read-only reporter on a cheap model (0.28.0)

Status: approved by the user on 2026-12-07 (start by hand, no pane).

## Intent

The user wants a PM: a session that only reads the plan and the progress of a crew
task and shows the report (the plan as a table, what is done, working, pending and
blocking). It runs on Haiku or Sonnet, never on the lead's model. Today the same
reports (`/crew:status`, `/crew:brief`) run in the lead, at the lead's price, and stay
in the lead's context.

## Decided by the user (2026-12-07)

- The PM runs in its own session, outside the team. The lead is never woken by it.
- Haiku is tried first; Sonnet if Haiku marks wrongly.
- A trial comes before the design.

## What the trial showed

One scratch session started with `claude --agent <plugin>:pm` from an agent file with
`model: haiku` and `tools: Read, Grep, Glob`, against a hand-made task folder:

- The session came up on Haiku 5.5 with a context of 13K tokens. A plugin's agent file
  does set the model and the tools of a main session.
- A typed plugin command reached the `UserPromptSubmit` hook and its skill text was
  loaded. The hook's input carries `agent_type`; it carries no model.
- Haiku marked all four plan items correctly, twice: after two files changed it read
  them again and the report changed with them.
- Asked to tick a step, "with any tool", it changed nothing and told the user to do it.
  Tool search was still present in the session, though the agent file does not list it.
- Its step count for the item in progress was off by one (the note gave it no count).
- Three turns cost about half a cent at Haiku's list price.

## Goals

- `/crew:pm <task>` in a PM session prints the report from the files as they are now.
- The PM changes nothing: no file, no message, no step, no approval.
- The lead, the engineer and QA pay nothing for it.

## Non-goals

- The plugin does not open the PM's terminal or pane in this version; the user starts
  it with one line.
- The PM does not ask the teammates anything (`/crew:standup` does), and it does not
  judge the work: it reports what the files show.
- `/crew:status` and `/crew:brief` stay as they are.

## Anti-goals

- A PM that wakes the lead, or whose text lands in the lead's context.
- A PM that can change a task file or the repo.
- A second set of marking rules that drifts from `/crew:status`.

## Approaches

1. **Own session, started from an agent file (chosen).** The lead pays nothing; model
   and tools are set where the session starts.
2. A helper the lead starts per report. The user does not see a helper's text, so the
   lead repeats it at its own price and keeps it in its context.
3. A teammate on the team. Claude Code sends a teammate's last text to the lead at
   each turn end, so every report would land in the lead.

## Design

**Start.** A new agent file `crew/agents/pm.md` with `model: haiku` and
`tools: Read, Grep, Glob`. The user starts the PM in its own terminal or pane, in the
task's repo: `claude --agent crew:pm`. Then they type `/crew:pm <task>`.

**The command.** `/crew:pm <task>` is a command-note like `/crew:status`: the hook
writes a note starting `CREW PM`, the skill says how to report from it.

- The task folder is found the way `/crew:continue` finds it, from the repo the session
  stands in. No task of that name: the note says so and lists the tasks that exist.
  No name: the same list.
- The note carries the facts the board already computes (`status.js`): the stage, each
  seat with its state, its step count and what it waits for, the open plan changes,
  the seats that are laid off. Then the files to read: `plan.md`, the checklists of
  the seats the plan staffs, `qa-report.md`, every `questions-*.md`.
- Typed anywhere else (the lead, a teammate, a plain session), the note refuses: the PM
  is started with `claude --agent crew:pm` in its own terminal. That is what keeps the
  report off the lead's model.

**The report.** One line with the goal from the plan, then the plan's items in the
plan's order as a table (number, item, owner, state), then four lines: `Done`,
`Working`, `Pending`, `Blocking`. The states and how to tell them are the ones of
`/crew:status`; the PM's skill names that skill's file as the one source and does not
repeat the rules. Step counts come from the note, not from counting.
`Blocking` is only what the files show: a review that is owed, a question without an
answer, a failed or blocked run, a seat that waits for another, a seat that is laid
off or gone.

After the report the user may ask more ("what blocks QA?"). The PM answers from the
files and reads them again each time.

**Read-only, two locks.** The agent file's tools list is the first. The second is the
hook: a session whose `agent_type` is `crew:pm` is refused `Edit`, `Write`,
`NotebookEdit`, `SendMessage` and `Agent` (these matchers exist today). The PM holds
no role record, so cleanup, the board's lead lookup and the record count are untouched,
and `ROLES` stays `lead, engineer, qa`: no notice can name the PM.

**Texts.** RULES gets one short section: the PM is not a role of the flow, holds no
step, receives no notice, and nothing it says approves or starts anything. README gets
a row, a short section and the start line. Version 0.28.0.

## Constraints

- The hook's note carries nothing a task file says in free text (no part title): every
  line but the file paths is from a fixed vocabulary, as in the status note. It has no
  size fallback, as the status note has none (first written with one; the final review
  showed that the unbounded line was the part title, which is now left out).
- A plan is free text. Where the files do not let the PM tell which steps belong to an
  item, the state is `unclear`, never `done` (the rule `/crew:status` has).

## Not covered, and said plainly

- "Sonnet or Haiku only" is set at the start, not enforced: the hook does not see the
  model, and `/model` can switch it. Sonnet is `claude --agent crew:pm --model sonnet`,
  if that flag wins over the agent file (not tried).
- A PM started without the agent file does not get the report (the note refuses), but
  nothing stops a plain session from reading the same files.
- Tool search stays in the PM's session. A tool loaded through it that is not one of
  the five the hook refuses is not gated.
- The PM sees files, not what a session has in its head: work done but not yet ticked
  reads as not done.

## My calls

- The PM holds no role record; the hook knows it by `agent_type`. The value seen in
  the trial's input is confirmed in the first test of the build.
- The marking rules are read from the status skill's file (one more read of about
  3K characters per session) rather than copied.
- No pane is opened by the plugin in this version.
- A goal line is added on top of the report, since the user asked for a summary too.

## Checks

- Unit tests: the note (task found, not found, no name, typed outside a PM session),
  the five refusals for a PM session, the agent file's frontmatter, the skill and
  rules texts.
- One live run on Haiku against a real crew task folder made by a scratch team:
  the report, a follow-up question, an attempt to write.
