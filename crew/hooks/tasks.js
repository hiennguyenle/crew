// /crew:tasks and $crew tasks: every Crew task stored on this machine, grouped by repo, with one status each.
// Read only: nothing is created, changed or removed. A prompt must not wait (the hook's limit is 30 seconds), so each record folder is read
// once, no process is started per record or per task (git for the session's own folder; ps at most twice, for all
// running sessions and for all Codex owners), and reading stops at a deadline: what was read is shown, the rest counted.
// shortcut: one read that hangs (a dead network drive) is not interrupted, upgrade when a user meets it.

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const hook = () => require('./role-hook.js');
// A hook's answer is cut at 10,000 characters.
const LIMIT = 9000;
const BUDGET_MS = 1500;
const DONE_SHOWN = 3;
const TOOL = { claude: 'Claude Code', codex: 'Codex' };
const GONE = ['ENOENT', 'ENOTDIR'];
const finished = (t) => t.status === 'done' || t.status === 'moved';
const count = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;

const json = (file) => {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch {
    return null;
  }
};
// The entries of a folder. One that is not there holds nothing; one that cannot be read is counted.
function list(dir, state) {
  try {
    return fs.readdirSync(dir, { withFileTypes: true });
  } catch (e) {
    if (!GONE.includes(e.code)) state.skipped++;
    return [];
  }
}

// A store that is a link came with the repo and could point anywhere: only a real folder holds tasks.
const real = (dir) => {
  try {
    return fs.lstatSync(dir).isDirectory();
  } catch {
    return false;
  }
};
// Where the tasks of a repo can be, in the order that decides which folder is the task when a name is there twice.
function homesOf(repo, env) {
  const { oldTaskDir, inRepo } = hook();
  const { fallback } = require('./handover.js');
  return [
    [path.dirname(oldTaskDir(repo, 'x', env)), 'claude'],
    [inRepo(repo, env), 'claude'],
    [path.join(repo, '.crew-codex'), 'codex'],
    [path.dirname(fallback(repo, 'x', env)), 'codex'],
  ]
    .filter(([home]) => home && real(home))
    .map(([home, tool]) => ({ home, repo, tool }));
}

// The repos Crew knows on this machine, the session's own first, and the sessions on record as a task's lead.
function found(cwd, env, state) {
  const { repoRoot, crewHome, oldTaskDir, safeCwd, statePath } = hook();
  const { codexHome, fallback } = require('./handover.js');
  const repos = new Set();
  // A path goes into the answer: an absolute one of sane length without control characters.
  const add = (repo) => typeof repo === 'string' && path.isAbsolute(repo) && safeCwd(repo) && repos.add(path.resolve(repo));
  const here = safeCwd(cwd) ? path.resolve(repoRoot(cwd)) : '';
  add(here);
  // The old shared home: a folder per repo, and repo.txt in it names the repo.
  const home = crewHome(env);
  for (const e of list(home, state)) {
    if (!e.isDirectory()) continue;
    try {
      add(fs.readFileSync(path.join(home, e.name, 'repo.txt'), 'utf8').split('\n')[0].trim());
    } catch (err) {
      if (!GONE.includes(err.code)) state.skipped++;
    }
  }
  // A record's folder is data. It names a repo only as <repo>/.crew/<task> or <repo>/.crew-codex/<task>, or in a
  // shared home, which names a repo by a hash of its path, when the record's own folder is that repo.
  const repoOf = (rec) => {
    if (typeof rec.dir !== 'string' || !safeCwd(rec.dir)) return;
    const parent = path.dirname(path.resolve(rec.dir));
    if (['.crew', '.crew-codex'].includes(path.basename(parent))) return add(path.dirname(parent));
    const at = safeCwd(rec.cwd) && path.isAbsolute(rec.cwd) ? path.resolve(rec.cwd) : '';
    if (at && [oldTaskDir(at, 'x', env), fallback(at, 'x', env)].some((d) => path.dirname(d) === parent)) add(at);
  };
  // Every record of a folder, read once. The first half of the time is theirs, the rest is the tasks'.
  const records = (dir, fn) => {
    for (const { name } of list(dir, state)) {
      if (!name.endsWith('.json')) continue;
      if (state.late || state.now() > state.recordsBy) {
        state.late++;
        continue;
      }
      try {
        const rec = JSON.parse(fs.readFileSync(path.join(dir, name), 'utf8'));
        if (rec && typeof rec === 'object' && !Array.isArray(rec)) fn(rec, name.slice(0, -5));
      } catch {
        state.skipped++;
      }
    }
  };
  const leads = new Map();
  records(path.dirname(statePath('x', env)), (rec, id) => {
    repoOf(rec);
    if (rec.role !== 'lead' || typeof rec.dir !== 'string') return;
    const dir = path.resolve(rec.dir);
    leads.set(dir, [...(leads.get(dir) || []), id]);
  });
  records(codexHome(env), (rec) => {
    add(rec.repo);
    repoOf(rec);
  });
  return { here, repos: [...repos], leads };
}

