# Crew 0.24.0: `/crew:migrate`

Date: 2026-12-06. Status: approved by the user on 2026-12-06.

## Intent

A task that was started on an older crew version keeps working, because the plugin still
reads the old layout. But it stays old: its files are outside the repo, it carries role
and teammate names the rules no longer use, and sessions opened before an update work
from old rules.

The user wants one command, typed in the lead's terminal, that brings such a task to the
current layout while it is running. In their words: it tells the teammates to pause and
update their progress, and when the conversion is done it spawns them again so they
continue with the new structure. "Include everything."

## Goals, non-goals, anti-goals

Goals:

- One command converts everything the plugin knows as old about the session's task:
  1. **The folder.** `~/.crew/<repo>/<task>/` (before 0.22.0) moves to
     `<repo>/.crew/<task>/`.
  2. **The lead's old role name.** `principal-engineer` (before 0.20.0) becomes `lead`.
  3. **The numbered teammate names.** `engineer-2` to `engineer-5` and `qa-2` (0.19.0)
     become `engineer-ben`, `engineer-cara`, `engineer-dan`, `engineer-emma` and
     `qa-tess`.
  4. **Sessions on old rules.** Every engineer and QA is closed and opened again, so it
     reads the current rules and gets the new folder.
- No work is lost: before a teammate is closed it stops at a safe point and writes down
  where it is.
- The user sees what will change and says yes once, before anything changes.
- A task that is already current is told so, and nothing happens.

Non-goals:

- Migrating a task from a session that is not its lead, or all tasks of a repo at once.
- Removing the plugin's support for the old layout. A task that is never migrated keeps
  working.
- A fixed format for `plan.md` (the user decided against one for 0.23.0).
- Keeping a backup copy of the old folder (see "Not covered").
- Changing anything in the repo's own files, or in git.

Anti-goals:

- A task left half converted: files in both places, or records that point at a folder
  that is gone.
- A teammate closed in the middle of an edit with nothing written down.
- Converting while a teammate is still open and writing to the old folder.

## Decided by the user

- 2026-12-05: the command is for the lead only; it pauses the teammates, has them
  update their progress, converts, and spawns them again.
- 2026-12-05: it converts all three items I listed (folder, old role name, sessions on
  old rules). Item 3 above (the numbered names) I found afterwards; it is in because the
  user said "include everything". My call, theirs to strike.
- 2026-12-05: it ships after 0.23.0, as its own release.

## What exists today

- `taskDir()` in `role-hook.js`: a task that has a folder in the old home keeps it; the
  in-repo folder is used only when the old one does not exist. So the move is "copy,
  then remove the old folder", and from then on every session finds the new one.
- Role records in `~/.claude/crew-roles/<session id>.json` hold `role`, `task`, `cwd`,
  `dir`, and where they apply `mode`, `made` and `ask`. A record's `dir` is believed
  as it is stored, when it is `<a folder>/.crew/<task>` or inside the old home; whether
  the folder still exists is not checked. So a record that names a folder that was
  moved away points at nothing until it is rewritten. `made: true`
  vouches for an in-repo folder: without a vouching record, the next lead command asks
  "is this plan yours?".
- `/crew:cleanup` is the pattern for a command that changes files: the hook's note says
  what exists and gives the exact command; the lead runs it after the user confirms;
  the script (`cleanup.js`) does the work and checks every path itself.
- `/crew:standup` is the pattern for asking every role something: ready-made notices in
  the note, a file per role, one reply each.
- `/crew:continue` tells a team lead whom to spawn (`block()` in `continue.js`): nobody
  before the start is approved or after the pass; otherwise the first engineer and QA
  and every other QA the plan names, and of the other engineers only those with work
  open. The spawn requests themselves are in `teamBlock()` in `role-hook.js`.
- Two sessions can hold the lead role on one task folder (`otherLeads()` in
  `continue.js`); the board follows the record that was written last.
- The lead stops a teammate with `TaskStop` and the teammate's name as the task id; it
  leaves the team file within about 2 seconds (seen live, 0.21.0).
- A lead's session gets a new plugin version only after a restart. In team mode a
  restarted lead has no teammates until it spawns them. So the teammates a migrating
  team lead finds were spawned by the current plugin: they know the current rules, and
  what is old for them is the folder path they were given. A session on old rules is a
  three-terminal engineer or QA that was not restarted. (A lead started with
  `--plugin-dir` reads the hooks from disk at every call, so the script does not rely
  on this: it checks the team file itself.)
- No hook stops the lead from running a script: the lead's write guard covers the
  file-writing tools only. The lead's role text says it runs no script, so the skill
  text must name this command as the exception, as cleanup's does.

