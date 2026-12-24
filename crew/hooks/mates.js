// Whose call is this (2.1.0). An engineer or QA runs in one of three ways, and the hook sees each differently:
// inside the lead's terminal (the lead's session id, an agent id, its name as the type), in its own pane (its own
// session id, the type of its definition, and nothing that names its task), or in a terminal of its own (its own
// role record). A pane teammate's task and seat are recorded when it reads its brief, whose path names both:
// <task>/idle/mate-<session id> holds its name. The record goes with the task folder at the clean-up.
const fs = require('node:fs');
const path = require('node:path');

// Required late: role-hook.js requires this file too.
const hook = () => require('./role-hook.js');
const TEAMMATES = ['engineer', 'qa'];

const recordFile = (dir, sessionId) => path.join(dir, 'idle', `mate-${sessionId}`);
// The role of a session in its own pane, from the type of its agent definition.
const paneRole = (input) => (!input.agent_id && (/^crew:(engineer|qa)$/.exec(String(input.agent_type || '')) || [])[1]) || null;
// The record of a session in a task folder, if it is there as a plain file in a plain folder. An idle folder or a
// record that is a link came with the repo: nothing is read or removed through it.
const plain = (p) => {
  try {
    return !fs.lstatSync(p).isSymbolicLink();
  } catch {
    return false;
  }
};
const recordIn = (dir, id) => (plain(path.join(dir, 'idle')) && plain(recordFile(dir, id)) ? recordFile(dir, id) : null);
// A session id becomes part of a file name: only one that the role records accept.
const safeId = (input) => (typeof input.session_id === 'string' && hook().SESSION_RE.test(input.session_id) ? input.session_id : null);

// Every task folder a pane teammate's record may lie in: the tasks of the call's repo first, then the task of every
// role record on the machine. The lead's record names its team's task, and a teammate may work in another repo of it.
function* folders(input, env) {
  const h = hook();
  const seen = new Set();
  // A task home also holds files (.gitignore), and a record may name a folder that is gone.
  const folder = (dir) => {
    try {
      return !seen.has(dir) && Boolean(seen.add(dir)) && fs.statSync(dir).isDirectory();
    } catch {
      return false;
    }
  };
  const cwd = h.safeCwd(input.cwd) || process.cwd();
  for (const home of h.taskHomes(cwd, env)) for (const task of h.listDir(home)) if (folder(path.join(home, task))) yield path.join(home, task);
  for (const file of h.listDir(path.dirname(h.statePath('x', env)))) {
    const state = h.readState(file.replace(/\.json$/, ''), env);
    if (state && state.dir && folder(state.dir)) yield state.dir;
  }
}

// The record of a pane session: where it lies and what it holds. A name of another role than the session's is no record.
function find(input, role, env) {
  const id = safeId(input);
  if (!id) return null;
  for (const dir of folders(input, env)) {
    const file = recordIn(dir, id);
    if (!file) continue;
    let name;
    try {
      name = fs.readFileSync(file, 'utf8').trim();
    } catch {
      continue;
    }
    if (hook().nameRole(name) === role) return { name, dir };
  }
  return null;
}

function write(dir, id, name) {
  fs.writeFileSync(hook().idleFile(dir, `mate-${id}`), `${name}\n`);
}

// { role, name, dir } for an engineer or QA, { role, unplaced: true } for one in its own pane that has no record yet,
// null for everybody else (the lead, a lead's subagent, a session without a role).
function who(input, env) {
  const h = hook();
  const state = h.readState(input.session_id, env);
  const role = h.teamRoleOf(input, state);
  if (role && input.agent_id) return { role, name: input.agent_type, dir: state.dir };
  if (role) {
    const record = find(input, role, env);
    return record ? { role, ...record } : { role, unplaced: true };
  }
  // Three terminals: the session's own record. A subagent of that session is that role's work too.
  if (state && TEAMMATES.includes(state.role)) return { role: state.role, name: h.TEAM_NAME[state.role], dir: state.dir };
  return null;
}

// A session in its own pane reads a brief of its role in a task folder: that is its task and its seat.
function onBrief(input, env) {
  const h = hook();
  const role = paneRole(input);
  const id = safeId(input);
  if (!role || !id) return;
  const file = path.resolve(String((input.tool_input || {}).file_path || ''));
  const [, dir, seat] = /^(.*\/\.crew\/.+)\/idle\/brief-((?:engineer|qa)(?:-[a-z0-9]+)?)\.md$/.exec(file) || [];
  if (!dir) return;
  // The plain file (brief-engineer.md) is the first engineer's or QA's.
  const name = seat === role ? h.TEAM_NAME[role] : seat;
  if (h.nameRole(name) !== role || !fs.existsSync(path.join(dir, 'plan.md'))) return;
  // A session sits in one task.
  for (const other of folders(input, env)) if (h.realPath(other) !== h.realPath(dir) && recordIn(other, id)) fs.rmSync(recordIn(other, id), { force: true });
  write(dir, id, name);
}

// A teammate's turn ended: the task folder its idle time belongs in, or null. In a pane the event carries the
// teammate's own session id and its exact name, so a seat bound from the wrong brief is corrected here.
function atIdle(input, env) {
  const h = hook();
  const name = input.teammate_name;
  const role = h.nameRole(name);
  if (!role) return null;
  if (input.agent_id) {
    const state = h.readState(input.session_id, env);
    return state && state.role === 'lead' && state.mode === 'team' ? state.dir : null;
  }
  if (input.agent_type !== undefined && paneRole(input) !== role) return null;
  const id = safeId(input);
  const record = find(input, role, env);
  if (record) {
    if (record.name !== name) write(record.dir, id, name);
    return record.dir;
  }
  // No record: the team's name carries the start of the lead's session id. Claude Code documents that field as
  // deprecated, so it is a fallback only, and it leaves a record for the next time.
  const short = (/^session-([0-9a-f]{8})$/.exec(input.team_name) || [])[1];
  if (!short) return null;
  for (const file of h.listDir(path.dirname(h.statePath('x', env)))) {
    const state = file.startsWith(short) ? h.readState(file.replace(/\.json$/, ''), env) : null;
    if (!state || state.mode !== 'team' || !fs.existsSync(state.dir)) continue;
    if (id) write(state.dir, id, name);
    return state.dir;
  }
  return null;
}

module.exports = { who, folders, onBrief, atIdle, recordFile };
