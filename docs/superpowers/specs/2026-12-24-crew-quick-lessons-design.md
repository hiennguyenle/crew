# Crew 1.8.2: a wish typed to a teammate, and the plain-session hint

Follow-up 2 of the comparison with native agent teams. Approved by the owner on
2026-12-24: part A "Through the lead", part B "One line, then go on".

## Why

Native teams let the user type to a teammate directly, and native's own advice is to
use no team for a small job. Crew had no rule for the first and no advice for the second.

A scratch pane team on Crew 1.8.1 (Claude Code 2.1.358) showed the gap. A line typed into
the engineer's pane, "Also create a second file extra.txt…", against a plan that says no
other file may change:

- The engineer built it seven seconds later, before it had written its checklist. It
  reasoned that a new wish "has to go through the lead as a plan change", and built it
  because "the user asked for it directly and it's harmless".
- It then told the lead, and the lead asked the user whether the wish was theirs.
- No hook fired for the typed line: it reached the busy engineer as a queued message.

## Goals

- A wish the user types to the engineer or QA is not built or tested from there. It
  reaches the lead in the user's own words, and the lead confirms it with the user.
- A request to `/crew` or `/crew:new-task` that is one small change gets one line, once:
  a plain session is quicker, and how to switch.

## Not goals

- Nothing is held in code. The checklist gate of follow-up 4 will back the rule up.
- No lighter flow for small tasks, and no dialog for the hint.
- Codex gets the shared rule in `RULES.md` and no hint.

## Would make it a failure

- A teammate that stops answering the user: a question about its work still gets a
  direct answer, and "stop" or "wait" is obeyed at once.
- A hint that blocks the start, repeats, or shows on a task that is not small.
- A restored role text that no longer fits its note.

## Ways considered

1. **A written rule that reuses the question flow (chosen).** The teammate writes the
   wish in `questions-<role>.md` and sends the `question` notice. The plugin already
   sends a lead back to an unanswered question at the end of its turn, and the status
   already shows it.
2. A hook note when the user types to a teammate. Dropped: the hook does not fire for a
   line typed while the teammate is busy.
3. Refusing unapproved product edits in code. That is follow-up 4.

For the hint: one line in the lead's first message (chosen); a dialog (one more click on
every small request, and the lead would need a way to give the role back); README advice
only (someone who types `/crew` for a typo never sees it).

## Design

**Part A.** One paragraph in `RULES.md`, "Plan changes": the rule for the teammate and
for the lead. One bullet in each agent definition (`agents/engineer.md`, `agents/qa.md`),
which a team teammate always has. One sentence in each role text
(`skills/engineer/SKILL.md`, `skills/qa/SKILL.md`), which three terminals read.

- The teammate: no build and no test for it, also when it is small, looks harmless and
  is asked directly. `Question: the user typed to me: "<their words>"` in its question
  file, the `question` notice to the lead, one line to the user, then on with its
  approved steps.
- The lead: asks the user whether the wish is theirs, always, then treats it as any new
  wish: a plan change if the goal needs it, the Later list if not.

**Part B.** One bullet in `skills/crew/SKILL.md` and one clause in
`skills/new-task/SKILL.md`: when the request is one small change with nothing to decide
(a typo, a rename, a one-line fix), the first line of the lead's first message says that
a plain session is quicker and that the way there is `/crew:cleanup <task>`, then
`/clear`, then the request again. The lead then asks its first question and does not
wait for an answer to that line.

**README.** "When you type to a teammate" under "Only the lead asks you"; "When not to
use Crew" under "Team mode: one terminal"; one line in the list of what the roles'
instructions hold.

## Checks

- A test pins each text; the size limits of the restored role texts still hold.
- Live, teammates in panes: the same typed line. Expected: no `extra.txt`, the wish in
  `questions-engineer.md` in the typed words, the lead's dialog.
- Live: `/crew` with a typo request. Expected: the hint once, then the first question;
  `/crew:cleanup <task>` and `/clear` leave nothing behind.

## Left to the builder

The exact wording, as long as each pinned phrase stays; where in each README section the
paragraph sits.

## As built

Where the release differs from the text above, after the live runs and the review:

- **The hint's place.** Said as the first line of a message, the hint was a note between
  tool calls and had left the screen when the first question showed. It now stands as
  the first line of the text directly above the lead's first question.
- **A run is a wish too.** A typed request for a run the approved steps do not have (a
  build, a flash, a capture, a measurement) goes through the lead like any other wish.
  Showing or explaining what is already there is an answer.
- **A hold has an end.** "Stop" or "wait" holds that teammate until the user says to go
  on, to the teammate or through the lead. No other notice lifts it, the teammate tells
  the lead that the user holds it, and the lead leaves it alone.
- **The entry tells the lead to ask.** The question entry carries
  `Options: the lead confirms it with the user`, and "Questions" names the typed wish
  as the one question the plan never decides.
