#!/usr/bin/env node
// /crew:migrate: brings a task from an older crew version to the current layout. It moves the task
// folder from the old home (~/.crew/<repo>/<task>/, before 0.22.0) into <repo>/.crew/<task>/, and
// converts the lead's old role name (before 0.20.0) and the numbered teammate names (0.19.0) in the
// task's files and role records. The lead runs it once its teammates are paused and stopped.
//
// The converted folder is built next to the task and swapped in by renames, so the task is whole at
// every moment, and a run that was cut is finished by the next one.
//
// usage: node migrate.js --session <the lead's session id> [--apply]

const fs = require('node:fs');
const path = require('node:path');
const { statePath, readState, teamMembers, crewHome, repoRoot, inRepo, crewIgnore, oldTaskDir, teamBlock } = require('./role-hook.js');

// Old name -> today's name.
const NAMES = {
  'principal-engineer': 'lead',
  'engineer-2': 'engineer-ben',
  'engineer-3': 'engineer-cara',
  'engineer-4': 'engineer-dan',
  'engineer-5': 'engineer-emma',
  'qa-2': 'qa-tess',
};
const OLD_LEAD = 'principal-engineer';
const NUMBERED = Object.keys(NAMES).filter((name) => name !== OLD_LEAD);
// The files that carry a teammate's name.
const KINDS = ['impl-checklist', 'test-checklist', 'questions', 'standup'];
// None of these can be a task's name: a task starts with a letter or a digit.
const STAGE = (task) => `.migrate-${task}`;
const ASIDE = (task) => `.migrated-${task}`;
// Inside a staged folder: it is this script's, and where it came from.
const MARK = '.crew-migrate';

// A name that stands alone: "qa-2", not "qa-20", "my-engineer-2" or "<task>-principal-engineer".
const alone = (name) => new RegExp(`(?<![\\w-])${name}(?![\\w-])`, 'g');
// A file name that may be printed. Any other is counted, never named: the folder may have come with a clone.
const PLAIN = /^[A-Za-z0-9._-]+\.md$/;
const exists = (file) => fs.existsSync(file);
const list = (dir) => {
  try {
    return fs.readdirSync(dir, { withFileTypes: true });
  } catch {
    return [];
  }
};
const and = (names) => (names.length > 1 ? `${names.slice(0, -1).join(', ')} and ${names.at(-1)}` : names.join(''));
// A name from Claude Code's team file, fit to print.
const shown = (name) => (/^[a-z0-9-]{1,40}$/.test(name) ? name : 'a teammate');

function links(dir) {
  let n = 0;
  for (const e of list(dir)) {
    if (e.isSymbolicLink()) n++;
    else if (e.isDirectory()) n += links(path.join(dir, e.name));
  }
  return n;
}

// The renames and the new text of the files directly in a task folder. Reads only.
function changes(dir) {
  const files = list(dir)
    .filter((e) => e.isFile())
    .map((e) => e.name)
    .sort();
  const text = Object.fromEntries(files.filter((f) => f.endsWith('.md')).map((f) => [f, fs.readFileSync(path.join(dir, f), 'utf8')]));
  const named = (name) => Object.values(text).some((t) => alone(name).test(t)) || files.some((f) => KINDS.some((kind) => f === `${kind}-${name}.md`));
  // A numbered name whose new name is in use too: two teammates, not one under two names.
  const pairs = NUMBERED.filter((old) => named(old) && named(NAMES[old]));
  const active = Object.keys(NAMES).filter((old) => !pairs.includes(old));
  const wanted = [
    [`standup-${OLD_LEAD}.md`, 'standup-lead.md'],
    ...KINDS.flatMap((kind) => active.filter((old) => old !== OLD_LEAD).map((old) => [`${kind}-${old}.md`, `${kind}-${NAMES[old]}.md`])),
  ].filter(([from]) => files.includes(from));
  const renames = wanted.filter(([, to]) => !files.includes(to)).map(([from, to]) => ({ from, to }));
  const kept = wanted.filter(([, to]) => files.includes(to)).map(([from, to]) => ({ file: from, why: `a file named ${to} exists` }));
  const writes = [];
  for (const [file, before] of Object.entries(text)) {
    let count = 0;
    const counted = (to) => () => {
      count++;
      return to;
    };
    let after = before;
    if (file === 'sessions.md') {
      // Only the role: the session's name after it is its real name, and sessions are addressed by it.
      after = after.replace(new RegExp(`^${OLD_LEAD}(?=:)`, 'gm'), counted('lead'));
    } else {
      for (const old of active) after = after.replace(alone(old), counted(NAMES[old]));
      // A file's old name in text is not a name standing alone ("-engineer-2.md"): it follows its file.
      for (const { from, to } of renames) after = after.split(from).map((part, i) => (i ? counted(to)() + part : part)).join('');
    }
    if (count) writes.push({ file, text: after, count });
  }
  const renamed = new Set(renames.map((r) => r.from));
  const odd = new Set([...writes.map((w) => w.file), ...renamed].filter((f) => !PLAIN.test(f)));
  return {
    renames,
    kept,
    pairs,
    writes,
    replaced: writes.filter((w) => PLAIN.test(w.file)).map(({ file, count }) => ({ file, count })),
    unnamed: odd.size,
  };
}