const state = (deps = {}) => {
  const { now = Date.now, budgetMs = BUDGET_MS } = deps;
  const began = now();
  return { skipped: 0, late: 0, now, began, budgetMs, recordsBy: began + budgetMs / 2 };
};

// The folders that hold tasks, the session's repo first.
function homes(cwd, env) {
  const s = state();
  return found(cwd, env, s)
    .repos.flatMap((repo) => homesOf(repo, env))
    .filter(({ home }) => list(home, s).length);
}

// One status for a task folder, the first that applies, and a few words more where they help.
function statusOf(dir) {
  const { stage, closeWhy } = require('./continue.js');
  const s = stage(dir);
  // The host's name comes from a file of the task: only a plain name is passed on.
  if (s.teleported) return { status: 'moved', why: `to ${/^[A-Za-z0-9._-]{1,64}$/.test(s.teleported) ? s.teleported : 'another host'}` };
  const mark = json(path.join(dir, require('./handover.js').MARK)) || {};
  // A hand-over that is still being written carries `by` beside `from`: its task is no hand-over yet.
  if (typeof mark.from === 'string' && !mark.by) return { status: 'handed over', why: '' };
  if (s.closed) return { status: 'done', why: '' };
  if (require('./pause.js').pausedIn(dir)) return { status: 'paused', why: '' };
  if (s.passed) {
    const why = closeWhy(dir);
    return { status: 'passed', why: why && `not closed: ${why}` };
  }
  if (mark.by) return { status: 'planning', why: 'a hand-over is being written' };
  return { status: s.approved ? 'in progress' : 'planning', why: '' };
}

// The newest change of the folder and of what lies directly in it. Nothing below is looked at.
function changedAt(dir) {
  let at = fs.statSync(dir).mtimeMs;
  for (const name of fs.readdirSync(dir)) at = Math.max(at, fs.lstatSync(path.join(dir, name), { throwIfNoEntry: false })?.mtimeMs || 0);
  return at;
}

// The process on record as a Codex task's lead, on this host and not let go; null otherwise.
function owner(dir) {
  const file = path.join(dir, '.owner.json');
  const o = json(file);
  if (!o || typeof o !== 'object' || o.released || o.closed || o.host !== os.hostname() || !Number.isInteger(o.pid) || o.pid < 1) return null;
  return { pid: o.pid, startedAt: fs.statSync(file).mtimeMs };
}

function rows(cwd, env, deps = {}) {
  const { TASK_RE } = hook();
  const { runningIds, runningOf } = require('./continue.js');
  const s = state(deps);
  const { here, repos, leads } = found(cwd, env, s);
  const out = [];
  const owners = [];
  let over = false;
  for (const repo of repos) {
    const tasks = [];
    const seen = new Set();
    let unread = 0;
    for (const { home, tool } of homesOf(repo, env)) {
      for (const e of list(home, s)) {
        // In one tool a name is one task, the first folder found; the same name in the other tool is another task.
        if (!e.isDirectory() || !TASK_RE.test(e.name) || seen.has(`${tool} ${e.name}`)) continue;
        seen.add(`${tool} ${e.name}`);
        if (over || (over = s.now() - s.began > s.budgetMs)) {
          unread++;
          continue;
        }
        const dir = path.join(home, e.name);
        try {
          const row = { task: e.name, dir, tool, ...statusOf(dir), lead: false, changed: changedAt(dir) };
          const by = tool === 'codex' && owner(dir);
          if (by) owners.push({ ...by, row });
          tasks.push(row);
        } catch {
          s.skipped++;
        }
      }
    }
    if (tasks.length || unread) out.push({ repo, here: repo === here, tasks, unread });
  }
  // Who runs: asked once for all Claude Code sessions and once for all Codex owners, and only when there is one.
  const led = out.flatMap((r) => r.tasks).filter((t) => t.tool === 'claude' && leads.has(t.dir));
  if (led.length) {
    const ids = runningIds(env);
    for (const t of led) t.lead = leads.get(t.dir).some((id) => ids.has(id));
  }
  if (owners.length) for (const o of runningOf(owners)) o.row.lead = true;
  const newest = (r) => Math.max(0, ...r.tasks.map((t) => t.changed));
  const rank = (t) => (finished(t) ? 2 : t.lead ? 0 : 1);
  for (const r of out) r.tasks.sort((a, b) => rank(a) - rank(b) || b.changed - a.changed || a.task.localeCompare(b.task));
  out.sort((a, b) => b.here - a.here || newest(b) - newest(a) || a.repo.localeCompare(b.repo));
  return { repos: out, unread: out.reduce((n, r) => n + r.unread, 0), late: s.late, skipped: s.skipped };
}

