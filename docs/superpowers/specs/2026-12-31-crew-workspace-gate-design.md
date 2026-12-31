# Crew 2.3.1: product code in a workspace waits for the approved checklist

Short design, for a small change. Date: 2026-12-31.

## Why

Three rules of the flow say "only after the lead approved": product code after the
engineer's checklist, a plan change after its steps, QA's test code after its checklist.
Since 2.1.0 the plugin holds a teammate's write to them.

The gate looks at where a file lies. A file of the task folder is free, and since 2.3.0
so is every file of a marked work area outside it. Crew 2.3.0 also tells each role to
keep its workspace (a git worktree or a clone) in its part of the work area. So the
product code a role edits now lies where the gate does not look, and an engineer can
change it before the lead has approved the checklist. The review of 2.3.0 named this,
and the user chose to close it as a release of its own.

## Goal

A teammate's write to a file of a git checkout inside the work area is held exactly as
a write to product code in the task's own checkout is held.

## Not goals

- Holding what is no checkout: logs, build folders, downloads and scratch scripts in a
  role's part stay free, as they are today.
- Holding writes made through the shell. The gate checks the write tools, as before.
- Changing what the lead may write (its own part and the mark).

## What must not happen

- A role that follows the flow meets the gate: once its checklist is approved, a write
  in its workspace goes through like any other product edit.
- A hook that gets slow: the check costs a few file lookups, and only for a teammate's
  write inside the work area.

## Approaches

1. **By `.git` on the path (chosen).** A file is workspace code when a folder between
   it and the work area's root holds `.git` (a folder in a clone, a file in a git
   worktree). No list to keep, right for both kinds of workspace, and a handful of
   lookups per write.
2. **Hold everything in a part except named scratch folders.** It would refuse a log or
   a build folder before the approval, and needs a list of names that every project
   would want to change.
3. **Ask git for each write.** Exact, but it starts a process for every write of every
   teammate, in a hook that has seconds.

## The design

- **One function** says whether a file lies in a checkout inside the work area: it
  walks from the file's folder up to the work area's root and looks for `.git` in each
  folder on the way. The root itself is not looked at (2.3.0 refuses a work area that
  is a checkout).
- **The root** is the task folder for a file of the task folder, so a clone beside
  `tmp/` counts like one in it, and the work area's folder for a marked work area
  outside the task folder. The walk never goes above the root: a task folder that lies
  inside a repo (every Codex task folder does) is no checkout by that.
- **Claude Code** (`crew/hooks/mates.js`): a file in the task folder or in a marked
  work area stays free unless that function says it is workspace code. Workspace code
  falls through to the checks that are there today: no checklist yet, not reviewed,
  rejected, and for an engineer the steps of its plan change. Nothing is held before the
  start is approved, as today.
- **A teammate the plugin cannot place yet** is refused a write to workspace code in
  `tmp/` of any task folder it could belong to, with the text it gets today for product
  code: open your brief first.
- **Codex** (`crew/codex/guards.js`): a worker's patch to workspace code in the work
  area answers `Checklist review required.` until its checklist is approved. A patch to
  a file below a `.git` folder there is refused as repository records, as in the
  checkout.
- **The refusal texts** say what stays free: the task's own files and what is no
  checkout in your part of the work area.
- **Texts:** the README's limit ("a workspace there is not held by that gate") is
  replaced by the rule; `rules/cleanup.md` and `RULES.md` get one sentence each where
  they introduce the workspace.
- **Version 2.3.1** in both manifests.

## Limits, named

- A workspace that is a tree of several repos with no git at its top: a file at the
  tree's top, outside every repo, is free.
- Sources unpacked without git (an archive) are not seen as a workspace.
- A build folder inside a checkout is held like the code beside it. Before the approval
  nothing is built, so this costs nothing in the flow.
- Writes through the shell are not seen.

## Checks before the release

- Tests first, for both tools: a workspace file in `tmp/<role>/` and in a marked work
  area outside the task folder is refused without an approved checklist and goes
  through with one; a log beside the workspace is free in both states; a git worktree
  (`.git` is a file) counts; an unplaced teammate is sent to its brief.
- The whole suite, `claude plugin validate`, and one fresh reviewer on the branch.

## Left to the builder

The exact wording of the changed refusal sentence, and where the shared function lives
(`area.js` is the natural place).

## As built (2026-12-31)

Built as designed, with the root of the walk as stated above. 730 tests pass (727 before);
both plugin validations pass.

One reviewer read the whole branch and compared 1,338 calls of both hooks before and after
the change. Every answer that changed is a file of a checkout going from free to held;
nothing changed for the lead, for a file outside a checkout, or before the start is
approved. What it found, fixed here with tests first:

- **Codex, older than this change:** a worker with an approved checklist was refused a
  workspace file whose name looks like a task record (`.gitignore`, `plan.md`, `done.md`,
  `cleanup-*`, `qa-report.md`), because the rules for the task's own records go by a
  file's name at any depth. A workspace's file now ends at the checklist check.
- **Three texts:** the README said a tree of several repos is not seen at all (a file
  inside one of its repos is held); the README and `RULES.md` still said the gate holds
  "outside the task folder"; the refusal called every file of the task folder free.

Left as they are:

- In Codex the `.git` check goes by exact case, so on a case-insensitive drive an
  odd-cased path passes it once the checklist is approved.
- A paused teammate in Claude Code can still edit workspace code in the task folder: the
  pause check goes by "inside the task folder". It is a change of its own.
- The lead may write into a clone in its own part; its rule says it writes no code.
- Not seen live with a scratch team.