// Where the task is and where it goes. Null when the session is not a lead.
function where(sessionId, env) {
  const state = readState(sessionId, env);
  if (!state || state.role !== 'lead') return null;
  const { task, dir: O } = state;
  const repo = repoRoot(state.cwd || O);
  const old = O.startsWith(crewHome(env) + path.sep);
  let T = O;
  let stays = old ? null : 'already in the repo';
  if (old) {
    const crew = inRepo(repo, env);
    const there = crew && path.join(crew, task);
    if (!crew) stays = "the repo's .crew cannot be used";
    else if (exists(there) && !exists(path.join(there, MARK))) stays = "a folder of that name is already in the repo's .crew";
    else T = there;
  }
  return { state, task, repo, O, T, stays, S: path.join(path.dirname(T), STAGE(task)), A: path.join(path.dirname(O), ASIDE(task)) };
}

// The role records of the task that must be rewritten once it is at `to`. The lead's own comes last:
// the board follows the record that was written last.
function stale(at, sessionId, env) {
  const places = new Set([at.O, at.T, oldTaskDir(at.repo, at.task, env)]);
  const ids = list(path.dirname(statePath('x', env)))
    .map((e) => e.name.replace(/\.json$/, ''))
    .filter((id) => {
      try {
        // Raw: readState already reads the old role name as today's.
        const raw = JSON.parse(fs.readFileSync(statePath(id, env), 'utf8'));
        return raw.task === at.task && places.has(raw.dir) && (raw.dir !== at.T || raw.role === OLD_LEAD);
      } catch {
        return false;
      }
    })
    .sort();
  return [...ids.filter((id) => id !== sessionId), ...ids.filter((id) => id === sessionId)];
}

// What is old about the session's task, or why nothing can be migrated now. Reads only.
function look(sessionId, env, paused = true) {
  const at = where(sessionId, env);
  if (!at) return { refuse: 'this session does not hold the lead role on a crew task' };
  const cut = exists(at.A) || exists(path.join(at.T, MARK));
  if (!exists(at.O) && !cut) return { refuse: `the folder of task ${at.task} is gone (${at.O})` };
  const on = (id) => teamMembers(id, env).filter((name) => typeof name === 'string' && name !== 'team-lead');
  // The note is written before the pause: its own teammates are who it is about.
  const mine = paused ? on(sessionId) : [];
  if (mine.length) {
    return { refuse: `${and(mine.map(shown))} still on the team: stop each with TaskStop first; if you just did, wait a few seconds and run this again` };
  }
  const theirs = list(path.dirname(statePath('x', env)))
    .map((e) => e.name.replace(/\.json$/, ''))
    .filter((id) => id !== sessionId)
    .filter((id) => {
      const state = readState(id, env);
      return state && state.role === 'lead' && state.dir === at.O;
    })
    .flatMap(on);
  if (theirs.length) {
    return { refuse: `another session holds the lead role on this task and its team lists ${and(theirs.map(shown))}: the user closes that terminal and its panes first` };
  }
  const n = links(at.O);
  if (n) return { refuse: `the task folder holds a link (${n}): a link is not the plugin's to move` };
  const found = exists(at.O) ? changes(at.O) : { renames: [], kept: [], pairs: [], writes: [], replaced: [], unnamed: 0 };
  const records = stale(at, sessionId, env);
  return {
    task: at.task,
    from: at.O,
    to: at.T,
    stays: at.stays,
    renames: found.renames,
    kept: found.kept,
    pairs: found.pairs,
    replaced: found.replaced,
    unnamed: found.unnamed,
    records,
    cut,
    nothing: at.O === at.T && !found.renames.length && !found.writes.length && !records.length && !cut,
  };
}