function ago(at) {
  const min = Math.floor((Date.now() - at) / 60000);
  if (min < 1) return 'just now';
  if (min < 60) return `${min} min ago`;
  if (min < 1440) return `${Math.floor(min / 60)} h ago`;
  if (min < 2880) return 'yesterday';
  return min < 43200 ? `${Math.floor(min / 1440)} days ago` : new Date(at).toISOString().slice(0, 10);
}

// A repo's lines: its name and path, every unfinished task, the newest finished ones and a count of the others.
function block(r) {
  const shut = r.tasks.filter(finished);
  const shown = [...r.tasks.filter((t) => !finished(t)), ...shut.slice(0, DONE_SHOWN)];
  const wide = (text) => Math.max(...shown.map((t) => text(t).length));
  const [a, b, c] = [(t) => t.task, (t) => t.status, (t) => TOOL[t.tool]].map(wide);
  const lead = shown.some((t) => t.lead);
  const line = (t) =>
    `  ${[t.task.padEnd(a), t.status.padEnd(b), TOOL[t.tool].padEnd(c), ...(lead ? [(t.lead ? 'lead running' : '').padEnd(12)] : []), ago(t.changed), ...(t.why ? [`(${t.why})`] : [])].join('  ')}`;
  const hidden = shut.slice(DONE_SHOWN);
  return [
    { line: '', count: 0 },
    { line: `${path.basename(r.repo)}  ${r.repo}${r.here ? '  (this repo)' : ''}`, count: 0 },
    ...shown.map((t) => ({ line: line(t), count: 1 })),
    ...(hidden.length ? [{ line: `  and ${hidden.length} more ${hidden.every((t) => t.status === 'done') ? 'done' : 'done or moved'}`, count: hidden.length }] : []),
  ].map((e) => ({ ...e, repo: r.repo }));
}

// What the user sees, in at most deps.limit characters.
function text(cwd, env, deps = {}) {
  const { limit = LIMIT } = deps;
  const { repos, unread, late, skipped } = rows(cwd, env, deps);
  const total = repos.reduce((n, r) => n + r.tasks.length + r.unread, 0);
  const notes = [
    (unread || late) && `Not read in time: ${[unread && count(unread, 'task'), late && count(late, 'session record')].filter(Boolean).join(' and ')}.`,
    skipped && `Skipped: ${skipped === 1 ? '1 record or folder' : `${skipped} records or folders`} that could not be read.`,
  ].filter(Boolean);
  if (!total) return ['No Crew tasks are stored on this machine.', ...notes].join('\n');
  const head = `Crew tasks on this machine: ${total} in ${count(repos.length, 'repo')}`;
  const tail = [...notes, 'Go on with one in its repo: /crew:continue <task> in Claude Code, $crew continue <task> in Codex.'];
  const entries = repos.filter((r) => r.tasks.length).flatMap(block);
  // 60: room for the line that counts what did not fit.
  let used = head.length + tail.join('\n').length + 60;
  let kept = 0;
  while (kept < entries.length && used + entries[kept].line.length + 1 <= limit) used += entries[kept++].line.length + 1;
  // No repo's name without a task under it.
  while (kept && !entries[kept - 1].count) kept--;
  const cut = entries.slice(kept).filter((e) => e.count);
  const left = cut.reduce((n, e) => n + e.count, 0);
  return [
    head,
    ...entries.slice(0, kept).map((e) => e.line.trimEnd()),
    '',
    ...(left ? [`and ${left} more ${left === 1 ? 'task' : 'tasks'} in ${count(new Set(cut.map((e) => e.repo)).size, 'repo')}`] : []),
    ...tail,
  ].join('\n');
}

// Where a model relays the list (a copied session's first prompt, Codex): the same text under a line that says what to
// do with it, both within deps.limit.
const SAY =
  'CREW TASKS: the user asked which Crew tasks are stored on this machine. Give the user the list below as it is, in a code block, and nothing else. ' +
  'Take no role, read no task file, write no file, start no task and change nothing.';
const note = (cwd, env, deps = {}) => `${SAY}\n\n${text(cwd, env, { ...deps, limit: (deps.limit || LIMIT) - SAY.length - 2 })}`;

module.exports = { homes, statusOf, rows, text, note };
