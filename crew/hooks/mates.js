// Whose call is this (2.1.0). An engineer or QA runs in one of three ways, and the hook sees each differently:
// inside the lead's terminal (the lead's session id, an agent id, its name as the type), in its own pane (its own
// session id, the type of its definition, and nothing that names its task), or in a terminal of its own (its own
// role record). A pane teammate's task and seat are recorded when it reads its brief, whose path names both:
// <task>/idle/mate-<session id> holds its name. The record goes with the task folder at the clean-up.
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { area, MARK, checkout } = require('./area.js');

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

// The task folder each role record stores, as written. Not through readState: a record without a folder it believes
// (old versions stored none) has one worked out by git, a process per record, on every call of a pane teammate.
// believed: by its place, as readState believes it: <a folder>/.crew/<task>, or inside this hook's old home.
function* stored(env) {
  const h = hook();
  const records = path.dirname(h.statePath('x', env));
  const old = h.crewHome(env) + path.sep;
  for (const file of h.listDir(records)) {
    try {
      const state = JSON.parse(fs.readFileSync(path.join(records, file), 'utf8'));
      if (!state || typeof state.dir !== 'string' || !state.dir) continue;
      const dir = path.resolve(state.dir);
      const believed = path.basename(dir) === state.task && (path.basename(path.dirname(dir)) === '.crew' || dir.startsWith(old));
      yield { dir, believed, team: state.mode === 'team' };
    } catch {}
  }
}
const inCrew = (p) => /(^|\/)\.crew(\/|$)/.test(p);
const isDir = (dir) => {
  try {
    return fs.statSync(dir).isDirectory();
  } catch {
    return false;
  }
};
// Where a pane teammate can never be placed by the read of its brief. A read reaches the hook only below a .crew
// folder (hooks.json), so: an old task home without one in its path. And a team's task folder that this hook does not
// believe by its place: one outside every .crew, or in a home this hook does not have (a teammate's hook can have
// another CREW_HOME than its lead). The record would be written there and never looked for again.
function blind(env) {
  if (!inCrew(hook().crewHome(env))) return true;
  for (const { dir, believed, team } of stored(env)) if (team && !believed && isDir(dir)) return true;
  return false;
}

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
  for (const { dir, believed } of stored(env)) if (believed && folder(dir)) yield dir;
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
  // The first brief a session reads is its seat. A later read of another brief (a sibling task's, another engineer's)
  // is only a read: a pane session never changes its task. A seat taken from the wrong brief is put right at the
  // turn end (atIdle).
  if (find(input, role, env)) return;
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
  // The team's name carries the start of the lead's session id. Claude Code documents that field as deprecated, so
  // it only corrects a record or stands in for a missing one, while it is still sent.
  const short = (/^session-([0-9a-f]{8})$/.exec(input.team_name) || [])[1];
  const teams = !short ? [] : h.listDir(path.dirname(h.statePath('x', env))).filter((file) => file.startsWith(short)).map((file) => h.readState(file.replace(/\.json$/, ''), env)).filter((state) => state && state.mode === 'team' && fs.existsSync(state.dir)).map((state) => state.dir);
  const record = find(input, role, env);
  if (record) {
    // The record's task is none of the tasks that team name can mean: the brief that placed the session was another
    // task's. The record moves, and nothing is left behind.
    if (teams.length && !teams.some((dir) => h.realPath(dir) === h.realPath(record.dir))) {
      const file = recordIn(record.dir, id);
      if (file) fs.rmSync(file, { force: true });
      write(teams[0], id, name);
      return teams[0];
    }
    if (record.name !== name) write(record.dir, id, name);
    return record.dir;
  }
  if (!teams.length) return null;
  if (id) write(teams[0], id, name);
  return teams[0];
}

// A plan change of the engineer's own that it may not build yet (the states are stage()'s, in continue.js).
const WAITING = ['no steps yet', 'steps not reviewed', 'steps rejected'];