// After the swap: the records follow the folder, and what the run set aside is removed.
function finish(at, sessionId, env) {
  for (const id of stale(at, sessionId, env)) {
    const file = statePath(id, env);
    const raw = JSON.parse(fs.readFileSync(file, 'utf8'));
    // The lead's record vouches for the folder: this machine made it.
    const next = { ...raw, role: raw.role === OLD_LEAD ? 'lead' : raw.role, dir: at.T, ...(id === sessionId ? { made: true } : {}) };
    fs.writeFileSync(file, JSON.stringify(next));
  }
  fs.rmSync(path.join(at.T, MARK), { force: true });
  fs.rmSync(at.A, { recursive: true, force: true });
  // The last task takes the repo's folder in the old home along, as /crew:cleanup does.
  const home = path.dirname(at.A);
  if (home !== path.dirname(at.T) && home.startsWith(crewHome(env) + path.sep) && list(home).every((e) => e.name === 'repo.txt')) {
    fs.rmSync(home, { recursive: true, force: true });
  }
}

// Builds the converted folder next to where it goes. Throws when it cannot, or when the copy is not whole.
function stage(at) {
  const { O, T, S } = at;
  if (O !== T) crewIgnore(path.dirname(T));
  // idle/ holds the marks of sessions that are closed by now; the lead's own is written again at the next spawn.
  fs.cpSync(O, S, { recursive: true, errorOnExist: true, force: false, filter: (src) => src !== path.join(O, 'idle') });
  fs.writeFileSync(path.join(S, MARK), `${O}\n`);
  const todo = changes(S);
  for (const w of todo.writes) fs.writeFileSync(path.join(S, w.file), w.text);
  for (const r of todo.renames) fs.renameSync(path.join(S, r.from), path.join(S, r.to));
  const to = new Map(todo.renames.map((r) => [r.from, r.to]));
  const written = new Set(todo.writes.map((w) => w.file));
  for (const e of list(O)) {
    if (e.name === 'idle') continue;
    const copy = path.join(S, to.get(e.name) || e.name);
    const same = !e.isFile() || written.has(e.name) || fs.readFileSync(path.join(O, e.name)).equals(fs.readFileSync(copy));
    if (!exists(copy) || !same) throw new Error('the copy is not the same as the task folder');
  }
}

// Converts the session's task. { refuse } and { failed } change nothing; { done } is the task at `dir`.
function apply(sessionId, env) {
  const at = where(sessionId, env);
  if (!at) return { refuse: 'this session does not hold the lead role on a crew task' };
  const { O, T, S, A } = at;
  const marked = (dir) => exists(path.join(dir, MARK));
  const blank = { task: at.task, from: O, to: T, stays: at.stays, renames: [], kept: [], pairs: [], replaced: [], unnamed: 0, records: [], cut: true, nothing: false };
  // A run that was cut between its renames is finished first: until then the task is in no place a session looks.
  if (exists(A) || marked(T)) {
    if (exists(A) && !marked(T)) {
      if (exists(T) || !marked(S)) {
        return { refuse: `a run was cut: the task is in ${A}, and ${T} was made since. Nothing was changed; the user decides which to keep.` };
      }
      fs.renameSync(S, T);
    } else if (!exists(A) && O !== T && exists(O)) {
      fs.renameSync(O, A);
    }
    finish(at, sessionId, env);
    return { done: true, dir: T, was: blank };
  }
  // A stage with no swap begun is a run that died early: start over.
  fs.rmSync(S, { recursive: true, force: true });
  const found = look(sessionId, env);
  if (found.refuse) return { refuse: found.refuse };
  if (found.nothing) return { done: true, dir: T, was: found };
  if (O !== T || found.renames.length || found.replaced.length || found.unnamed) {
    try {
      stage(at);
    } catch (e) {
      fs.rmSync(S, { recursive: true, force: true });
      return { failed: String(e.message).replace(/\s+/g, ' ').slice(0, 300), dir: O };
    }
    // One rename each, inside one folder. A move puts the new folder in place first: the old one wins until it is set aside.
    if (O !== T) {
      fs.renameSync(S, T);
      fs.renameSync(O, A);
    } else {
      fs.renameSync(O, A);
      fs.renameSync(S, T);
    }
  }
  finish(at, sessionId, env);
  return { done: true, dir: T, was: found };
}

