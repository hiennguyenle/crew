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
const { statePath, readState, teamMembers, crewHome, repoRoot, inRepo, oldTaskDir } = require('./role-hook.js');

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
function look(sessionId, env) {
  const at = where(sessionId, env);
  if (!at) return { refuse: 'this session does not hold the lead role on a crew task' };
  const cut = exists(at.A) || exists(path.join(at.T, MARK));
  if (!exists(at.O) && !cut) return { refuse: `the folder of task ${at.task} is gone (${at.O})` };
  const on = (id) => teamMembers(id, env).filter((name) => typeof name === 'string' && name !== 'team-lead');
  const mine = on(sessionId);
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

module.exports = { NAMES, STAGE, ASIDE, MARK, look };
