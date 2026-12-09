// The progress of a crew task, for the user: who is working or idle and how far the task
// is. Read from the task files (the gates /crew:continue reads), Claude Code's team file
// (isActive per teammate, which is not documented: without it the state reads "?"), the
// teammates' tmux panes, and the time role-hook.js writes down when a teammate goes idle.
// It changes nothing, and costs no model turn.
//
// usage: node status.js --watch <task folder>   a board, redrawn every 2 seconds
//        node status.js --line                  one line for the lead's status bar (its JSON on stdin)
// role-hook.js also takes note() from here, for /crew:status.

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const { statePath, readState, staffed, nameRole, fileKey, laidOff, PM_AGENT, safeCwd, taskHomes, taskDir, TASK_RE, idleFile } = require('./role-hook.js');
const { stage, read, verdict } = require('./continue.js');
const { activity } = require('./activity.js');

const HOLDS_UP = ["the lead's review", 'an answer'];

// The live team lead of the task: the newest record. A role command writes it and every spawn touches it
// (role-hook.js), so after /crew:continue it is the new lead, and the older one again once the user went
// back to it and it spawned its teammates.
function leadOf(dir, env) {
  const records = path.dirname(statePath('x', env));
  let best = null;
  let names = [];
  try {
    names = fs.readdirSync(records);
  } catch {}
  for (const name of names) {
    const id = name.replace(/\.json$/, '');
    const state = readState(id, env);
    if (!state || state.mode !== 'team' || state.dir !== path.resolve(dir)) continue;
    const at = fs.statSync(path.join(records, name)).mtimeMs;
    if (!best || at > best.at) best = { id, at };
  }
  return best && best.id;
}

// The teammates in the lead's team file, or null when there is no readable one.
function team(sessionId, env) {
  try {
    const home = env.CLAUDE_CONFIG_DIR || path.join(os.homedir(), '.claude');
    const file = path.join(home, 'teams', `session-${sessionId.slice(0, 8)}`, 'config.json');
    return JSON.parse(fs.readFileSync(file, 'utf8'))
      .members.filter((m) => m && typeof m.name === 'string' && m.name !== 'team-lead')
      .map((m) => ({ name: m.name, isActive: m.isActive, pane: m.tmuxPaneId }));
  } catch {
    return null;
  }
}

// Each teammate's transcript in a Claude Code project folder: the newest *.jsonl whose head names it (agentName)
// on this team (teamName session-<lead 8>). Who a file is never changes, so a file's head is read once per process.
const heads = new Map();
function transcripts(projectDir, teamName) {
  const found = new Map();
  let files = [];
  try {
    files = fs.readdirSync(projectDir).filter((f) => f.endsWith('.jsonl'));
  } catch {
    return found;
  }
  const best = new Map();
  for (const f of files) {
    const file = path.join(projectDir, f);
    let head = heads.get(file);
    if (!head) {
      try {
        const fd = fs.openSync(file, 'r');
        const buf = Buffer.alloc(4096);
        const n = fs.readSync(fd, buf, 0, buf.length, 0);
        fs.closeSync(fd);
        const text = buf.toString('utf8', 0, n);
        // The team record names both; a compacted or forked file starts with another agent-name record first.
        head = {};
        for (const line of text.split('\n')) {
          try {
            const d = JSON.parse(line);
            if (d && typeof d.teamName === 'string' && typeof d.agentName === 'string') {
              head = { team: d.teamName, name: d.agentName };
              break;
            }
          } catch {}
        }
      } catch {
        continue;
      }
      // Claude Code writes the names with the first records: a file too young to carry them is read again.
      if (head.name) heads.set(file, head);
    }
    if (!head.name || head.team !== teamName) continue;
    let at = 0;
    try {
      at = fs.statSync(file).mtimeMs;
    } catch {
      continue;
    }
    if (!best.has(head.name) || at > best.get(head.name).at) best.set(head.name, { file, at });
  }
  for (const [name, { file }] of best) found.set(name, file);
  return found;
}