## Approaches

- **A. Note, script and a pause step in the rules (picked, my call).** The hook's note
  says what is old and gives the notices and the command. The lead asks the user once,
  pauses the teammates, stops them, runs `migrate.js`, and spawns again from what the
  script prints. All file work is in the script, with tests.
- B. The lead converts by hand with shell commands, from the skill text. No new code.
  But the lead would move folders, edit role records outside its task folder and rename
  files by its own reading, with no check and no test. A half-done move is the anti-goal.
- C. Convert without a command, on the next `/crew:continue` or role command. No step
  for the user. But a folder would move while teammates still hold the old path, and the
  user asked for a command they decide to run.
- D. As A, without the pause: stop the teammates at once, since the files are the
  record. Faster. But a teammate stopped in the middle of an edit leaves nothing saying
  where it was, and the user asked for the pause.

## Design

### The command

`/crew:migrate`, typed in the lead's terminal. No argument; the session's own task.
A new skill `crew/skills/migrate/SKILL.md`, a new script `crew/hooks/migrate.js`, one
branch in `onPrompt` of `role-hook.js`, and `migrate` in `COMMANDS`.

### The note (`CREW MIGRATE`)

- **No role, not the lead, another task named, folder gone:** change nothing; tell the
  user where to type it. Same pattern as the other commands.
- **Nothing is old:** `this task is in the current layout; nothing to migrate`.
- **Something is old.** The note lists, from the script's dry run:
  - the folder now and the folder after, or the reason it cannot move (the repo's
    `.crew` cannot be used; a folder of that name is already there; a link inside the
    task folder);
  - per file: the old names found and how often, and the files that get a new name;
  - the role records that will be rewritten (a count);
  - who is on the team now, each with its ready-made pause notice; in three terminals,
    each role that has joined, with its address and notice, as the standup note does;
  - the command to run for the conversion, with every path quoted.

Nothing a task file says goes into the note unchecked: names are the plugin's own fixed
names, files are named from the plan's staff or by a strict pattern, counts are numbers.

### The steps (skill text)

1. Tell the user what will change, from the note, and ask once: migrate now, or not.
   On a no, change nothing.
2. **Pause.** Send each teammate the notice from the note. Tell the user who was asked.
   End the turn; replies arrive as notices.
3. When every asked teammate has replied `paused`, or the user says to go on without
   one: on a team, stop each teammate (`TaskStop`, its name). In three terminals, ask
   the user to close the engineer's and QA's terminals and to say when that is done.
4. **Convert.** Run the command from the note. It refuses while the lead's team file
   still lists a teammate.
   If it says a teammate is still listed, wait a few seconds and run it once more.
   If it says nothing was changed: tell the user why, and bring the team back with the
   spawn requests it printed (they are for the folder as it is).
5. Read what the script printed: the new task folder is the task folder from now on.
   Read the rules and the role text again, then the task files.
6. **Carry on.** On a team: spawn each role the script's output gives a spawn request
   for, unchanged. In three terminals: tell the user the commands that open the engineer
   and QA again (`claude --resume <task>-<role>`). A task that has passed: spawn nobody.
7. Tell the user in a few lines what was converted and who is back.

### The pause (rules, a new short section)

A notice from the lead with `ask: pause: ...` and `file: <that role's standup file>`:

- Finish the edit in hand. Start no new step. Revert nothing.
- Tick the steps that are done in your checklist, and nothing that is not.
- Write the file in the standup form. Under `## In progress` say exactly where you
  stopped and which files hold unfinished changes.
- Reply to the lead with one notice: `ask: paused: <one line>`. Then do nothing until
  you are stopped or told to carry on.

A session on old rules does not know this section. The notice text itself says the four
points in one line, so such a session can follow it too. A session whose plugin is from
before 0.20.0 cannot answer at all (its message guard does not know the `lead` role):
the lead tells the user it will not reply, and the user closes it as it is.

### The script (`migrate.js`)

