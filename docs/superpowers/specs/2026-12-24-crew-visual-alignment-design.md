# Crew 2.0.0: the lead aligns with the user on a page

Date: 2026-12-24. Builds on Crew 1.9.0 (branch `perf/trim-overhead`), which ships first.

## Why

Before a team starts, the lead and the user have to mean the same thing. Since 1.x the
lead works a new task out through the brainstorming skill of the superpowers plugin, and
the plugin refuses its first `plan.md` until it has. That conversation is text only: the
rules forbid anything else ("You build and run nothing… no mockup server. Show a layout
as text."). The user reads paragraphs and picks from a list, and what differs between two
options is easy to miss.

The user wants the alignment to be something they can see: at each confirmation the lead
shows a page with the problem, the options and what differs between them, and its own
suggestion, and the user decides. The page is the brainstorming skill's visual companion,
and superpowers becomes part of Crew.

## Goals

- At each confirmation of a new team task, the user gets a page in their browser, built
  by the lead, that shows the problem, the options with their differences, and the lead's
  suggestion.
- The user's answer is still given in the terminal's question dialog, and that dialog is
  complete by itself: someone who cannot open the page can still decide.
- The plugin makes sure of the page, the way it already makes sure of the brainstorming:
  no first `plan.md` until a page was shown, or the user has said they want none.
- Installing or updating Crew brings superpowers along.
- Nothing is left behind: the pages go with the task's clean-up, and the page server is
  stopped when the start is approved.

## Not goals

- Pages from the engineer or QA, pages for reviews, or a page for the closing report.
- Replacing Crew's own status page and its office.
- Three terminals, and tasks taken over from before Crew (Onboard): both stay as they are.
- Pages on Codex (decided by the user). A Codex lead works the requirements out in text,
  as today, and may follow in a later release. The page server and the gate could only be
  tried live on Claude Code.

## It has failed if

- The lead plans a new task without showing anything, and nothing stops it.
- A user on a machine without a reachable browser cannot answer, because the choice lives
  only on the page.
- A page server, or its files, are still there after the task is cleaned up.
- The lead starts writing product prototypes "for the page". It still writes no product
  code.
- Crew stops loading for someone after the update, and nothing tells them why.

## Ways considered

1. **The skill's page, with a Crew layout (chosen by the user).** The lead uses the
   visual companion as the skill describes it and fills a fixed three-part layout that
   Crew ships. The plugin checks that a page was shown, and stops the server.
2. **The skill's page, free form.** Rules only; the plugin checks nothing. Least code,
   but the pages vary and the lead can fall back to text unnoticed.
3. **Crew's own page.** The lead writes a short text file and Crew's status page draws
   it. Cheapest per page, but not the visual companion the user asked for, no mockups or
   diagrams, and the most new code.

## Decided by the user

- The version is 2.0.0. Crew 1.9.0 ships by itself first.
- Superpowers is installed with Crew, as a declared dependency. Accepted with it: when
  superpowers is disabled, Crew does not load until it is enabled again, and every
  session carries superpowers' own start text.
- Way 1 above.
- Claude Code only. Codex leads keep working the requirements out in text.

## Design

### 1. Superpowers comes with Crew

- `crew/.claude-plugin/plugin.json` gets `"dependencies": ["superpowers@claude-plugins-official"]`.
- `.claude-plugin/marketplace.json` gets `"allowCrossMarketplaceDependenciesOn": ["claude-plugins-official"]`.
  Without this line Claude Code installs Crew without superpowers, and Crew then fails to
  load.
- No version range (my call). A range resolves against release tags of the superpowers
  repository, and an install fails when none matches. Crew does not hard-code the skill's
  script paths either: the lead follows the skill's own guide, so a newer superpowers
  brings its own instructions.
- The fallback for a session without superpowers ("work the task out yourself") stays in
  the code, and neither gate applies there. Codex has no such dependency field, so its
  "brainstorming unavailable" path stays too.
- `README.md` says what the update does, and what the user sees and types when
  superpowers is missing or disabled.

### 2. When the lead shows a page (my call, from the user's words)

On a new team task (`/crew`, `/crew:new-task`) the brainstorming skill has three points
where the user says yes. Each gets a page:

1. **What I understood.** The problem: what is there today, what is wanted, what is not
   part of it.
2. **The ways to do it.** Two to four options side by side, a table of what differs, and
   the lead's suggestion with its reason.
3. **The design.** The goal and the `## Done when` items, the parts, what is out of
   scope, and what is left to the engineer. The start is asked for after this one.

When nothing is open and there is one sensible way, the skill puts all three into one
message; then there is one page and one yes.

The lead's clarifying questions on the way stay in the terminal, as text. A plan change
gets a page only when the lead takes it through the skill (its scope is open).

A lead in plan mode shows no page (my call). Claude Code lets it write its plan file and
nothing else there, and run nothing, so it can neither start the page server nor write a
page. It says so in one line and works the requirements out in text as in 1.x. The
plugin sees plan mode and writes the "no page" line of part 5 itself. The README says
that pages need a lead started outside plan mode.

### 3. What a page holds

Crew ships one layout, `crew/pages/align.html`: a fragment for the skill's page server
with three labelled parts, **the problem**, **the options and what differs**, and **the
suggestion**, in that order. The lead fills it. Inside a part it is free: a table, two
boxes side by side, a diagram, a sketch of a screen made of boxes.

The three pages use the same layout (my call). Page 1 fills the problem, and the
suggestion only if the lead already leans one way; a part with nothing to say is left
out. Page 2 fills all three. On page 3 the problem is one line, the middle part shows the
chosen way as it will be built (the goal, the `## Done when` items, the parts, what is
out of scope), and the suggestion says what the user is asked to approve.

A page explains. It is not a prototype: the lead writes no product code for it and runs
nothing of the product. What must be tried first is still a step for the engineer.

### 4. Where the answer counts (my call)

In the terminal's question dialog, as today, recommended option first. Its text names
every option fully, so it can be answered without the page.

Page and dialog come in one turn: the lead writes the page, then asks. Text above a
dialog may not be on the screen while the dialog is open, so the question itself says
that a page is open and gives its address. The options on the page carry the same names
as the dialog's and cannot be clicked. The skill's own loop (show the page, end the turn,
read the click on the next one) would cost the user two actions for every confirmation,
and a click approves nothing in Crew anyway.

### 5. No page (my call)

Some users, and some machines, get no page: the user says so, the user asks to "just
start", or the page cannot be opened where they sit. The lead then writes one line with
the reason into `idle/no-page` in the task folder and carries on in text for that task.
The plugin treats that file like a shown page.

On a remote machine the page server listens on that machine only. The lead prints the
address and the port-forwarding line beside it, as the status page does. It does not
open the server to the network.

### 6. What the plugin does

- **Holds the plan back.** The first `plan.md` of a new team task is refused until the
  brainstorming skill was invoked (as today) and a page exists in the task folder or
  `idle/no-page` does. The `REQUIREMENTS:` note says both. The start is held the same
  way, for a plan that reached the folder through the shell (added while planning the
  build: the write hook does not see such a plan).
- **Keeps the pages in the task folder.** The lead starts the page server with the task
  folder as its project folder, so pages and clicks live under it, are never committed,
  and go when `/crew:cleanup` removes the folder. A role's brief does not read them.
- **Lets the pages call nobody (my call).** The skill's page frame loads a logo from
  primeradiant.com on every view unless `SUPERPOWERS_DISABLE_TELEMETRY` is set. The lead
  starts the page server with it set, so a task's pages make no request outside the
  machine.
- **Stops the server.** The plugin does, not the lead (changed while planning the
  build): when the task gets its name, when the start is approved, when the task is
  closed and when it is cleaned up. The naming renames the task folder, which a running
  page server would not survive, so the server has to go before it. The plugin stops a
  process only after the check the skill's own stop script makes.

### 7. The rules

"Requirements" is read by the lead only, at one moment, so it moves out of `RULES.md`
into `crew/rules/requirements.md`, in the way 1.9.0 moved five other parts: a stub stays
under the heading, the `REQUIREMENTS:` note names the file's full path, and `RULES.md`
stays under 50,000 characters. The new page rules (parts 2 to 5 above) live in that file.
Its line "You build and run nothing… no mockup server" becomes: the lead builds and runs
nothing of the product; the one thing it runs is the skill's page server, and the one
thing it writes outside the task's text files is a page.

The lead's skill and the `/crew` and `/crew:new-task` skills say the same.

Codex changes in one way only. `RULES.md` is shared, so where a Codex text names
"Requirements" in the rules it names the new file, and the page rules in that file say
that they hold on Claude Code: a Codex lead shows a layout as text and runs nothing, as
today. The Codex hook's plan guard is not touched.

### 8. What it costs

For the lead, per new task: the skill's page guide once (about 3,400 tokens) and up to
three pages (about 1,000 to 2,000 tokens each). The engineer and QA no longer carry the
Requirements section (about 600 tokens each).

## Checks

- The whole suite and both plugin validations.
- Live, on a scratch task from `/crew <request>`: the plugin refuses `plan.md` before a
  page; each of the three confirmations has its page and a complete dialog; the "no page"
  path works in text; the page server is stopped after the start; after `/crew:cleanup`
  no page file and no server remain.
- The dependency, in a scratch configuration folder so that the user's own install is not
  touched: installing Crew from the local marketplace brings superpowers (one download of
  superpowers into that folder); what Crew does when superpowers is disabled there is
  noted as seen. This check is the first step of the build. It decides what the README
  says about a machine without superpowers; the fallback itself stays in the code.

## Calls I made, for the user to check

1. No version range on the superpowers dependency (part 1).
2. Three confirmations get a page; one page when nothing is open; the lead's clarifying
   questions stay in the terminal (part 2).
3. A lead in plan mode shows no page and works in text (part 2).
4. The three pages share one layout, and a part with nothing to say is left out (part 3).
5. The answer counts in the terminal's dialog. Page and dialog come in one turn, and
   nothing on the page can be clicked (part 4).
6. "No page" is allowed, with one line of reason in the task folder (part 5).
7. On a remote machine the lead prints the address and the forwarding line, and never
   opens the server to the network (part 5).
8. The page server runs with the skill's outside request, a logo from primeradiant.com,
   switched off (part 6).
9. The fallback for a session without superpowers stays in the code: the tests and a
   lead started with `--plugin-dir` reach it. The first check decides only whether the
   README still describes it (changed while planning the build; it was "removed only if
   Crew cannot load there").

## Left to the builder

The wording of the rules and notes; the exact markup of `align.html`; where the page
files sit inside the task folder; how the plugin recognises the task's page server and
stops it; the README wording.

## As built and as seen (2026-12-24)

Built as designed, with these differences:

- **Superpowers cannot be disabled while Crew is enabled.** The design spoke of a machine
  where superpowers is disabled. Claude Code 2.1.358 refuses that
  (`superpowers is still required by crew`), so the case left is a machine that does not
  know the `claude-plugins-official` marketplace: Crew installs with a warning and then
  fails to load, and `claude plugin list` names the command that fixes it. Where the
  marketplace is known, installing Crew brings superpowers along
  (`+ 1 dependency: superpowers`). Removing Crew leaves superpowers behind until
  `claude plugin prune`. The README says all of this.
- **An update from 1.x does not bring superpowers.** Run in a scratch settings folder
  after the review, in both orders. Without the marketplace: the update ends with
  `1 dependency still unresolved … Is the "claude-plugins-official" marketplace added?`,
  Crew fails to load, and adding the marketplace installs superpowers at once and brings
  Crew back. With the marketplace known and superpowers not installed: the update ends
  with `1 dependency still unresolved` all the same, and Crew fails to load until
  `claude plugin install superpowers@claude-plugins-official` is run. That last command
  was seen up to its download, which was switched off for the check. The README tells
  the reader to install superpowers before updating Crew.
- **The page gate has one more way out.** A lead whose session holds no brainstorming
  skill writes `idle/no-brainstorming-skill`, as in 1.x. That file lifts the page gate
  too: without the skill there is no page server.
- **The start hold keys on a mark the plugin writes.** `idle/aligning` is written with
  the `REQUIREMENTS:` note on a machine with superpowers. A task that began before 2.0.0,
  or on a machine without superpowers, has no mark, and its start is not held. One such
  task does meet the new rule: a task that had no `plan.md` yet when 2.0.0 arrived gets
  its first `plan.md` refused once, with the way out in the refusal.
- **The skill's call counts after a plan too.** A lead that wrote `plan.md` through the
  shell without the skill is held at the start and told to invoke it. That call is
  recorded while the task has the mark, though the plan is there. The review found that
  it was not, which left the hold with no way out.
- **A handoff before the first page** writes the "no page" line itself
  (`handed over before a page was shown`), so the plan the lead hands over is not
  refused.
- **A migration stops the page server and leaves the pages behind.** The folder moves
  to the other tool without `.superpowers`: Codex shows no page and sends only the
  task's own files to another machine.
- **Crew does read the skill's file layout**, against what part 1 says. The plugin
  finds a page as `.superpowers/brainstorm/<session>/content/*.html` and the server by
  `state/server.pid`, `state/server-instance-id` and `--brainstorm-server-id=` on its
  command line, as superpowers 7.0.2 has them. If a later superpowers moves them, the
  refusal says where the plugin looks, and the "no page" line still lets a plan
  through. There is still no version range.
- **The layout carries a style for tables.** The skill's frame gives a plain table no
  spacing, which a screenshot of a served page showed.
- **How the server is stopped.** One `SIGTERM` and no wait. A running process whose
  command line cannot be read is left alone, with its files. The close is read from the
  task's files at the end of the lead's turn, and only when the task folder holds pages.
- **Crew overrules three rules of the skill's page guide**, not one: the offer before
  the first page, the terminal for requirements and trade-offs, and the turn that ends
  after a page. The rules name all three.
- **The lead's own skill text is unchanged.** It is restored after a compaction and has
  a size limit. The rules, the `/crew` skill and the `/crew:new-task` skill carry the
  page.

Seen on Claude Code 2.1.358 with superpowers 7.0.2, on scratch tasks with a Sonnet lead.
The browser was a stand-in that logs the address, so no window opened.

| Run | Request | Seen |
|---|---|---|
| 1 | one open choice (shell or Node) | The lead read the rules, invoked the skill, started the server with the outside request off, wrote one page from the layout and asked in the same turn. The question named the address and both options in full. The served page loaded nothing from outside the machine, and a request without the key got 403. Naming the task stopped the server and moved the folder. The team built the script and the task closed. |
| 2 | "No page please, text only" | The real hook, asked twice a second about `plan.md`: refused (skill not invoked), refused (waits for a page), allowed once `idle/no-page` held the lead's line. No server was started. |
| 3 | lead started in plan mode | The plugin wrote the `plan mode:` line, the note told the lead there is no page, and the lead asked for the design in a dialog. The run was stopped there. |
| 4 | a tool with storage and commands open | Two clarifying questions in the terminal without a page. Then a page of the ways with a dialog of two questions, then a page of the design with its dialog, then `plan.md`. |

- **Two pages, not three, on run 4.** The lead put what it had understood into "The
  problem" of the page of the ways and asked no separate yes for it. Every confirmation
  it asked for had its page. A page for "what I understood" alone was not seen in four
  runs, and the rules were left as they are.
- **Of a dialog with two questions, only the first names the address.**
- **The close and the clean-up** were checked with the skill's real server started by
  hand on the task, because a lead has no reason to run one after the start. The close
  stopped it within five seconds of the lead's next turn end. `/crew:cleanup` stopped it
  and removed the folder with the pages.
- **A server whose lead is gone ends by itself.** After the lead's terminal was closed
  with a server running, the skill's server stopped within 30 seconds
  (`owner process exited`).
- All four runs left no file in the settings folders, no task folder and no process.
- **A page was looked at** as a screenshot of what the skill's server serves, before and
  after the table style: the headline, the three labelled parts, the table and the
  frame's for-and-against boxes read well. No page was opened in a person's browser.
- **The skill's server has no handler for the stop signal**: it ends on the spot and
  writes nothing afterwards, so a folder that moves or goes right after the signal
  cannot come back.

What it costs the lead, from its session records (one run each):

| | Designed | Seen |
|---|---|---|
| The skill's page guide and the layout, once per task | about 3,400 tokens | about 6,200 |
| One page | 1,000 to 2,000 tokens | 1,000 to 1,700 written, about 1,100 kept in context |
| `RULES.md`, for every role | about 600 tokens less | 1,754 characters less (about 500 tokens) |
| The lead's first read of the rules | | about 1,400 tokens more: it reads `rules/requirements.md` too |
