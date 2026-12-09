# crew 0.40.0: /crew:pause

## Why
The user wants to stop a running task for a while (step away, rethink the plan, free the machine)
and pick it up later exactly where it was, without losing the teammates' memory.

## Decided with the user
- `/crew:pause` in the lead's terminal; `/crew:continue` in that terminal ends it.
- Hard pause: teammates and the lead are held by the plugin, not only asked.
- Jobs already running (a build, a flash, a soak) finish; their results wait.

## Approach (the one sensible way)
Reuse the existing pause protocol of the rules (the pause notice, the standup file, the `paused`
reply, `carry on`) and add `paused.md` in the task folder, which the hook enforces. Closing the
teammates' sessions was ruled out: they would lose their memory and need a full respawn.

## Design
- `/crew:pause` (lead only): the hook writes `paused.md` and gives the lead the pause notice for
  every teammate (team members, or sessions.md in three terminals). The lead waits for the replies
  and tells the user who stopped where.
- While `paused.md` exists, PreToolUse denies: the lead's spawns of an engineer or QA, and any
  message to the team but the pause and carry-on notices; an engineer's or QA's Bash, and its
  edits outside the task folder. Bash now comes to the hook (hooks.json); a session with no role
  returns at once.
- A teammate in its own pane has no record: the paused task of its repo is taken as its task.
- `/crew:continue` in the lead's terminal of a paused task removes the file and gives the
  carry-on notices; `/crew:continue` in another session that takes the task over removes it too.
- The terminal board, the status-bar line and the dashboard show `paused` (the dashboard a banner).

## Left out
Killing running jobs; closing sessions; pausing one teammate alone.