`node migrate.js --session <lead's session id> [--apply]` (as built: the lead's record holds the repo and the task)
prints what it would do. With `--apply` it does it.

The conversion is built next to the task and swapped in, so the task is whole at every
moment, also when the script is killed:

1. **Check.** Refuse, changing nothing, when:
   - the session is not the lead of the task;
   - the lead's team file lists anyone but `team-lead`;
   - another session holds the lead role on this folder and its team file lists a
     teammate (the output names them: the user closes those first);
   - the task folder holds a link.
2. **Where it goes.** The repo's `.crew/<task>/` when the task is in the old home, the
   repo's `.crew` can be used and no folder of that name is there. Otherwise the folder
   stays where it is and only the names are converted; the output says why it stays.
3. **Stage.** Copy the task folder to `.migrate-<task>` next to where it goes (a name
   that can never be a task). The `idle/` folder is not copied: the lead's own mark in
   it is written again at the next spawn. Then, in the stage only:
   - rename the files that carry an old name, unless a file with the new name exists:
     then the old file keeps its name and is listed as left alone. Nothing is ever
     overwritten;
   - in every `.md` file directly in the folder, replace each old name where it stands
     alone (no letter, digit, `_` or `-` before or after it), and each renamed file's
     old file name by its new one;
   - in `sessions.md`, only the role at the start of a line is replaced. The session
     name after it stays: sessions are addressed by their real name.
4. **Compare** the stage with the original: the same files after the renames, in every
   subfolder, the same bytes for every file with no replacement, and exactly the
   replaced text for the others. Nothing more may be in the stage.
5. **Swap.** Rename the original to `.migrated-<task>` next to itself, then rename the
   stage to `<task>`. Each is one rename inside one folder.
6. **Records.** Rewrite every role record of the task: `dir` to the task's folder,
   `principal-engineer` to `lead`, every other field kept; the lead's own record gets
   `made: true` and is written last, so the board keeps following it.
7. **Clean.** Remove `.migrated-<task>`, and the repo's folder in the old home when
   nothing else is in it (as `/crew:cleanup` does). The stage's mark file
   (`.crew-migrate`) stays in the new folder until this is done and is removed last:
   while it is there, the next run knows something is left.
8. **Print:** the task folder, what was renamed, replaced and left alone, and on a team
   the spawn requests for whom `/crew:continue` would spawn (see "What exists today").

What a failure leaves:

- **Before the swap:** the stage is removed; nothing else was touched. The output says
  nothing was changed and prints the spawn requests for the folder as it is.
- **Between the two renames of the swap** (a kill): the original is under
  `.migrated-<task>` and the stage is whole. The next run sees both and finishes from
  step 5. Until then no session finds the task; the output of the next run says so.
- **After the swap:** the task is converted and in use. A record that was not rewritten
  still names the old place, and its session is told the folder is gone. So a record of
  this task that names the old place counts as "something is old": the next run
  rewrites it, and removes a left-over `.migrated-<task>`.
- **A stage left by a kill before the swap** is removed by the next run, which starts
  over.

As built, after the final review (2026-12-06). The review found that the first build
swapped in the other order for a move, took any marked folder in the repo for the
converted task, and said "nothing was changed" after the swap. Now:

- The script accepts as a cut run only what its own order can leave: an original set
  aside (`.migrated-<task>`, next to the task or in the old home), or the converted
  folder in use with its mark still on. While the task's own folder exists, a folder of
  its name in the repo is never the task, marked or not; the names are then converted in
  place. With the task's folder gone and nothing set aside, the answer is "the folder is
  gone".
- The mark's content is only compared with the two places the task can come from. No
  path is built from it.
- Original set aside and no stage: the original is put back and the run starts over.
- The second rename fails: the original is put back, and "nothing was changed" is true.
  If that fails too, the output says the run stopped, and the next run finishes it.
- After the swap a failure never says "nothing was changed": the output says the task
  was converted, names the folder and what is left, and says to spawn nobody until the
  same command has run again.
- The lead's record gets `made: true` only when this run did the swap or the original is
  still set aside on this machine.
- A file that is not UTF-8 text is copied as it is and listed as left alone when it
  carries an old name. A name counts as taken in any spelling of its case, and by a
  folder too. A task folder that is itself a link is refused. A record that names no
  repo keeps its folder where it is.
- Error texts of the system are not printed (they carry paths from inside the folder):
  the script says which step failed, and the error code.

Closed afterwards at the user's request (the review's minors):

- `CREW_HOME` with a slash at its end is the same home.
- In the three-terminal note a line of `sessions.md` is printed only when it reads as a
  session name; otherwise the role gets no notice and the user closes its terminal.