// The gate: why an engineer's or QA's edit waits, or ''. Three rules of the flow say "only after the lead approved":
// product code after the engineer's checklist, a plan change after its steps, QA's test code after its checklist.
// A file of the task itself is free, a workspace's code in it excepted, and so are the plans and the memory in the
// settings folder (as for the lead).
// The checklists are read as the board reads them (verdict and stage, in continue.js): the last verdict of a file counts.
function gate(input, env) {
  const mate = who(input, env);
  if (!mate) return '';
  const h = hook();
  const call = input.tool_input || {};
  const raw = call.file_path || call.notebook_path;
  if (typeof raw !== 'string' || !raw) return '';
  const file = h.realPath(path.resolve(h.safeCwd(input.cwd) || process.cwd(), raw));
  const inside = (root) => {
    const dir = h.realPath(root);
    return file === dir || file.startsWith(dir + path.sep);
  };
  const config = env.CLAUDE_CONFIG_DIR || path.join(os.homedir(), '.claude');
  if (inside(path.join(config, 'plans')) || inside(path.join(config, 'projects'))) return '';
  if (mate.unplaced) {
    // A teammate that can never be placed is not refused for it: a session id that cannot name a file, or a machine
    // with a task folder that no read reaches (blind).
    if (!safeId(input) || blind(env)) return '';
    // A task folder's own files are free; a workspace's code in it is product code, which waits for the brief.
    for (const dir of folders(input, env)) if (inside(dir) && !checkout(dir, file)) return '';
    return (
      `The plugin cannot tell yet which teammate of which task this session is, so it cannot check your checklist. ` +
      `First open your brief with the Read tool: idle/brief-${mate.role}.md in the task folder that your spawn prompt names ` +
      `(brief-<your name>.md when you are not the first ${mate.role === 'qa' ? 'QA' : 'engineer'}). Then make this edit again.`
    );
  }
  // The task's own files are free, and so is its work area outside the task folder once that carries the task's mark
  // (area.js). A file of a git checkout in either is a workspace's code: product code, held by the checks below.
  const own = inside(mate.dir);
  if (own && !checkout(mate.dir, file)) return '';
  const work = area(mate.dir);
  if (!own && work.external && path.isAbsolute(work.path) && inside(work.path)) {
    if (!work.marked) return require('./continue.js').areaOwed(mate.dir);
    // The mark says whose the folder is: with another line in it the task is locked out of its own work area.
    const mark = path.join(h.realPath(work.path), MARK);
    if (file === mark) return `The mark of the work area is the lead's to write (${mark}). If it is wrong, notify the lead.`;
    if (!checkout(work.path, file)) return '';
  }
  const { read, verdict, stage, built } = require('./continue.js');
  const state = stage(mate.dir);
  // Before the start another rule holds (no work before the start); it is the roles' to keep.
  if (!state.approved) return '';
  const name = `${mate.role === 'qa' ? 'test' : 'impl'}-checklist${h.fileKey(mate.name) === mate.name ? `-${mate.name}` : ''}.md`;
  const list = path.join(mate.dir, name);
  const wait = `Until then only the task's own files (${mate.dir}) and its work area are yours to write, a workspace (a git checkout) in them excepted, and the change is not made through the shell either.`;
  const text = read(mate.dir, name);
  if (text === null) {
    return `Your checklist is not there yet: write ${list} (the ${mate.role === 'qa' ? 'cases you will test' : 'steps you will take'}), notify the lead, and wait for its review. ${wait}`;
  }
  const last = verdict(text);
  if (last === 'not reviewed') return `${list} is not approved yet: the lead has not reviewed it. Notify the lead if you have not, and wait for its verdict. ${wait}`;
  if (last === 'rejected') return `${list} is not approved: the lead's last review rejected it. Fix what the review names, notify the lead, and wait for its verdict. ${wait}`;
  if (mate.role === 'qa') return '';
  // A plan change is held only when the engineer has nothing else approved to build: the plugin cannot tell
  // which step an edit belongs to, and an engineer that follows the flow must never meet the gate.
  const mine = state.changes.filter((change) => change.engineer === mate.name);
  const waiting = mine.find((change) => WAITING.includes(change.state));
  const open = !built(text) || state.result === 'fail' || mine.some((change) => change.state === 'steps approved');
  if (!waiting || open) return '';
  if (waiting.state === 'no steps yet') {
    return `Plan change ${waiting.n} is yours and its steps are not written: append "## Change ${waiting.n}" with the steps of change ${waiting.n} to ${list}, notify the lead, and wait for its review. ${wait}`;
  }
  if (waiting.state === 'steps rejected') {
    return `The lead's review rejected your steps of plan change ${waiting.n} (${list}). Fix what the review names, notify the lead, and wait for its verdict. ${wait}`;
  }
  return `Your steps of plan change ${waiting.n} (${list}) wait for the lead's review. Notify the lead if you have not, and wait for its verdict. ${wait}`;
}

module.exports = { who, folders, onBrief, atIdle, recordFile, gate };
