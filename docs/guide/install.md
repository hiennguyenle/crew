# Install and update

What Crew needs, how to install and update it, and how to switch from the old plugin `workflow`. Back to the [README](../../README.md).

## Requirements

- Claude Code 2.1.224 or later (sessions message each other with its built-in
  cross-session messaging).
- `node` and `git` on your PATH. The plugin's hook is one node script with no
  dependencies.
- All three sessions on the same machine, opened in the same repo.
- The superpowers plugin (`superpowers@claude-plugins-official`). Claude Code installs it
  with Crew: see [Superpowers comes with Crew](#superpowers-comes-with-crew).

## Install

Inside Claude Code:

```
/plugin marketplace add hiennguyenle/crew
/plugin install crew@hien-tools
```

Or from a shell:

```bash
claude plugin marketplace add hiennguyenle/crew
claude plugin install crew@hien-tools
```

Then restart open sessions.

To update later:

```bash
claude plugin marketplace update hien-tools
claude plugin update crew@hien-tools
```

The update from 1.x to 2.0.0 needs one more line first: see
[Superpowers comes with Crew](#superpowers-comes-with-crew).

### Superpowers comes with Crew

From 2.0.0 Crew needs the superpowers plugin. The lead works a new task out with you
through its brainstorming skill and shows you its pages (see
[Requirements through the brainstorming skill](planning.md#requirements-through-the-brainstorming-skill)).
Crew names superpowers as a dependency, so installing Crew installs superpowers too.
What follows was checked on Claude Code 2.1.358.

- **The machine must know the marketplace that lists superpowers**,
  `claude-plugins-official`. Where it does not, the install of Crew ends with
  `dependency "superpowers@claude-plugins-official" was not installed (no marketplace you
  have added lists it)`, and `claude plugin list` shows Crew as `failed to load`. Add the
  marketplace, and Claude Code installs superpowers at once:

  ```bash
  claude plugin marketplace add anthropics/claude-plugins-official
  ```

- **An update from 1.x does not install superpowers.** `claude plugin update` ends
  with `1 dependency still unresolved: superpowers@claude-plugins-official`, and
  `claude plugin list` shows Crew as `failed to load` until superpowers is there. On a
  machine with Crew 1.x, install superpowers first (and add its marketplace before
  that, with the line above, where the machine does not know it):

  ```bash
  claude plugin install superpowers@claude-plugins-official
  claude plugin marketplace update hien-tools
  claude plugin update crew@hien-tools
  ```

  Then restart open sessions. If you updated Crew first, the first of the three lines
  is the one that is missing.
- **Superpowers cannot be disabled while Crew is enabled.** Claude Code refuses with
  `superpowers is still required by crew`. To switch both off, disable Crew first.
- **After you uninstall Crew**, `claude plugin prune` removes a superpowers that was
  installed only for Crew.
- Every session then carries superpowers' own start text as well as Crew's.

### Coming from `workflow` (0.13.0 or earlier)

Until 0.13.0 the plugin was named `workflow` and its commands started with `/workflow`,
right next to Claude Code's built-in `/workflows`. From 0.14.0 it is `crew`. To switch:

1. Finish or stop the tasks that are running. A session started under the old name keeps
   sending `[workflow]` notices, which the new plugin does not check, and a running team
   cannot be carried over.
2. Replace the plugin:

   ```bash
   claude plugin marketplace update hien-tools
   claude plugin uninstall workflow@hien-tools
   claude plugin install crew@hien-tools
   ```

3. Move the stored tasks and role records. Each line does nothing if the new folder
   already exists:

   ```bash
   [ -e ~/.crew ] || mv ~/.workflow ~/.crew
   [ -e ~/.claude/crew-roles ] || mv ~/.claude/workflow-roles ~/.claude/crew-roles
   ```

4. Restart open sessions.

`WORKFLOW_HOME` and `WORKFLOW_DOCTOR_SETTINGS` are now `CREW_HOME` and
`CREW_DOCTOR_SETTINGS`.
