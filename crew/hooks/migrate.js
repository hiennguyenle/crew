#!/usr/bin/env node
// The conversion /crew:doctor runs: brings a task from an older crew version to the current layout. It moves the task
// folder from the old home (~/.crew/<repo>/<task>/, before 0.22.0) into <repo>/.crew/<task>/, and
// converts the lead's old role name (before 0.20.0) and the numbered teammate names (0.19.0) in the
// task's files and role records. A role that has no brief yet (before 1.6.0) gets one: its session still goes by rules
// that have it read everything. The lead runs it once its teammates are paused and stopped.
//
// The converted folder is built next to the task and compared with it before anything moves. Two
// renames then swap it in: the original is set aside, the copy takes the task's name. The original is
// removed only after the role records follow, and the mark in the new folder goes last: a run that was
// cut anywhere is finished, or put back, by the next one.
//
// usage: node migrate.js --session <the lead's session id> [--apply]

const fs = require('node:fs');
const path = require('node:path');
const { statePath, readState, teamMembers, crewHome, repoRoot, inRepo, crewIgnore, oldTaskDir, teamBlock, nameRole, rosterOf } = require('./role-hook.js');
const brief = require('./brief.js');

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
const KINDS = ['impl-checklist', 'test-checklist', 'questions', 'standup', 'handoff'];
// None of these can be a task's name: a task starts with a letter or a digit.
const STAGE = (task) => `.migrate-${task}`;
const ASIDE = (task) => `.migrated-${task}`;
// Inside a staged folder: it is this script's, and where it came from.
const MARK = '.crew-migrate';
// Next to the task while a run converts it: the run's process id.
const LOCK = (task) => `.migrating-${task}`;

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
const IN_REPO = 'already in the repo';
const LINK = "the task folder is a link: a link is not the plugin's to move";
const linked = (dir) => {
  try {
    return fs.lstatSync(dir).isSymbolicLink();
  } catch {
    return false;
  }
};

// The renames and the new text of the files directly in a task folder. Reads only.
function changes(dir) {
  const all = list(dir);
  const files = all
    .filter((e) => e.isFile())
    .map((e) => e.name)
    .sort();
  // A name is taken by a file or a folder, and on a disk that ignores case by any spelling of it.
  const taken = new Set(all.map((e) => e.name.toLowerCase()));
  const text = {};
  // Files that are not UTF-8 text are never rewritten: decoding them would change their bytes.
  const raw = {};
  for (const f of files.filter((name) => name.endsWith('.md'))) {
    const bytes = fs.readFileSync(path.join(dir, f));
    const decoded = bytes.toString('utf8');
    if (Buffer.from(decoded).equals(bytes)) text[f] = decoded;
    else raw[f] = bytes.toString('latin1');
  }
  // A file is found under its name in any case; it keeps its spelling until it is renamed.
  const actual = new Map(files.map((f) => [f.toLowerCase(), f]));
  const named = (name) => Object.values(text).some((t) => alone(name).test(t)) || KINDS.some((kind) => actual.has(`${kind}-${name}.md`));
  // A numbered name whose new name is in use too: two teammates, not one under two names.
  const pairs = NUMBERED.filter((old) => named(old) && named(NAMES[old]));
  const active = Object.keys(NAMES).filter((old) => !pairs.includes(old));
  const wanted = [
    [`standup-${OLD_LEAD}.md`, 'standup-lead.md'],
    ...KINDS.flatMap((kind) => active.filter((old) => old !== OLD_LEAD).map((old) => [`${kind}-${old}.md`, `${kind}-${NAMES[old]}.md`])),
  ]
    .filter(([from]) => actual.has(from))
    .map(([from, to]) => [actual.get(from), to]);
  const renames = wanted.filter(([, to]) => !taken.has(to)).map(([from, to]) => ({ from, to }));
  const kept = [
    ...wanted.filter(([, to]) => taken.has(to)).map(([from, to]) => ({ file: from, why: `a file named ${to} exists` })),
    ...Object.entries(raw)
      .filter(([f, t]) => PLAIN.test(f) && active.some((old) => alone(old).test(t)))
      .map(([f]) => ({ file: f, why: 'it is not UTF-8 text' })),
  ];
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
  const repo = state.cwd ? repoRoot(state.cwd) : null;
  const home = repo && oldTaskDir(repo, task, env);
  let T = O;
  let stays = IN_REPO;
  if (O.startsWith(crewHome(env) + path.sep)) {
    const crew = repo && inRepo(repo, env);
    const there = crew && path.join(crew, task);
    if (!repo) stays = 'the repo of this task is not known';
    else if (!crew) stays = "the repo's .crew cannot be used";
    // Only this repo's own folder in the old home moves here.
    else if (O !== home) stays = "its folder is not this repo's folder in the old home";
    // While the task's own folder exists, a folder of its name in the repo is never the task, whatever it holds.
    else if (exists(there) && exists(O)) stays = "a folder of that name is already in the repo's .crew";
    else [T, stays] = [there, null];
  }
  // Where a run set the original aside: next to the task, or in the old home once the record names the new folder.
  const asides = [O, home].filter(Boolean).map((dir) => path.join(path.dirname(dir), ASIDE(task)));
  const A = asides.find(exists) || asides[0];
  // A folder this script staged for this task. The mark is compared, never used as a path.
  const mine = (dir) => {
    try {
      return [O, home].includes(fs.readFileSync(path.join(dir, MARK), 'utf8').trim());
    } catch {
      return false;
    }
  };
  // Only what the script's own order can leave counts as a cut run: an original set aside, or the
  // converted folder in use with its mark still on.
  const cut = exists(A) || (O === T && mine(T));
  return { state, task, repo, home, O, T, stays, S: path.join(path.dirname(T), STAGE(task)), A, origin: path.join(path.dirname(A), task), mine, cut };
}

