// The progress of a crew task, for the user: who is working or idle and how far the task
// is. Read from the task files (the gates /crew:continue reads), Claude Code's team file
// (isActive per teammate, which is not documented: without it the state reads "?"), the
// teammates' tmux panes, and the time role-hook.js writes down when a teammate goes idle.
// It changes nothing, and costs no model turn.
//
// usage: node status.js --watch <task folder>   a board, redrawn every 2 seconds
//        node status.js --serve <task folder>   the live report page only, until 30 minutes pass with no request
//        node status.js --line                  one line for the lead's status bar (its JSON on stdin)
// role-hook.js also takes note() from here, for /crew:status.

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const { statePath, readState, staffed, nameRole, fileKey, laidOff } = require('./role-hook.js');
const { stage, read, verdict, partKeys } = require('./continue.js');
const area = require('./area.js');
const { activity } = require('./activity.js');
const goal = require('./goal.js');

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
// Claude Code's project folder of the lead's session, where its record and its teammates' are. null: not known.
function projectOf(sessionId, env) {
  const state = sessionId && readState(sessionId, env);
  if (!state || typeof state.cwd !== 'string') return null;
  const home = env.CLAUDE_CONFIG_DIR || path.join(os.homedir(), '.claude');
  return path.join(home, 'projects', state.cwd.replace(/[^A-Za-z0-9]/g, '-'));
}

// The lead's own record, read the same way: for the office (office.js). null when there is none to read.
function leadActivity(dir, sessionId, env, now = Date.now()) {
  const project = projectOf(sessionId, env);
  return project ? activity(path.join(project, `${sessionId}.jsonl`), [...staffed(dir), 'user'], now) : null;
}