- A teammate whose name cannot be shown gets a line that says so.
- A run that fails before the swap removes the `.crew` it made.
- A file is found under its name in any case.
- A lock file (`.migrating-<task>`, the run's process id) keeps two runs apart; the lock
  of a run that is gone holds nothing.
- Only this repo's own folder in the old home moves into the repo.
- The empty folder of the repo in the old home is removed also by a run that finishes a
  cut one.
- In three terminals the output names the role commands; a resumed session is given its
  role command again, which ends its pause.
- `/crew:cleanup <task>` shows and removes what an unfinished run left: its stage and
  its lock always, the original it set aside only together with the converted folder
  (the one that still carries the mark). Next to any other folder, or alone, the aside
  may be the task itself: it is named and left alone.

The old names and their new ones:

| Old | New | Where |
|---|---|---|
| `principal-engineer` | `lead` | `sessions.md` (the role), review headings, `standup-principal-engineer.md`, text, role records |
| `engineer-2` … `engineer-5` | `engineer-ben`, `engineer-cara`, `engineer-dan`, `engineer-emma` | `plan.md` (`Engineer:` lines), `impl-checklist-<name>.md`, `questions-<name>.md`, `standup-<name>.md`, text |
| `qa-2` | `qa-tess` | `plan.md` (`QA:` lines), `test-checklist-<name>.md`, `questions-<name>.md`, `standup-<name>.md`, text |

A plan that names both an old and its new name (`engineer-2` and `engineer-ben`) is not
renamed for that pair, in files or in text; the output says so.

### Everything else the change reaches

- `/crew:continue` and the role commands: when the task is in the old home, one line for
  the lead to pass on once: `/crew:migrate` moves it into the repo.
- README: the command in the table, a section "Bringing an old task up to date", the
  "Coming from an older version" notes pointing at it.
- `RULES.md`: the pause section; the engineer's and QA's role texts get one line
  pointing at it.
- Version 0.24.0; an entry in `docs/workflow-build-ledger.md`.

## Constraints

- No dependency, Node only.
- The script never follows a link and never writes outside: the old task folder, the
  repo's `.crew`, and the role-records folder.
- Every path in a command the note offers is single-quoted, as the board command is.
- Hook notes stay under the 10,000-character limit: a long list of files is cut with
  "and <n> more".
- The pause notice passes the plugin's own message guard.

## Left to the builder

- The exact wording of the note, the skill text and the pause section.
- Whether the dry run and the note share one function (they should print the same facts).
- How the script learns the plugin's fixed names and the spawn requests (import from
  `role-hook.js`, which exports `teamBlock` for it).

## Checks before it ships

- `node --test crew/hooks/role-hook.test.js` passes, with tests on fixture folders for:
  each refusal; the move with and without renames; names only, in the repo and in the
  old home; a pair that is not renamed; a rename whose target exists; `sessions.md`
  keeping the session name; a failure before the swap leaving everything as it was; a
  run that finishes a swap that was cut; the records after, the lead's written last;
  the spawn requests in the output; the note in each case.
- One live team run on a cheap model: a task in a scratch old home with an engineer and
  QA open; `/crew:migrate` pauses both, stops them, moves the folder, and the engineer
  that is spawned again carries on from its checklist in the new folder.

## Not covered

- **No backup is kept.** The original is set aside during the swap and removed when the
  conversion is complete. The comparison in step 4 is what stands in for a backup.
- **Session names are not changed.** A lead from before 0.20.0 keeps the name
  `<task>-principal-engineer`; `claude --resume` finds it under that name.
- **A three-terminal session that was not closed and still runs a plugin from before
  0.22.0** works from the old path and can make the old folder again. The old folder
  then wins, as today, and the role commands say `TWO FOLDERS`. The user closes that
  session and removes the old folder with `/crew:cleanup`.
- **A teammate that does not answer the pause** (it waits in a dialog). The user can
  tell the lead to go on; that teammate is stopped where it is, and its checklist says
  only what it had ticked.
- **Old names inside the repo's own files, in git history or in session names** are not
  changed.
- **Three terminals:** the script cannot see whether the other terminals are closed. The
  lead asks the user, and takes their word.
- **builder-105:** nothing is changed there by this release. The command is run by the
  user, per task, after the plugin is updated there.

## My calls after the builder check (2026-12-06)

A reviewer read this design as its builder. These are the points it raised that I
settled; each is in the text above.

- **Stage and swap** instead of "copy, then delete": the task is whole at every moment,
  and a run that was cut is finished or undone by the next one.
- **Names are converted also when the folder cannot move** (a folder of that name is
  already in the repo, or the repo's `.crew` cannot be used).
- **Another lead with teammates open on the same task: refuse**, naming them.
- **A rename never overwrites.** Where the new name exists, the old file stays.
- **`sessions.md` keeps the session names**; only the role is renamed.
- **Who comes back** is who `/crew:continue` would spawn. An extra engineer whose work
  is all done is paused, stopped and not spawned again.
- **When the conversion fails** the team comes back on the layout as it is.
- **A session from before 0.20.0 is not asked to reply**; the user closes it.