// The role records of the task that must be rewritten once it is at `to`. The lead's own comes last:
// the board follows the record that was written last.
function stale(at, sessionId, env) {
  const places = new Set([at.O, at.T, at.home].filter(Boolean));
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
  const { cut } = at;
  if (linked(at.O)) return { refuse: LINK };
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
  let found = { renames: [], kept: [], pairs: [], writes: [], replaced: [], unnamed: 0 };
  try {
    if (exists(at.O)) found = changes(at.O);
  } catch (e) {
    return { refuse: `a file in the task folder cannot be read (${e.code || 'error'})` };
  }
  const records = stale(at, sessionId, env);
  // Who goes by the rules from before the briefs: the lead, and a teammate that runs now. Once they are stopped nobody
  // can say who ran, so each one the plan names counts.
  let notes = '';
  if (exists(at.O) && !require('./continue.js').stage(at.O).closed) {
    const roster = rosterOf(at.O);
    const there = paused
      ? brief.readers(at.O)
      : at.state.mode === 'team'
        ? on(sessionId).filter(nameRole)
        : ['engineer', 'qa'].filter((role) => roster && roster.entries[role]);
    if (brief.without(at.O, ['lead', ...there]).length) notes = brief.sizes(at.O);
  }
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
    notes,
    cut,
    nothing: at.O === at.T && !found.renames.length && !found.writes.length && !records.length && !notes && !cut,
  };
}

// After the swap: the records follow the folder, then what the run set aside is removed. The mark goes
// last: while it is there, the next run knows something is left. Throws with its own words: an error
// text of the system carries a path from inside the folder.
function finish(at, sessionId, env, vouch) {
  const step = (what, run) => {
    try {
      run();
    } catch (e) {
      throw new Error(`${what} (${e.code || 'error'})`);
    }
  };
  step('a role record could not be rewritten', () => {
    for (const id of stale(at, sessionId, env)) {
      const file = statePath(id, env);
      const raw = JSON.parse(fs.readFileSync(file, 'utf8'));
      // The lead's record vouches for the folder when this machine made it: this run swapped it in, or its original is here.
      const next = { ...raw, role: raw.role === OLD_LEAD ? 'lead' : raw.role, dir: at.T, ...(id === sessionId && vouch ? { made: true } : {}) };
      fs.writeFileSync(file, JSON.stringify(next));
    }
  });
  step(`what is left of the original could not be removed: ${at.A}`, () => {
    fs.rmSync(at.A, { recursive: true, force: true });
    // The last task takes the repo's folder in the old home along, as /crew:cleanup does. The record may
    // name the new folder already (a run cut after the original was removed): then it is found by the repo.
    for (const home of new Set([path.dirname(at.A), at.home && path.dirname(at.home)])) {
      const empty = (e) => e.name === 'repo.txt' || e.name === LOCK(at.task);
      if (home && home !== path.dirname(at.T) && home.startsWith(crewHome(env) + path.sep) && exists(home) && list(home).every(empty)) {
        fs.rmSync(home, { recursive: true, force: true });
      }
    }
  });
  step('the mark in the task folder could not be removed', () => fs.rmSync(path.join(at.T, MARK), { force: true }));
}