function activities(dir, sessionId, env, now = Date.now()) {
  const project = projectOf(sessionId, env);
  if (!project) return new Map();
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

// How many entries each role's part of the work area holds (area.js): one level deep, never measured. A role with
// nothing there has no row.
function parts(dir, off) {
  const work = area.area(dir);
  if (!work.marked) return [];
  return staffed(dir)
    .filter((name) => !off.includes(name))
    .map((name) => {
      const lists = partKeys(name).map((key) => area.entries(path.join(work.path, key)));
      return { name, entries: lists.reduce((n, l) => n + l.names.length, 0), more: lists.some((l) => l.more) };
    })
    .filter((part) => part.entries);
}
// The line of the status answer; none while every part is empty.
const partsLine = (dir, list) =>
  list.length ? [`Work area ${area.area(dir).path}: ${list.map((p) => `${p.name} ${p.more ? area.MORE : `${p.entries} ${p.entries === 1 ? 'entry' : 'entries'}`}`).join(', ')}`] : [];

function status(dir, { members = null, panes = null, now = Date.now(), activities = null } = {}) {
  const st = stage(dir);
  const owners = st.engineers.filter((e) => e.owns);
  const built = (e) => Boolean(e.list && e.list.done);
  const word = !st.approved
    ? 'planning'
    : st.closed
      ? 'done'
      : st.passed
        ? "passed, not closed"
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
    // Closed on purpose (layoffs.md), also in three terminals, where the other rows carry no state.
    const away = off.includes(name) && !st.passed ? 'laid off' : null;
    const state = !members
      ? away
      : !member
        ? st.passed
          ? 'stopped' // the lead stops everyone once the task has passed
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
    const asks = `questions-${fileKey(name)}.md`;
    const questions = read(dir, asks) || '';
    const count = (re) => (questions.match(re) || []).length;
    const asked = count(/^## Question \d+/gm) > count(/^Answer \d+:/gm);
    let progress = '';
    let review = false;
    // The file the lead has to review now, for its own next step (goal.js): only of one that sits still, a file
    // of one that works may be half written.
    let due = '';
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
      if (review) due = `${fileKey(name) === 'engineer' ? 'impl-checklist' : `impl-checklist-${name}`}.md`;
    } else {
      const file = fileKey(name) === 'qa' ? 'test-checklist.md' : `test-checklist-${name}.md`;
      const cases = read(dir, file);
      const first = fileKey(name) === 'qa';
      const seenBy = cases === null ? null : verdict(cases);
      // Its cases for an open change carry a review of their own, "(Change <n>)" in its heading.
      const unseen = (n) => new RegExp(`^## Change ${n}\\b`, 'm').test(cases) && !new RegExp(`^## Review \\d+ by (?:lead|principal-engineer) \\(Change ${n}\\)`, 'm').test(cases);
      if (state === 'idle' && cases !== null && (seenBy === 'not reviewed' || st.changes.some((c) => unseen(c.n)))) due = file;
      if (cases === null) progress = 'no cases yet';
      else if (first && st.result) progress = `ran: ${st.result}`;
      else if (!first && /^## Tests written[ \t]*$/m.test(cases)) progress = 'tests written';
      else progress = { approved: 'cases approved', rejected: 'cases rejected', 'not reviewed': 'cases written' }[seenBy];
      if (first && seenBy === 'approved') others = unfinished.join(', ');
    }
    const act = activities && activities.get(name);
    // A teammate laid off, gone or stopped may leave a job its transcript never ended: only a live one runs it.
    const job = (act && ['working', 'idle', '?'].includes(state) && act.job) || null;
    const doing = !act ? '' : job ? job.what : state === 'working' ? (act.last && act.last.what) || '' : act.said;
    // Whom its own last words name, when it sits still; else the gates' guess, as before.
    const named = act && !job && state !== 'working' && act.waits.length ? act.waits.join(', ') : '';
    const waits = state === 'working' ? '' : asked ? HOLDS_UP[1] : review ? HOLDS_UP[0] : job ? '' : named || others;
    return { name, role, state, since, work, progress, waits, job, now: doing, asks: asked ? asks : '', due };
  });
  // A paused task says so first, whatever stage it stopped in (pause.js).
  const paused = require('./pause.js').pausedIn(dir);
  return { task: path.basename(dir), stage: paused ? `paused (${word})` : word, rows, changes: st.changes, goal: goal.goalLines(dir), items: goal.goalOf(dir).items, parts: parts(dir, off) };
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
  return [`crew ${st.task} · ${st.stage}  ${clock(now, true)}`, ...(url ? [url] : []), ...st.goal, '', ...rows, ...(changes.length ? ['', ...changes] : [])].join('\n');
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
      if (r.state === 'stopped' || r.state === 'laid off') return `${short(r.name)} ${r.state}`;
      if (r.job) return `${short(r.name)} ⏳ ${ago(now - r.job.since)}`;
      return [short(r.name), mark, what, r.since === null ? '' : clock(r.since)].filter(Boolean).join(' ');
    });
  const far = st.goal.length ? [`goal ${st.items.filter((i) => i.done).length}/${st.items.length}`] : [];
  return [`${st.task} ${st.stage}`, ...far, ...cells].join(' · ');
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

const current = (dir, sessionId, env) => {
  if (sessionId === null && (env.CREW_CODEX === '1' || path.basename(path.dirname(dir)) === '.crew-codex')) {
    const members = require('../codex/store').read(path.join(dir, '.owner.json'))?.members || [];
    const activity = new Map(members.map(m => [m.name, { last: { what: m.activity || '' }, said: '', waits: [] }]));
    return { ...status(dir, { members, activities: activity }), acts: activity, lead: null };
  }
  // acts and lead: what the sessions' records say, for the office (office.js).
  const acts = activities(dir, sessionId, env);
  return { ...status(dir, { members: team(sessionId, env), panes: livePanes(dir, sessionId), activities: acts }), acts, lead: leadActivity(dir, sessionId, env) };
};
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