// What each teammate does now, from its transcript. The lead's record names the cwd, and so its project folder.
function activities(dir, sessionId, env, now = Date.now()) {
  const state = sessionId && readState(sessionId, env);
  if (!state || typeof state.cwd !== 'string') return new Map();
  const home = env.CLAUDE_CONFIG_DIR || path.join(os.homedir(), '.claude');
  const project = path.join(home, 'projects', state.cwd.replace(/[^A-Za-z0-9]/g, '-'));
  const names = [...staffed(dir), 'lead', 'user'];
  const found = new Map();
  for (const [name, file] of transcripts(project, `session-${sessionId.slice(0, 8)}`)) {
    const a = activity(file, names.filter((n) => n !== name), now);
    if (a) found.set(name, a);
  }
  return found;
}

const run = (cmd, args) => execFileSync(cmd, args, { encoding: 'utf8', timeout: 3000, stdio: ['ignore', 'pipe', 'ignore'] });

// The pane ids alive in the tmux server the teammates live in. After a spawn panes.js writes down which
// server that is, so this works from any terminal. null: not known. An empty set: the server is gone.
function livePanes(dir, sessionId, exec = run) {
  let where;
  try {
    where = JSON.parse(fs.readFileSync(path.join(dir, 'idle', `.tmux-${sessionId}`), 'utf8'));
  } catch {
    return null;
  }
  if (!Array.isArray(where) || where.length !== 2 || !['-L', '-S'].includes(where[0]) || typeof where[1] !== 'string') return null;
  try {
    return new Set(exec('tmux', [...where, 'list-panes', '-a', '-F', '#{pane_id}']).split('\n').filter(Boolean));
  } catch (e) {
    // tmux ran and refused: the server is gone. tmux could not be run, or was too slow: nothing is known.
    return typeof e.status === 'number' ? new Set() : null;
  }
}