// Throws unless the staged folder S is the task folder O with exactly `todo` applied: every file,
// in every subfolder, byte for byte, and nothing more. This stands in for a backup.
function verify(O, S, todo) {
  const wrong = () => {
    throw new Error('the copy is not the same as the task folder');
  };
  const to = new Map(todo.renames.map((r) => [r.from, r.to]));
  const text = new Map(todo.writes.map((w) => [w.file, w.text]));
  const walk = (from, copy, top) => {
    const want = list(from).filter((e) => !(top && (e.name === 'idle' || e.name === MARK)));
    if (list(copy).filter((e) => !(top && e.name === MARK)).length !== want.length) wrong();
    for (const e of want) {
      const src = path.join(from, e.name);
      const dst = path.join(copy, (top && to.get(e.name)) || e.name);
      let is;
      try {
        is = fs.lstatSync(dst);
      } catch {
        wrong();
      }
      if (e.isSymbolicLink()) {
        if (!is.isSymbolicLink() || fs.readlinkSync(src) !== fs.readlinkSync(dst)) wrong();
      } else if (e.isDirectory() && is.isDirectory()) walk(src, dst, false);
      else if (!e.isFile() || !is.isFile()) wrong();
      else if (!(top && text.has(e.name) ? Buffer.from(text.get(e.name)) : fs.readFileSync(src)).equals(fs.readFileSync(dst))) wrong();
    }
  };
  walk(O, S, true);
}

// Builds the converted folder next to where it goes. Throws when it cannot, or when the copy is not whole.
function stage(at) {
  const { O, T, S } = at;
  if (O !== T) crewIgnore(path.dirname(T));
  const todo = changes(O);
  // idle/ holds the marks of sessions that are closed by now; the lead's own is written again at the next spawn.
  // A link inside is copied as the same link, its target never read: a relative one keeps its exact text.
  fs.cpSync(O, S, { recursive: true, errorOnExist: true, force: false, verbatimSymlinks: true, preserveTimestamps: true, filter: (src) => src !== path.join(O, 'idle') });
  fs.writeFileSync(path.join(S, MARK), `${O}\n`);
  for (const w of todo.writes) {
    fs.writeFileSync(path.join(S, w.file), w.text);
    // Its time stays the original's: whether a task is closed is read from the files' times (continue.js).
    const was = fs.statSync(path.join(O, w.file));
    fs.utimesSync(path.join(S, w.file), was.atime, was.mtime);
  }
  for (const r of todo.renames) fs.renameSync(path.join(S, r.from), path.join(S, r.to));
  // Against the task as it is now: a file that changed since the copy stops the run.
  verify(O, S, changes(O));
}

// Converts the session's task.
//   { refuse } and { failed }: nothing was changed.
//   { done }: the task is at `dir`.
//   { partial }: the task is at `dir`, converted, and something is left for the next run.
//   { stopped }: the run broke off; the next run finishes it or puts the original back.
function apply(sessionId, env) {
  const at = where(sessionId, env);
  // One run at a time: a second one would take the first one's stage for a left-over.
  const lock = at && path.join(path.dirname(at.O), LOCK(at.task));
  let held = false;
  try {
    if (lock && exists(path.dirname(lock))) {
      if (alive(lock)) {
        return { refuse: `another run of this command is converting the task: wait for it to finish, then run this again. Its lock is ${lock}: if no run is going, the user removes that file` };
      }
      // The lock of a run that is gone is taken away; wx: of two runs at the same instant only one gets it.
      fs.rmSync(lock, { force: true });
      fs.writeFileSync(lock, `${process.pid}\n`, { flag: 'wx' });
      held = true;
    }
    return convert(sessionId, env);
  } catch (e) {
    return { stopped: e.code || String(e.message).replace(/\s+/g, ' ').slice(0, 300) };
  } finally {
    if (held) fs.rmSync(lock, { force: true });
  }
}

// Whether the run that wrote this lock is still there. A lock of a run that died holds nothing.
function alive(lock) {
  let pid;
  try {
    pid = Number(fs.readFileSync(lock, 'utf8').trim());
  } catch {
    return false;
  }
  if (!Number.isInteger(pid) || pid <= 0 || pid === process.pid) return false;
  try {
    process.kill(pid, 0);
    return true;
  } catch (e) {
    return e.code === 'EPERM';
  }
}