// The plan's changes, each number once: the note lists only the open ones.
const changeCount = (dir) => new Set([...(read(dir, 'plan.md') || '').matchAll(/^## Change (\d+)\b/gm)].map((m) => m[1])).size;

// A page that cannot be written leaves the rest of the note standing.
function reportPage(state, sessionId, env) {
  try {
    return ['Report page:', require('./report.js').page(state, sessionId, env)];
  } catch (e) {
    return [`Report page: could not be written (${e.code || 'error'}); the rest of this note stands.`];
  }
}

// Why this session gets nothing of /crew:<kind> (it is not the lead of the task meant, or the folder is gone),
// under the note's head; null when it is the task's lead. For /crew:status and /crew:visualize.
// user: the same refusals as one line for the user, where the plugin answers by itself (shown).
function refused(sessionId, argText, env, kind, head, user = false) {
  const state = readState(sessionId, env);
  if (!state) {
    if (user) return `${head}: this session holds no crew role, so it has no task. Type /crew:${kind} in the lead's terminal of the task.`;
    return `${head}: this session holds no crew role, so it has no task. Report nothing. Tell the user to type /crew:${kind} in the lead's terminal of the task.`;
  }
  if (state.role !== 'lead') {
    if (user) return `${head}: this session is the ${state.role} of task ${state.task}. Only the lead reports on the whole task: type /crew:${kind} in the lead's terminal.`;
    return (
      `${head}: this session holds the ${state.role} role on task ${state.task}. Only the lead reports on the whole task. ` +
      `Report nothing and write nothing. Tell the user to type /crew:${kind} in the lead's terminal.`
    );
  }
  const arg = String(argText || '').trim();
  if (arg && arg !== state.task) {
    if (user) return `${head}: this session leads task ${state.task} and reports only on it. Type /crew:${kind} in the lead's terminal of the task you mean.`;
    return (
      `${head}: this session holds the lead role on task ${state.task} and reports only on that task. Report nothing. ` +
      `Tell the user to type /crew:${kind} in the lead's terminal of the task they mean.`
    );
  }
  if (!fs.existsSync(state.dir)) {
    if (user) return `${head}: the folder of task ${state.task} is gone (${state.dir}), so there is nothing to report.`;
    return `${head}: the folder of task ${state.task} is gone (${state.dir}), so there is nothing to report. Create nothing. Tell the user.`;
  }
  return null;
}

// One teammate in a line: its state, its progress, what it does now and whom it waits for.
function rowLine(r, teamed) {
  const where = r.state === 'idle' && r.since !== null ? `idle since ${clock(r.since)}` : r.state;
  return `${teamed ? r.name : r.role}: ${[r.job ? `running for ${ago(Date.now() - r.job.since)}` : where, r.progress, r.now && `now: ${r.now}`, r.waits && `waits for ${r.waits}`].filter(Boolean).join(' · ')}`;
}

// Who waits for whom, in one line. The rows never name the user: a wait for an answer comes first, as the one that may need
// them, then a review. What a teammate said last counts only while it runs: one that is stopped, laid off, gone or not
// spawned still waits for an answer or a review, which the task files hold, and for nothing else.
function waiting(rows, teamed) {
  const rank = (r) => (r.waits === HOLDS_UP[1] ? 0 : r.waits === HOLDS_UP[0] ? 1 : 2);
  const waits = rows
    .filter((r) => r.waits && (HOLDS_UP.includes(r.waits) || !['stopped', 'laid off', 'gone', 'not spawned'].includes(r.state)))
    .sort((a, b) => rank(a) - rank(b))
    .map((r) => `${teamed ? r.name : r.role} waits for ${r.waits}`);
  return `Waiting: ${waits.join('; ') || 'nobody waits.'}`;
}

// What /crew:status shows the user. The hook ends the prompt with it, so no model call is made (role-hook.js):
// the report page, the progress block, each teammate and who waits. Nothing here tells a model what to do.
function shown(sessionId, argText, env) {
  const head = 'Crew status';
  const no = refused(sessionId, argText, env, 'status', head, true);
  if (no) return no;
  const state = readState(sessionId, env);
  if (!filesOf(state.dir).includes('plan.md')) return `${head}: task ${state.task} is being planned: there is no plan.md yet.`;
  const teamed = state.mode === 'team';
  const st = own(state, sessionId, env);
  return [
    `${head}: task ${state.task} · ${st.stage}`,
    '',
    ...reportPage(state, sessionId, env),
    '',
    'Progress:',
    goal.progress(state.dir, st.rows),
    ...(st.goal.length ? [] : ['No goal yet: tell the lead what the task is for.']),
    '',
    ...st.rows.map((r) => rowLine(r, teamed)),
    ...st.changes.map((c) => `change ${c.n} (${c.engineer}): ${c.state}`),
    `Changes: ${changeCount(state.dir)} in the plan, ${st.changes.length} open`,
    ...partsLine(state.dir, st.parts || []),
    waiting(st.rows, teamed),
  ].join('\n');
}

// The note for the model, where the plugin does not answer /crew:status by itself (the first prompt of a copied
// session, role-hook.js): the report page, where the task stands in the board's
// words, and the files to read. Nothing a task file says goes in unchecked; report.html is the one file written.
function note(sessionId, argText, env) {
  const head = 'CREW STATUS';
  const no = refused(sessionId, argText, env, 'status', head);
  if (no) return no;
  const state = readState(sessionId, env);
  const teamed = state.mode === 'team';
  const st = own(state, sessionId, env);
  const names = filesOf(state.dir);
  return [
    `${head} for task ${state.task}. This session holds the lead role${teamed ? ', as the lead of a team' : ''}.`,
    `Task folder: ${state.dir}`,
    `Stage: ${st.stage}`,
    ...(names.includes('plan.md') ? [`Changes: ${changeCount(state.dir)} in the plan, ${st.changes.length} open`, ...reportPage(state, sessionId, env), 'Progress:', goal.progress(state.dir, st.rows)] : []),
    ...st.rows.map((r) => rowLine(r, teamed)),
    ...st.changes.map((c) => `change ${c.n} (${c.engineer}): ${c.state}`),
    ...partsLine(state.dir, st.parts || []),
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
    // CREW_REPORT=file: the board serves on 127.0.0.1 only, for the ssh -L line.
    const key = process.env.CREW_REPORT === 'file' ? null : require('node:crypto').randomBytes(16).toString('hex');
    const info = path.join(dir, 'idle', 'report.json');
    if (!once) {
      const report = require('./report.js');
      report
        .serve(dir, { rows: () => current(dir, leadOf(dir, process.env), process.env).rows, state: () => current(dir, leadOf(dir, process.env), process.env), key })
        .then(({ port }) => {
          // record goes through idleFile, which removes a link in the way, so nothing is written through it.
          report.record(dir, port, key);
          url = report.address(port, key);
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
  } else if (mode === '--serve' && dir) {
    // The live page with no board, started by /crew:status: it ends after 30 minutes without a request that
    // carried the key (an open page asks every 5 s), or when the task folder is gone.
    const report = require('./report.js');
    const key = require('node:crypto').randomBytes(16).toString('hex');
    const info = path.join(dir, 'idle', 'report.json');
    let last = Date.now();
    process.on('exit', () => {
      try {
        if (JSON.parse(fs.readFileSync(info, 'utf8')).pid === process.pid) fs.unlinkSync(info);
      } catch {}
    });
    for (const sig of ['SIGTERM', 'SIGINT', 'SIGHUP']) process.on(sig, () => process.exit(0));
    const idleMs = Number(process.env.CREW_REPORT_IDLE_MS) || 30 * 60 * 1000;
    const serving = () => current(dir, process.env.CREW_CODEX === '1' ? null : leadOf(dir, process.env), process.env);
    report
      .serve(dir, { rows: () => serving().rows, state: serving, key, onHit: () => (last = Date.now()) })
      .then(({ port }) => {
        report.record(dir, port, key);
        // Ends too when its record is gone or another server's: nobody is given its link any more.
        const mine = () => {
          try {
            return JSON.parse(fs.readFileSync(info, 'utf8')).pid === process.pid;
          } catch {
            return false;
          }
        };
        setInterval(() => {
          if (!fs.existsSync(dir) || Date.now() - last > idleMs || !mine()) process.exit(0);
        }, Math.min(60000, idleMs));
      })
      .catch(() => process.exit(1));
  }
}

module.exports = { leadOf, team, livePanes, transcripts, activities, leadActivity, status, current, refused, own, board, line, frame, note, shown, waiting };