function status(dir, { members = null, panes = null, now = Date.now(), activities = null } = {}) {
  const st = stage(dir);
  const owners = st.engineers.filter((e) => e.owns);
  const built = (e) => Boolean(e.list && e.list.done);
  const word = !st.approved
    ? 'planning'
    : st.passed
      ? 'passed'
      : st.result
        ? st.changes.length
          ? 'change open' // the change is what happens now, whatever the last run said
          : { fail: 'failed', blocked: 'blocked' }[st.result]
        : owners.some((e) => !built(e) && (!e.list || e.list.verdict !== 'approved'))
          ? 'steps'
          : owners.some((e) => !built(e))
            ? 'building'
            : 'testing';
  // Whose work QA still waits for: a part not done, or a change not done.
  const unfinished = st.engineers
    .filter((e) => (e.owns && !built(e)) || st.changes.some((c) => c.engineer === e.name && c.state !== 'done, QA not passed'))
    .map((e) => e.name);

  const off = laidOff(dir);
  const rows = staffed(dir).map((name) => {
    const role = nameRole(name);
    const member = members && members.find((m) => m.name === name);
    // Closed on purpose (/crew:layoff), also in three terminals, where the other rows carry no state.
    const away = off.includes(name) && !st.passed ? 'laid off' : null;
    const state = !members
      ? away
      : !member
        ? st.passed
          ? 'closed' // the lead stops everyone once the task has passed
          : away || 'not spawned'
        : panes && typeof member.pane === 'string' && member.pane.startsWith('%') && !panes.has(member.pane)
          ? 'gone'
          : typeof member.isActive !== 'boolean'
            ? '?'
            : member.isActive
              ? 'working'
              : 'idle';
    let since = null;
    if (state === 'idle') {
      try {
        since = fs.statSync(path.join(dir, 'idle', name)).mtimeMs;
      } catch {}
    }
    const mine = st.parts.filter((part) => part[role] === name);
    const work = !mine.length ? '' : mine.length === 1 ? `part ${mine[0].n} ${mine[0].title}`.trim() : `parts ${mine.map((part) => part.n).join(', ')}`;
    const questions = read(dir, `questions-${fileKey(name)}.md`) || '';
    const count = (re) => (questions.match(re) || []).length;
    const asked = count(/^## Question \d+/gm) > count(/^Answer \d+:/gm);
    let progress = '';
    let review = false;
    let others = '';
    if (role === 'engineer') {
      const e = st.engineers.find((x) => x.name === name);
      const open = st.changes.filter((c) => c.engineer === name);
      const change = open[0];
      if (change) progress = open.length > 1 ? `changes ${open.map((c) => c.n).join(', ')}` : `change ${change.n}: ${change.state}`;
      else if (!e.owns) progress = '';
      else if (!e.list) progress = 'no steps yet';
      else if (e.list.done) progress = 'done';
      else if (e.list.verdict === 'approved') progress = e.list.boxes ? `building ${e.list.ticked}/${e.list.boxes}` : 'building';
      else progress = e.list.verdict === 'rejected' ? 'steps rejected' : 'steps written';
      review = state === 'idle' && (change ? change.state === 'steps not reviewed' : progress === 'steps written');
    } else {
      const cases = read(dir, fileKey(name) === 'qa' ? 'test-checklist.md' : `test-checklist-${name}.md`);
      const first = fileKey(name) === 'qa';
      const seenBy = cases === null ? null : verdict(cases);
      if (cases === null) progress = 'no cases yet';
      else if (first && st.result) progress = `ran: ${st.result}`;
      else if (!first && /^## Tests written[ \t]*$/m.test(cases)) progress = 'tests written';
      else progress = { approved: 'cases approved', rejected: 'cases rejected', 'not reviewed': 'cases written' }[seenBy];
      if (first && seenBy === 'approved') others = unfinished.join(', ');
    }
    const act = activities && activities.get(name);
    // A teammate laid off, gone or closed may leave a job its transcript never ended: only a live one runs it.
    const job = (act && ['working', 'idle', '?'].includes(state) && act.job) || null;
    const doing = !act ? '' : job ? job.what : state === 'working' ? (act.last && act.last.what) || '' : act.said;
    // Whom its own last words name, when it sits still; else the gates' guess, as before.
    const named = act && !job && state !== 'working' && act.waits.length ? act.waits.join(', ') : '';
    const waits = state === 'working' ? '' : asked ? HOLDS_UP[1] : review ? HOLDS_UP[0] : job ? '' : named || others;
    return { name, role, state, since, work, progress, waits, job, now: doing };
  });
  return { task: path.basename(dir), stage: word, rows, changes: st.changes };
}

const two = (n) => String(n).padStart(2, '0');
const clock = (ms, seconds) => {
  const d = new Date(ms);
  return `${two(d.getHours())}:${two(d.getMinutes())}${seconds ? `:${two(d.getSeconds())}` : ''}`;
};
const ago = (ms) => {
  const m = Math.floor(ms / 60_000);
  return m < 1 ? '<1m' : m < 60 ? `${m}m` : `${Math.floor(m / 60)}h ${two(m % 60)}m`;
};

// The board: one row per teammate, then the open plan changes. color: mark the rows that wait for the lead or the user.
function board(st, now = Date.now(), color = false, url = '') {
  const stateCell = (r) =>
    r.job
      ? `⏳ running ${ago(now - r.job.since)}`
      : r.state === 'working' ? '● working' : r.state === 'idle' ? `○ idle${r.since === null ? '' : ` ${ago(now - r.since)}`}` : r.state;
  const parts = st.rows.some((r) => r.work);
  const table = [
    ...st.rows.map((r) => [r.name, ...(r.state === null ? [] : [stateCell(r)]), ...(parts ? [r.work] : []), [r.progress, r.now, r.waits && `waits for ${r.waits}`].filter(Boolean).join(' · ')]),
    ...st.changes.map((c) => [`change ${c.n}`, c.engineer, c.state]),
  ];
  const width = (i) => Math.max(...table.map((cells) => (i < cells.length - 1 ? cells[i].length : 0))) + 3;
  const text = table.map((cells) => cells.map((cell, i) => (i < cells.length - 1 ? cell.padEnd(width(i)) : cell)).join('').trimEnd());
  const rows = text.slice(0, st.rows.length).map((line, i) => (color && HOLDS_UP.includes(st.rows[i].waits) ? `\x1b[33m${line}\x1b[0m` : line));
  const changes = text.slice(st.rows.length);
  return [`crew ${st.task} · ${st.stage}  ${clock(now, true)}`, ...(url ? [url] : []), '', ...rows, ...(changes.length ? ['', ...changes] : [])].join('\n');
}

// The status-bar line: the same, short. An idle teammate shows the clock time it stopped: the bar is not redrawn every second.
function line(st, now = Date.now()) {
  const short = (name) => name.slice(name.indexOf('-') + 1);
  const cells = st.rows
    .filter((r) => r.state !== null)
    .map((r) => {
      const what = r.waits
        ? `waits ${r.waits === HOLDS_UP[0] ? 'lead' : r.waits === HOLDS_UP[1] ? 'answer' : r.waits.split(', ').map(short).join(', ')}`
        : r.progress
            .replace(/^building (?=\d)/, '')
            .replace(/^steps written$/, 'steps')
            .replace(/^cases approved$/, 'cases ok')
            .replace(/^(change \d+): .*$/, '$1')
            .replace(/^changes (\d+)((?:, \d+)+)$/, (_, first, rest) => `changes ${first} +${rest.split(',').length - 1}`);
      const mark = { working: '●', idle: '○', gone: '✗ gone', 'not spawned': '–', '?': '?' }[r.state];
      if (r.state === 'closed' || r.state === 'laid off') return `${short(r.name)} ${r.state}`;
      if (r.job) return `${short(r.name)} ⏳ ${ago(now - r.job.since)}`;
      return [short(r.name), mark, what, r.since === null ? '' : clock(r.since)].filter(Boolean).join(' ');
    });
  return [`${st.task} ${st.stage}`, ...cells].join(' · ');
}

// One draw of the board: over the last one, line by line (no flicker), never more lines than the pane
// has, none longer than the pane is wide (a wrapped line is two), and no newline after the last one,
// so the first line is not scrolled away.
function frame(text, rows, cols) {
  const MARK = '\x1b[33m';
  const fit = (line) => {
    const marked = line.startsWith(MARK);
    const plain = marked ? line.slice(MARK.length).replace(/\x1b\[0m$/, '') : line;
    return !cols || plain.length <= cols ? line : marked ? `${MARK}${plain.slice(0, cols)}\x1b[0m` : plain.slice(0, cols);
  };
  return `\x1b[H${text.split('\n').slice(0, rows || undefined).map(fit).join('\x1b[K\n')}\x1b[K\x1b[J`;
}

const current = (dir, sessionId, env) =>
  status(dir, { members: team(sessionId, env), panes: livePanes(dir, sessionId), activities: activities(dir, sessionId, env) });
// For a lead's own session. Only a team lead has teammates: Claude Code keeps a team file for every session,
// the lead alone in it, and a three-terminal task would read "not spawned" from that.
const own = (state, sessionId, env) => (state.mode === 'team' ? current(state.dir, sessionId, env) : status(state.dir));

// The files the stage was read from: the plan's own staff, never a name found in the folder (it may have come with a clone).
const filesOf = (dir, more = () => []) =>
  [
    'plan.md',
    ...staffed(dir).map((name) => {
      const kind = nameRole(name) === 'engineer' ? 'impl-checklist' : 'test-checklist';
      return `${fileKey(name) === nameRole(name) ? kind : `${kind}-${name}`}.md`;
    }),
    'qa-report.md',
    ...staffed(dir).flatMap(more),
  ].filter((name) => read(dir, name) !== null);

const tasksIn = (home) => {
  try {
    return fs.readdirSync(home, { withFileTypes: true }).filter((e) => e.isDirectory() && TASK_RE.test(e.name)).map((e) => e.name);
  } catch {
    return [];
  }
};

// The text the hook puts in front of /crew:pm. The PM is a session of its own, started from agents/pm.md, so the
// report costs the lead nothing. It holds no role record: the task is the one the command names, in this repo.
function pmNote(input, argText, env) {
  const head = 'CREW PM';
  if (input.agent_type !== PM_AGENT) {
    return (
      `${head}: this session is not the PM. Report nothing and read nothing for this command. Tell the user: the PM runs in a ` +
      `terminal of its own, on a cheap model with reading tools only. In the task's repo they start it with  claude --agent ${PM_AGENT}  ` +
      `and type /crew:pm <task> there.`
    );
  }
  const cwd = safeCwd(input.cwd) || process.cwd();
  const task = String(argText || '').trim();
  const dir = TASK_RE.test(task) ? taskDir(cwd, task, env) : null;
  // A real folder only: a link may point anywhere (a role command refuses one too), and a file is no task.
  if (!dir || !fs.lstatSync(dir, { throwIfNoEntry: false })?.isDirectory()) {
    const known = [...new Set(taskHomes(cwd, env).flatMap(tasksIn))].sort();
    return (
      `${head}: ${dir ? `there is no task ${task} for this repo` : 'the command names no task'}. Report nothing. ` +
      (known.length
        ? `Tell the user to type /crew:pm <task> with one of: ${known.join(', ')}.`
        : `No crew task is stored for the repo this session stands in (${cwd}). Tell the user to start the PM in the task's repo.`)
    );
  }
  const lead = leadOf(dir, env);
  const st = lead ? current(dir, lead, env) : status(dir);
  const names = filesOf(dir, (name) => [`questions-${fileKey(name)}.md`]);
  return [
    `${head} for task ${task}. This session is the PM: it reads and reports, and changes nothing.`,
    `Task folder: ${dir}`,
    `Stage: ${st.stage}`,
    ...st.rows.map((r) => {
      const where = r.state === 'idle' && r.since !== null ? `idle since ${clock(r.since)}` : r.state;
      // No part title here: it is free text from plan.md, and the PM reads the plan itself.
      return `${r.name}: ${[r.job ? `running for ${ago(Date.now() - r.job.since)}` : where, r.progress, r.now && `now: ${r.now}`, r.waits && `waits for ${r.waits}`].filter(Boolean).join(' · ')}`;
    }),
    ...st.changes.map((c) => `change ${c.n} (${c.engineer}): ${c.state}`),
    ...(names.includes('plan.md')
      ? [
          `How an item is marked: steps 3 and 4 of ${path.join(__dirname, '..', 'skills', 'status', 'SKILL.md')}. Read that file once; "the note" in it is this note.`,
          'Files to read:',
          ...names.map((name) => path.join(dir, name)),
        ]
      : ['No plan.md yet: the task is in planning. Say that in one line and stop.']),
    'Report from the files as they are now, not from memory. Write no file, send no message, start no step and approve nothing.',
  ].join('\n');
}

// The text the hook puts in front of /crew:status: the report page, where the task stands in the board's
// words, and the files to read. Nothing a task file says goes in unchecked; report.html is the one file written.
function note(sessionId, argText, env) {
  const kind = 'status';
  const head = 'CREW STATUS';
  const state = readState(sessionId, env);
  if (!state) {
    return `${head}: this session holds no crew role, so it has no task. Report nothing. Tell the user to type /crew:${kind} in the lead's terminal of the task.`;
  }
  if (state.role !== 'lead') {
    return (
      `${head}: this session holds the ${state.role} role on task ${state.task}. Only the lead reports on the whole task. ` +
      `Report nothing and write nothing. Tell the user to type /crew:${kind} in the lead's terminal.`
    );
  }
  const arg = String(argText || '').trim();
  if (arg && arg !== state.task) {
    return (
      `${head}: this session holds the lead role on task ${state.task} and reports only on that task. Report nothing. ` +
      `Tell the user to type /crew:${kind} in the lead's terminal of the task they mean.`
    );
  }
  if (!fs.existsSync(state.dir)) {
    return `${head}: the folder of task ${state.task} is gone (${state.dir}), so there is nothing to report. Create nothing. Tell the user.`;
  }
  const teamed = state.mode === 'team';
  const st = own(state, sessionId, env);
  const names = filesOf(state.dir);
  return [
    `${head} for task ${state.task}. This session holds the lead role${teamed ? ', as the lead of a team' : ''}.`,
    `Task folder: ${state.dir}`,
    `Stage: ${st.stage}`,
    ...(names.includes('plan.md') ? ['Report page:', require('./report.js').page(state, sessionId, env)] : []),
    ...st.rows.map((r) => {
      const where = r.state === 'idle' && r.since !== null ? `idle since ${clock(r.since)}` : r.state;
      return `${teamed ? r.name : r.role}: ${[r.job ? `running for ${ago(Date.now() - r.job.since)}` : where, r.progress, r.now && `now: ${r.now}`, r.waits && `waits for ${r.waits}`].filter(Boolean).join(' · ')}`;
    }),
    ...st.changes.map((c) => `change ${c.n} (${c.engineer}): ${c.state}`),
    ...(names.includes('plan.md')
      ? ['Files to read:', ...names.map((name) => path.join(state.dir, name))]
      : ['No plan.md yet: the task is in planning. Say that in one line and stop.']),
    'Report from the files as they are now, not from memory. Write no file, send no notice, start no step and approve nothing.',
  ].join('\n');
}

if (require.main === module) {
  const [mode, dir, once] = process.argv.slice(2);
  if (mode === '--line') {
    // Runs in every session of a user who put it in their status bar: silent unless the session is a crew lead.
    let raw = '';
    process.stdin.on('data', (d) => (raw += d));
    process.stdin.on('end', () => {
      try {
        const id = JSON.parse(raw).session_id;
        const state = readState(id, process.env);
        if (state && state.role === 'lead') process.stdout.write(`${line(own(state, id, process.env))}\n`);
      } catch {}
    });
  } else if (mode === '--watch' && dir) {
    let open = false;
    let quiet = 0;
    // The live report page (report.js), served from this process: it stops when the board ends.
    let url = '';
    const info = path.join(dir, 'idle', 'report.json');
    if (!once) {
      const report = require('./report.js');
      report
        .serve(dir, { rows: () => current(dir, leadOf(dir, process.env), process.env).rows })
        .then(({ port }) => {
          // idleFile removes a link in the way, so nothing is written through it.
          fs.writeFileSync(idleFile(dir, 'report.json'), JSON.stringify({ port, pid: process.pid }));
          url = report.address(port);
        })
        .catch(() => {});
      process.on('exit', () => {
        try {
          if (JSON.parse(fs.readFileSync(info, 'utf8')).pid === process.pid) fs.unlinkSync(info);
        } catch {}
      });
      for (const sig of ['SIGTERM', 'SIGINT', 'SIGHUP']) process.on(sig, () => process.exit(0));
    }
    const draw = () => {
      if (!fs.existsSync(dir)) process.exit(0);
      try {
        const st = current(dir, leadOf(dir, process.env), process.env);
        const text = board(st, Date.now(), Boolean(process.stdout.isTTY), url);
        process.stdout.write(once ? `${text}\n` : frame(text, process.stdout.rows, process.stdout.columns));
        // Its pane must not keep the teammates' tmux server alive after the last of them was closed.
        // Three draws in a row with nobody open: one sample can catch the team file half-written.
        const now = st.rows.some((r) => ['working', 'idle', '?'].includes(r.state));
        quiet = now ? 0 : quiet + 1;
        if (open && quiet >= 3) {
          process.stdout.write('\n\nNo engineer or QA is open any more: the board ends.\n');
          process.exit(0);
        }
        open = open || now;
      } catch {}
    };
    draw();
    if (!once) setInterval(draw, 2000);
  }
}

module.exports = { leadOf, team, livePanes, transcripts, activities, status, current, own, board, line, frame, note, pmNote };