function convert(sessionId, env) {
  const at = where(sessionId, env);
  if (!at) return { refuse: 'this session does not hold the lead role on a crew task' };
  const { O, T, S, A } = at;
  if (linked(O)) return { refuse: LINK };
  const blank = { notes: '', task: at.task, from: O, to: T, stays: at.stays, renames: [], kept: [], pairs: [], replaced: [], unnamed: 0, records: [], cut: true, nothing: false };
  const end = (was, vouch) => {
    try {
      finish(at, sessionId, env, vouch);
    } catch (e) {
      return { partial: e.message, dir: T, was };
    }
    for (const who of brief.readers(T)) brief.write(T, who);
    return { done: true, dir: T, was };
  };
  const crew = path.dirname(T);
  const fresh = O !== T && !exists(crew);
  // Takes the stage away, and the .crew this run made for it.
  const unstage = () => {
    fs.rmSync(S, { recursive: true, force: true });
    // Only when nothing but the ignore file is in it.
    if (fresh && list(crew).every((e) => e.name === '.gitignore')) fs.rmSync(crew, { recursive: true, force: true });
  };
  if (at.cut) {
    // The original is set aside and the copy has not taken the task's name.
    if (!at.mine(T)) {
      const made = [T, O].find(exists);
      if (made) return { refuse: `a run was cut: the task is in ${A}, and ${made} was made since. Nothing was changed; the user decides which to keep.` };
      if (at.mine(S)) fs.renameSync(S, T);
      // No copy to put in place: the original goes back, and the run starts over below.
      else if (at.origin === O) fs.renameSync(A, O);
      else return { refuse: `a run was cut: ${T} is gone, and the task as it was before that run is in ${A}. Nothing was changed; the user decides.` };
    }
    if (at.mine(T)) return end(blank, exists(A));
  }
  // A stage with no swap begun is a run that died early: start over.
  unstage();
  const found = look(sessionId, env);
  if (found.refuse) return { refuse: found.refuse };
  if (found.nothing) return { done: true, dir: T, was: found };
  if (O !== T || found.renames.length || found.replaced.length || found.unnamed) {
    try {
      stage(at);
      fs.renameSync(O, A);
    } catch (e) {
      unstage();
      return { failed: e.code ? `the task folder could not be copied or set aside (${e.code})` : e.message, dir: O };
    }
    try {
      fs.renameSync(S, T);
    } catch (e) {
      // The original goes back. If that throws too, the stage stays, and the next run finishes from it.
      fs.renameSync(A, O);
      unstage();
      return { failed: `the converted folder could not be put in place (${e.code || 'error'})`, dir: O };
    }
  }
  return end(found, true);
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
    ...(found.notes ? [found.notes] : []),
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
  if (result.partial) {
    return [
      `CREW MIGRATE: the task was converted, but the run did not finish: ${result.partial}`,
      `Task folder: ${result.dir}`,
      'Spawn nobody yet. When the cause is gone, run the same command again: it finishes what is left and says how the team comes back.',
    ].join('\n');
  }
  if (result.stopped) {
    return [
      `CREW MIGRATE: the run stopped before it finished: ${result.stopped}`,
      'Spawn nobody yet. Run the same command again: it finishes the run or puts the task back as it was.',
    ].join('\n');
  }
  if (!result.done) {
    return [
      `CREW MIGRATE: nothing was changed: ${result.refuse || result.failed}`,
      ...(teamed && fs.existsSync(state.dir) ? ['To bring the team back as it was:', ...team(state.task, state.dir, sessionId, env)] : []),
    ].join('\n');
  }
  const { was } = result;
  if (was.nothing) {
    return was.stays === IN_REPO
      ? `CREW MIGRATE: task ${was.task} is in the current layout. Nothing was changed.`
      : `CREW MIGRATE: nothing to migrate for task ${was.task}. Its folder stays where it is (${was.stays}), and its files carry no old name.`;
  }
  return [
    `CREW MIGRATE done for task ${was.task}.`,
    `Task folder: ${result.dir}`,
    'This is the task folder from now on. Read the rules and your role text again, then your brief (idle/brief-<role>.md in it).',
    ...describe(was).slice(2),
    ...(was.notes ? ['Tell the user: this session still holds what it read under the old rules. /compact, typed here once the team is back, clears that, and the brief says where the task stands.'] : []),
    ...(teamed
      ? team(was.task, result.dir, sessionId, env)
      : [
          `Tell the user to open the engineer and QA again, each in a new terminal: /crew:engineer ${was.task} and /crew:qa ${was.task}. ` +
            `A session that is resumed instead (claude --resume ${was.task}-engineer, claude --resume ${was.task}-qa) must be given the same command: it ends its pause.`,
        ]),
  ].join('\n');
}

if (require.main === module) {
  const args = process.argv.slice(2);
  const id = args[args.indexOf('--session') + 1] || '';
  let text;
  if (args.includes('--apply')) {
    const result = apply(id, process.env);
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

module.exports = { NAMES, STAGE, ASIDE, MARK, IN_REPO, changes, verify, look, apply, describe, after };