// What look() found, in lines for the lead. No name from the folder is printed unless it is a plain one.
function describe(found) {
  const SHOWN = 12;
  const more = Math.max(0, found.replaced.length - SHOWN) + found.unnamed;
  return [
    `Folder now: ${found.from}`,
    found.to !== found.from ? `Folder after: ${found.to}` : `Folder stays: ${found.stays}`,
    ...found.renames.map((r) => `Renamed: ${r.from} -> ${r.to}`),
    ...found.kept.map((k) => `Left alone: ${k.file} (${k.why})`),
    ...found.pairs.map((old) => `Left alone: ${old} (the plan also names ${NAMES[old]}: two teammates, not one under two names)`),
    ...found.replaced.slice(0, SHOWN).map((r) => `Replaced: ${r.file} ${r.count}`),
    ...(more ? [`and ${more} more file${more === 1 ? '' : 's'}`] : []),
    `Role records: ${found.records.length}`,
    ...(found.cut ? ['A run was cut before it finished: this run finishes it.'] : []),
  ];
}

// Whom a team lead spawns for the task as it stands at `dir`, with the requests.
function team(task, dir, sessionId, env) {
  const { names, why } = require('./continue.js').toSpawn(dir, sessionId, env);
  return [teamBlock({ task, dir }), names.length ? `Spawn now: ${names.join(', ')}` : `Spawn nobody: ${why || 'everyone the plan names is on the team'}`];
}

// What the command prints after --apply.
function after(result, sessionId, env) {
  const state = readState(sessionId, env);
  const teamed = state && state.role === 'lead' && state.mode === 'team';
  if (!result.done) {
    return [
      `CREW MIGRATE: nothing was changed: ${result.refuse || result.failed}`,
      ...(teamed && fs.existsSync(state.dir) ? ['To bring the team back as it was:', ...team(state.task, state.dir, sessionId, env)] : []),
    ].join('\n');
  }
  const { was } = result;
  if (was.nothing) return `CREW MIGRATE: task ${was.task} is in the current layout. Nothing was changed.`;
  return [
    `CREW MIGRATE done for task ${was.task}.`,
    `Task folder: ${result.dir}`,
    'This is the task folder from now on. Read the rules and your role text again, then the task files.',
    ...describe(was).slice(2),
    ...(teamed
      ? team(was.task, result.dir, sessionId, env)
      : [`Tell the user to open the engineer and QA again: claude --resume ${was.task}-engineer, claude --resume ${was.task}-qa (or /crew:<role> ${was.task} in a new terminal).`]),
  ].join('\n');
}

if (require.main === module) {
  const args = process.argv.slice(2);
  const id = args[args.indexOf('--session') + 1] || '';
  let text;
  if (args.includes('--apply')) {
    let result;
    try {
      result = apply(id, process.env);
    } catch (e) {
      // After the swap nothing is undone: say what is known, and that running it again finishes the rest.
      result = { failed: `${String(e.message).replace(/\s+/g, ' ').slice(0, 300)}. If the folder was already swapped, running this again finishes it` };
    }
    text = after(result, id, process.env);
    process.exitCode = result.done ? 0 : 1;
  } else {
    const found = look(id, process.env);
    text = found.refuse
      ? `CREW MIGRATE: nothing can be migrated now: ${found.refuse}`
      : found.nothing
        ? `CREW MIGRATE: task ${found.task} is in the current layout. Nothing to migrate.`
        : describe(found).join('\n');
    process.exitCode = found.refuse ? 1 : 0;
  }
  process.stdout.write(`${text}\n`);
}

module.exports = { NAMES, STAGE, ASIDE, MARK, look, apply, describe, after };
