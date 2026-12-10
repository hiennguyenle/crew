# crew 0.42.0: /crew:teleport

## Why
The user wants to move a running task from one machine to another (host A to host B) without
redoing it, and to have it running on B at the end, not only copied.

## Decided with the user
- The name `/crew:teleport`; the lead asks for the ssh host name when none is given.
- The code travels by git: a `wip/<task>` branch, pushed to origin and checked out on B.
- On B the lead is started in tmux with `/crew:continue <task>`; the user attaches.
- On A the team is stopped and the lead gives its role up after success.

## Approaches
- Git branch (chosen): clean, B needs access to the remote.
- rsync of the working tree: works without a remote, but copies build output and can overwrite B.
- Copying transcripts to keep memory: depends on Claude Code internals; ruled out. Teammates
  restart from their standup files, which the pause makes them write.

## Design
`/crew:teleport [host] [path]` pauses the task (pause.js) and gives the lead one command:
`node teleport.js <host> <task dir> <session> [path]`. The script runs five steps and stops at
the first miss with the fix: check B (key login with BatchMode, tools, crew version, the repo
there), commit and push `wip/<task>` (never on the user's branch), fetch or clone and check
out on B (refuses a dirty checkout), tar the task folder over ssh (keeps mtimes for the
done.md check; leaves out idle/, sessions.md), start `claude "/crew:continue <task>"` in tmux
`crew-<task>`. Then it writes `teleported.md` on A and removes A's lead record; the lead stops
its teammates. `/crew:continue` on A lists the task as teleported and refuses to take it back
until `teleported.md` is removed.

## Left to the user
The folder-trust prompt and the "is this plan yours" question on B; ssh keys and installs on B.
