# Crew rules: standup and estimation

One part of the crew rules, read when its moment comes: `/crew:standup` or `/crew:estimation` is typed, or a `standup` or `estimate` notice arrives. `RULES.md`, one folder up, holds the rest and is read first; a section named in quotes that is not in this file is there, or in the file that its heading there names.

## Standup

`/crew:standup`, typed in the lead's terminal, collects where every role
stands, the way a daily standup does: what is done, what is in progress, what is still
pending. The lead gives the user the summary.

A standup is read-only. It starts no step, approves nothing, and changes no task file
except the standup files. It is not the closing report of the task.

| File | Written by | Holds |
|---|---|---|
| `standup-<role>.md` | each role | that role's own report, replaced at each standup |
| `standup.md` | lead | the summary of the latest standup |

A role's report has exactly this form:

```
# Standup: <role> on <task>
Time: <date and time>

## Done
## In progress
## Pending
## Waiting on
```

Report your own work only, one line per item, and write `none` under an empty heading.
Take it from the task files and the repo as they are now, not from memory. A step that
is your turn and not done goes under `## Pending`, marked `(my turn)`; you do not do it
because of the standup. Under `## Waiting on`, name the role or the user.

1. **Ask.** The lead writes its own report and sends each other role one notice
   with `file: <that role's standup file>` and
   `ask: standup: write this file, then reply with one standup report notice`.
2. **Report.** A role that receives it writes the file the notice names and replies to
   the lead with one notice: `file:` the same file, and
   `ask: standup report: <one line: where you stand>`. Then it carries on with exactly
   what it was doing before the notice. If it was waiting, it keeps waiting.
3. **Summarise.** When every role it asked has reported, or the user asks for the
   report now, the lead reads the reports and checks them against the task
   files. It writes `standup.md`: the step of the flow the task is at, then per role
   what is done, in progress, pending and waited on, then what is needed from the
   user. A role that did not report is marked `no report` and filled in from the task
   files. Where a report and a task file disagree, the file wins and the mismatch is
   listed. The lead gives the user that report, and sends each role that
   reported one notice with `file: <standup.md>` and
   `ask: standup summary: read it, no reply`.
4. **Read.** A role that receives the summary reads it and tells its user in one line.

A `standup report` and a `standup summary` notice are never answered. A report file
counts for a standup only once its `standup report` notice has arrived; an older file
is stale.

## Estimation

`/crew:estimation`, typed in the lead's terminal: when will the whole task be done? The
lead sends each engineer and QA one notice with `file: <its estimate-<role>.md>` and
`ask: estimate: ...`. A role that receives it writes one line per open card that is its
own, `Part <n>: <hours>h (<low>-<high>h): <reason>` (or `Change <n>: ...`), counting only
its own remaining work in hours of its working time, and replies with one notice
`ask: estimate report: <its total>h`. Then it carries on with what it was doing. The lead
runs the command its note gives: the plugin checks each guess against the pace that role
really had (how fast it ticked its checklist), lays the cards out in order and writes
`estimate.md`. The lead reports the total and every card to the user. An estimate starts no
step and approves nothing.
