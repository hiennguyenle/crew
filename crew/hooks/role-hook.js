#!/usr/bin/env node
// Crew role hook. Three jobs, all keyed on the session id:
//   UserPromptSubmit  records which role and task a session holds (one role, one task),
//                     names the session <task>-<role>, and creates the task folder
//                     in the repo, ignored by git: <repo>/.crew/<task>/
//   SessionStart      puts the role text back after resume and compaction
//   PreToolUse        blocks a crew notice addressed outside the sender's own task,
//                     the question dialog outside the lead, and (team mode) a spawn
//                     of the engineer or QA before the user approved the start
//   PreToolUse        also blocks a lead's file edits outside its task folder: the
//                     lead plans, the engineer does the work
// After a team lead's spawn it shows the teammates when no terminal does (panes.js).
// It also answers /crew:cleanup with a note built by cleanup.js, /crew:continue with
// continue.js (which task comes back as a team), and /crew:doctor
// with one built by doctor.js.
// Team mode: /crew <task> makes the session the lead of an agent
// team. Its record carries mode: 'team'; the engineer and QA are teammates, known to the
// hook by the agent type of the call, not by a role record.
// Must never get in the way by accident: any unexpected failure prints nothing and exits 0.

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const goal = require('./goal.js');
const crypto = require('node:crypto');
const { execFileSync } = require('node:child_process');

const ROLES = ['lead', 'engineer', 'qa'];
// What the lead's role was called before 0.20.0: still read from old records and old sessions.md lines.
const OLD_LEAD = 'principal-engineer';
const TASK_RE = /^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/;
const SESSION_RE = /^[A-Za-z0-9_-]{1,128}$/;
// /clear is absent on purpose: it starts a new session id, so the stored role cannot be matched.
const RESTORE_SOURCES = ['resume', 'compact'];
const noTask = (form) =>
  `No valid task name was given. Do not take the role. Ask the user to rerun the command as ` +
  `${form}, where the task name uses only letters, digits, dot, dash and underscore.`;
const NO_TASK = noTask('/crew:<role> <task>');
// Team mode: the two roles the lead spawns.
const TEAMMATES = ['engineer', 'qa'];
// A team has up to five engineers and two QA, each under a fixed name. The first of each role is on every team.
const SEATS = {
  engineer: ['engineer-alex', 'engineer-ben', 'engineer-cara', 'engineer-dan', 'engineer-emma'],
  qa: ['qa-quinn', 'qa-tess'],
};
// The names of 0.19.0, still valid where a plan of that time gives them.
const NUMBERED = { engineer: ['engineer-2', 'engineer-3', 'engineer-4', 'engineer-5'], qa: ['qa-2'] };
const TEAM_ORDER = TEAMMATES.flatMap((role) => [...SEATS[role], ...NUMBERED[role]]);
// The name each role is addressed by: Claude Code's own for the lead, the first seat for the others.
const TEAM_NAME = { lead: 'team-lead', engineer: SEATS.engineer[0], qa: SEATS.qa[0] };
// The role of a teammate's name, or null for any other name (the bare "engineer" and "qa" included).
const nameRole = (name) => TEAMMATES.find((role) => SEATS[role].includes(name) || NUMBERED[role].includes(name)) || null;
// What a teammate's files are named after: the first engineer and QA keep the plain files
// (impl-checklist.md, questions-engineer.md), so a task from before the names carries on unchanged.
const fileKey = (name) => (name === TEAM_NAME[nameRole(name)] ? nameRole(name) : name);
const OTHER_SEATS = TEAM_ORDER.filter((name) => fileKey(name) === name && !Object.values(NUMBERED).flat().includes(name));
const pluginFile = (...parts) => path.join(__dirname, '..', ...parts);
// Parts of the rules are files of their own, read at their moment and not at a role's start (1.9.0):
// three-terminals, standup, pause, onboard, more-roles, then requirements (2.0.0) and cleanup (2.3.0). RULES.md keeps
// their headings; these texts name the file.
const rulesFile = (name) => pluginFile('rules', `${name}.md`);
// The part that a crew command, typed by the lead, calls for. /crew:doctor has none: its note is the whole procedure, word for
// word, and most of its runs pause nobody.
const RULES_AT = { standup: 'standup', estimation: 'standup', pause: 'pause', restart: 'pause', teleport: 'pause', migrate: 'pause', handoff: 'pause', onboard: 'onboard' };

// The seats that are closed on purpose, as team names. Before 0.33.0 the lead wrote one line per event
// in layoffs.md, "<name>: laid off ..." or "<name>: back ..."; the last line per name decides. In three
// terminals the names are the roles: "engineer" reads as the first engineer, "qa" as the first QA.
function laidOff(dir) {
  const off = layoffLines(dir);
  return TEAM_ORDER.filter((name) => off.has(name));
}

// Each laid-off name with the rest of its last line. A lead may write the line as a list item, in bold,
// with the time before the word: a line that is not read would open the seat again without a word.
function layoffLines(dir) {
  let text = '';
  try {
    text = fs.readFileSync(path.join(dir, 'layoffs.md'), 'utf8').slice(0, 65536);
  } catch {}
  const off = new Map();
  for (const line of text.split('\n')) {
    const m = /^[\s>*+`_-]*([a-z0-9-]{1,40})[\s*`_]*:(.*)$/i.exec(line);
    const word = m && /(?<![\w-])(laid[\s-]*off|back)(?![\w-])/i.exec(m[2]);
    if (!word) continue;
    const key = m[1].toLowerCase();
    const name = TEAMMATES.includes(key) ? TEAM_NAME[key] : nameRole(key) && key;
    if (!name) continue;
    if (/^back$/i.test(word[1])) off.delete(name);
    else off.set(name, m[2]);
  }
  return off;
}
// Removed in 0.33.0: typed with a space from habit, each would start a task of that name.
const REMOVED = ['brief', 'report', 'layoff', 'rehire', 'pm', 'adopt'];
const COMMANDS = [...ROLES, 'crew', 'standup', 'cleanup', 'doctor', 'continue', 'status', 'onboard', 'pause', 'teleport', 'estimation', 'restart', 'new-task', 'migrate', 'handoff', 'visualize', 'tasks'];

function parseRoleCommand(prompt) {
  const m = /^\/crew:([a-z-]+)(?=\s|$)([\s\S]*)$/.exec(String(prompt));
  if (!m || !ROLES.includes(m[1])) return null;
  // The whole remainder must be one task name: the skill receives all of it as its argument.
  const rest = m[2].trim();
  return { role: m[1], task: TASK_RE.test(rest) ? rest : null };
}

// /crew <task>, or its namespaced form. The role commands (/crew:<role>) are not this.
function parseTeamCommand(prompt) {
  const m = /^\/crew(?::crew)?(?=\s|$)([\s\S]*)$/.exec(String(prompt));
  if (!m) return null;
  const rest = m[1].trim();
  if (TASK_RE.test(rest)) return { task: rest };
  // A request typed after /crew, not a name: the task is named from it, and the request is the user's first message.
  const named = rest ? nameFrom(rest) : null;
  return named ? { task: named, request: true } : { task: null };
}

const STOP = new Set('a an and are as at be but by can do does for from have help how i if in into is it its make me must my need of on or our please so that the their them then this to up us use we what when which will with you your'.split(' '));
// A task name from a request: a phrase it quotes (`Goldfish Bowl`, "...") first, else its first words that say something.
// Accents are dropped (Vietnamese: "tối ưu" is toi-uu). A request with no usable word is still a request: "task".
function nameFrom(text) {
  const plain = text.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/gi, 'd').toLowerCase();
  const quoted = /[`"“]([^`"”\n]{2,40})[`"”]/.exec(plain);
  const pick = (from, all) => from.split(/[^a-z0-9]+/).filter((w) => w && (all || (w.length > 2 && !STOP.has(w)))).slice(0, 4).join('-').slice(0, 40).replace(/-+$/, '');
  const name = (quoted && pick(quoted[1], true)) || pick(plain) || pick(plain, true);
  return TASK_RE.test(name) ? name : 'task';
}

// Which teammate a hook call belongs to, if any. In its own pane a teammate has its own
// session id and the agent type of its definition. In-process it carries the lead's
// session id, an agent id and its name as the type: it must never pass as the lead.
function teamRole(input, state) {
  const type = input.agent_type;
  if (!input.agent_id && (type === 'crew:engineer' || type === 'crew:qa')) return type.slice('crew:'.length);
  if (input.agent_id && state && state.mode === 'team') return nameRole(type);
  return null;
}

// A teammate's own name, where the hook can know it: in-process. In its own pane it cannot.
const mateName = (input, state) => (input.agent_id && teamRole(input, state) ? input.agent_type : null);

// The names on the lead's team, from Claude Code's own team file. No file: no team yet.
// A teammate that died without shutting down stays listed until the lead stops it.
function teamMembers(sessionId, env) {
  try {
    const dir = env.CLAUDE_CONFIG_DIR || path.join(os.homedir(), '.claude');
    const file = path.join(dir, 'teams', `session-${sessionId.slice(0, 8)}`, 'config.json');
    return JSON.parse(fs.readFileSync(file, 'utf8')).members.map((m) => m && m.name);
  } catch {
    return [];
  }
}

// The teammates a task's plan staffs. The first engineer and QA are on every team; another one only
// when a line of plan.md names it: "Engineer: engineer-ben" in a part or a plan change, "QA: qa-tess".
// The team file is gone after a resume, so the plan is the only record of the team.
function staffed(dir) {
  let plan = '';
  try {
    plan = fs.readFileSync(path.join(dir, 'plan.md'), 'utf8');
  } catch {}
  const named = new Set([TEAM_NAME.engineer, TEAM_NAME.qa]);
  for (const [, label, name] of plan.matchAll(/^(Engineer|QA):[ \t]*([a-z]+(?:-[a-z0-9]+)?)(?![\w-])/gm)) {
    if (nameRole(name) === (label === 'QA' ? 'qa' : 'engineer')) named.add(name);
  }
  return TEAM_ORDER.filter((name) => named.has(name));
}

// A cwd is echoed into the restored text, so it must be one bounded line.
function safeCwd(cwd) {
  return typeof cwd === 'string' && cwd.length <= 1024 && !/[\x00-\x1f\x7f]/.test(cwd) ? cwd : '';
}

function statePath(sessionId, env) {
  if (typeof sessionId !== 'string' || !SESSION_RE.test(sessionId)) return null;
  const dir = env.CLAUDE_CONFIG_DIR || path.join(os.homedir(), '.claude');
  return path.join(dir, 'crew-roles', `${sessionId}.json`);
}

// The old home: where every task's files lived before 0.22.0, and where a task still goes
// when the repo's own .crew cannot be used. CREW_HOME overrides the default.
function crewHome(env) {
  // resolve: a slash at the end must not make it another place.
  return env.CREW_HOME ? path.resolve(env.CREW_HOME) : path.join(os.homedir(), '.crew');
}

// The repo a folder belongs to. For a linked worktree this is the main checkout, so
// sessions in different worktrees of one repo share the same task folder.
// Asked once per process: on a busy machine each git call can take seconds, and the hook has a time limit (hooks.json).
const roots = new Map();
function repoRoot(cwd) {
  if (!roots.has(cwd)) roots.set(cwd, findRoot(cwd));
  return roots.get(cwd);
}
function findRoot(cwd) {
  const git = (...args) =>
    execFileSync('git', ['-C', cwd, 'rev-parse', ...args], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], timeout: 8000 }).trim();
  try {
    const common = git('--path-format=absolute', '--git-common-dir');
    if (path.basename(common) === '.git') return path.dirname(common);
  } catch {}
  try {
    return git('--show-toplevel');
  } catch {}
  try {
    return fs.realpathSync(cwd);
  } catch {
    return cwd;
  }
}

// ~/.crew/<repo folder name>-<6 hex of its path>/<task>
function oldTaskDir(repo, task, env) {
  const name = path.basename(repo).replace(/[^A-Za-z0-9._-]/g, '_') || 'repo';
  const key = `${name}-${crypto.createHash('sha1').update(repo).digest('hex').slice(0, 6)}`;
  return path.join(crewHome(env), key, task);
}

// A .crew that is a link came with the repo and could point anywhere; the home folder's .crew is the old home.
function inRepo(repo, env) {
  const crew = path.join(repo, '.crew');
  // A folder that is gone (a removed worktree) is not made again.
  if (!fs.existsSync(repo)) return null;
  try {
    if (fs.lstatSync(crew).isSymbolicLink()) return null;
  } catch {}
  return crew === crewHome(env) || repo === real(os.homedir()) ? null : crew;
}

// The folders that can hold a repo's tasks. The old home first: a task found in both is the old one.
function taskHomes(cwd, env, repo = repoRoot(cwd)) {
  return [path.dirname(oldTaskDir(repo, 'x', env)), inRepo(repo, env)].filter(Boolean);
}

// <repo>/.crew/<task>. A task that already has a folder in the old home keeps it, so no task is in two places.
function taskDir(cwd, task, env, repo = repoRoot(cwd)) {
  const old = oldTaskDir(repo, task, env);
  const crew = inRepo(repo, env);
  return crew && !fs.existsSync(old) ? path.join(crew, task) : old;
}

// Creates a task's folder. In the repo, .crew ignores itself, so git never sees the task files.
// Returns the folder, `fresh` when this call made it, and `moved` when a new task could not be put in the repo.
// The other folder of the same task name, when both places have one: taskDir picked `dir`, this one is unused.
function twinOf(dir, cwd, env, repo = repoRoot(cwd)) {
  return (
    taskHomes(cwd, env, repo)
      .map((home) => path.join(home, path.basename(dir)))
      .find((other) => {
        try {
          return other !== dir && fs.lstatSync(other).isDirectory();
        } catch {
          return false;
        }
      }) || null
  );
}

// The repo's .crew, made if missing, with the ignore file that keeps git from seeing the task files.
// Throws when it cannot be had.
function crewIgnore(crew) {
  fs.mkdirSync(crew, { recursive: true });
  if (fs.lstatSync(crew).isSymbolicLink()) throw new Error('a link is no place for task folders');
  const ignore = path.join(crew, '.gitignore');
  try {
    // wx: never over a file that is there, and never through a link.
    fs.writeFileSync(ignore, '*\n', { flag: 'wx' });
  } catch (e) {
    if (e.code !== 'EEXIST' || fs.lstatSync(ignore).isSymbolicLink()) throw e;
  }
}

function makeTaskDir(repo, task, env) {
  const old = oldTaskDir(repo, task, env);
  const dir = taskDir(repo, task, env, repo);
  if (dir !== old) {
    try {
      const fresh = !fs.existsSync(dir);
      fs.mkdirSync(dir, { recursive: true });
      if (fs.lstatSync(dir).isSymbolicLink()) throw new Error('a link is no task folder');
      crewIgnore(path.dirname(dir));
      return { dir, fresh };
    } catch {}
  }
  const moved = !fs.existsSync(old);
  fs.mkdirSync(old, { recursive: true });
  // For the human: which repo this folder of tasks belongs to.
  fs.writeFileSync(path.join(path.dirname(old), 'repo.txt'), `${repo}\n`);
  return { dir: old, moved, fresh: moved };
}

// <task folder>/idle/<name>, the folder made if missing. A link in the way came with the repo:
// it is removed (the link, never what it points at), so nothing is written through it.
function idleFile(dir, name) {
  const unlink = (p) => {
    try {
      if (fs.lstatSync(p).isSymbolicLink()) fs.rmSync(p);
    } catch {}
  };
  const idle = path.join(dir, 'idle');
  unlink(idle);
  fs.mkdirSync(idle, { recursive: true });
  unlink(path.join(idle, name));
  return path.join(idle, name);
}

function readText(...parts) {
  try {
    return fs.readFileSync(path.join(__dirname, '..', ...parts), 'utf8');
  } catch {
    return '';
  }
}

function output(event, context) {
  return JSON.stringify({ hookSpecificOutput: { hookEventName: event, additionalContext: context } });
}

const unnamedIn = (dir) => fs.existsSync(path.join(dir, 'idle', 'unnamed'));
// Opened with no text at all (/crew:new-task): the lead asks what the task is.
const silentIn = (dir) => {
  try {
    return fs.readFileSync(path.join(dir, 'idle', 'unnamed'), 'utf8').trim() === 'silent';
  } catch {
    return false;
  }
};

// A stored state is re-validated on every read: its role becomes part of a path.
function readState(sessionId, env) {
  const file = statePath(sessionId, env);
  if (!file) return null;
  let state;
  try {
    state = JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch {
    return null;
  }
  if (!state || typeof state !== 'object') return null;
  const { task } = state;
  // Before 0.20.0 the lead's role was stored under its old name.
  const role = state.role === OLD_LEAD ? 'lead' : state.role;
  if (!ROLES.includes(role) || typeof task !== 'string' || !TASK_RE.test(task)) return null;
  const cwd = safeCwd(state.cwd);
  // The stored folder is believed only as <a folder>/.crew/<task> or inside the old home; otherwise it is
  // worked out again. Not by the environment alone: a teammate's hook and the status bar have another one.
  const stored = typeof state.dir === 'string' ? path.resolve(state.dir) : '';
  const dir =
    path.basename(stored) === task &&
    safeCwd(stored) &&
    (path.basename(path.dirname(stored)) === '.crew' || stored.startsWith(crewHome(env) + path.sep))
      ? stored
      : taskDir(cwd || process.cwd(), task, env);
  // Only a lead can be the lead of a team.
  // `made`: this session's role command created the task folder, so the folder did not come with a repo.
  // `ask`: its role command carried the question about a folder that came with the repo (repeated after a compaction).
  const made = { ...(state.made === true ? { made: true } : {}), ...(state.ask === true ? { ask: true } : {}) };
  // `adopt`: this lead took the task over from sessions that worked without crew (/crew:onboard).
  const adopt = state.adopt === true ? { adopt: true } : {};
  // `unnamed`: the task was opened from a request and runs under a working name until the user confirms one (name.js).
  // The mark is in the task folder, so whichever session leads the task next still has to ask.
  // `retitle`: name.js renamed the task; the next prompt gives the session its new title.
  const naming = { ...(unnamedIn(dir) ? { unnamed: true } : {}), ...(state.retitle === true ? { retitle: true } : {}) };
  return state.mode === 'team' && role === 'lead' ? { role, task, cwd, dir, mode: 'team', ...adopt, ...made, ...naming } : { role, task, cwd, dir, ...made };
}

// A session that Claude Code made from another one (a fork, or the copy it makes when the user goes on under another
// account) has a derived-from entry near the top of its transcript. It lists the session that launched the process
// first ("via": "subprocess"), then the session it was made from. Returns the ids of the latter, in order.
function derivedFrom(transcript) {
  let head = '';
  try {
    const fd = fs.openSync(String(transcript), 'r');
    try {
      const buf = Buffer.alloc(65536);
      head = buf.toString('utf8', 0, fs.readSync(fd, buf, 0, buf.length, 0));
    } finally {
      fs.closeSync(fd);
    }
  } catch {
    return [];
  }
  if (!head.includes('"derived-from"')) return [];
  const ids = [];
  for (const line of head.split('\n')) {
    if (!line.includes('"derived-from"')) continue;
    try {
      const entry = JSON.parse(line);
      if (!entry || entry.type !== 'derived-from' || !Array.isArray(entry.sessions)) continue;
      for (const s of entry.sessions) if (s && s.via !== 'subprocess' && typeof s.id === 'string' && SESSION_RE.test(s.id)) ids.push(s.id);
    } catch {}
  }
  return ids;
}

// The role of the session this one was copied or forked from moves here, even while that session still runs: the
// user went on in the copy. The old session keeps a marker (role "moved", which readState does not read as a role),
// so its hooks stop it leading. Its teammates cannot be moved: they take orders only from the lead that spawned them.
function carryRole(input, env) {
  if (input.agent_id || !statePath(input.session_id, env) || readState(input.session_id, env)) return null;
  // A session whose task moved to a copy of it never takes it back: the copy leads. Nor does one that let its task go
  // (/crew:migrate, /crew:restart): it still has the title <task>-lead, which is no claim on the task.
  if (movedTo(input.session_id, env) || leftTask(input.session_id, env)) return null;
  const { running, sessionRecord } = require('./continue.js');
  const own = sessionRecord(input.session_id, env);
  // A fork run by claude -p or the SDK is a one-off: the task stays with the session it came from.
  if (own && typeof own.entrypoint === 'string' && own.entrypoint !== 'cli') return null;
  const origins = derivedFrom(input.transcript_path).filter((id) => id !== input.session_id);
  let from = origins.find((id) => readState(id, env));
  // Nor does a copy of such a session: it is held off the task in the same way.
  const gone = !from && origins.map((id) => leftTask(id, env)).find(Boolean);
  if (gone) {
    fs.writeFileSync(statePath(input.session_id, env), JSON.stringify(gone));
    return null;
  }
  // The copy's transcript is written only after its first prompt; until then it is known by the name it inherited.
  // A session whose transcript is there and names no origin is no copy: it kept the name of a task it gave back
  // (continue.js leave), and would take the task again at its next event.
  const named = !from && own && !fs.existsSync(String(input.transcript_path || '')) && /^(.+)-lead$/.exec(String(own.name || ''));
  const stored = named && TASK_RE.test(named[1]) ? fs.readdirSync(path.dirname(statePath('x', env))).map((f) => f.replace(/\.json$/, '')) : [];
  if (stored.length) {
    const leads = stored
      .filter((id) => id !== input.session_id && SESSION_RE.test(id))
      .filter((id) => {
        const st = readState(id, env);
        return st && st.role === 'lead' && st.task === named[1];
      });
    // Once a session let this very task go, the name says nothing: it may be a copy of that one. The transcript decides, after the first prompt.
    if (leads.length === 1 && !stored.some((id) => (leftTask(id, env) || {}).dir === readState(leads[0], env).dir)) [from] = leads;
  }
  if (!from) return null;
  const wasRunning = running(from, env);
  try {
    // Tool calls sent together each run this: only the first may write, or the next one puts the old session's marker here.
    fs.writeFileSync(statePath(input.session_id, env), fs.readFileSync(statePath(from, env)), { flag: 'wx' });
  } catch {
    return null;
  }
  const state = readState(input.session_id, env);
  if (!state) return null;
  try {
    fs.writeFileSync(statePath(from, env), JSON.stringify({ role: 'moved', task: state.task, cwd: state.cwd, dir: state.dir, to: input.session_id }));
  } catch {}
  return { ...state, from, wasRunning };
}

// A session's stored record as it is, also one that is no role (a mark), or null.
function rawRecord(sessionId, env) {
  try {
    const rec = JSON.parse(fs.readFileSync(statePath(sessionId, env), 'utf8'));
    return rec && typeof rec === 'object' && TASK_RE.test(String(rec.task)) ? rec : null;
  } catch {
    return null;
  }
}

// A session whose task moved to a copy of it: { task, dir, to } from its marker record, or null.
function movedTo(sessionId, env) {
  const rec = rawRecord(sessionId, env);
  return rec && rec.role === 'moved' && SESSION_RE.test(String(rec.to)) ? { task: rec.task, dir: String(rec.dir || ''), to: rec.to } : null;
}

// A session that let its task go: /crew:restart released it, or it changed tool (handover.js), handed over by its lead or
// taken by the other tool. { role, task, cwd, dir }, or null.
function leftTask(sessionId, env) {
  const rec = rawRecord(sessionId, env);
  return rec && ['migrated', 'restarted'].includes(rec.role) ? { role: rec.role, task: rec.task, cwd: rec.cwd, dir: String(rec.dir || '') } : null;
}
// The command that takes such a task up again; '' when its folder is in neither tool's store any more.
const wayBack = ({ task, dir }) =>
  fs.existsSync(dir) ? `/crew:continue ${task}` : fs.existsSync(path.join(path.dirname(path.dirname(dir)), '.crew-codex', task)) ? `/crew:migrate ${task}` : '';

// Before this session's record goes on to the task in dir. Its mark for a task it let go vouches for that folder:
// it is kept beside the record, or, for the same folder, passed on. Returns whether this session vouches for dir by it.
function keepMark(sessionId, dir, env) {
  const rec = rawRecord(sessionId, env);
  if (!leftTask(sessionId, env) || rec.made !== true) return false;
  if (rec.dir !== dir) fs.writeFileSync(statePath(sessionId, env).replace(/\.json$/, `.${rec.role}.${rec.task}.json`), JSON.stringify(rec));
  return rec.dir === dir;
}

// What the old session is told, on its prompts and on each lead action it tries.
function movedNote({ role, task, to, dir }) {
  if (!to) {
    const back = wayBack({ task, dir });
    return (
      `CREW: task ${task} left this session: ${role === 'restarted' ? '/crew:restart released it to a new session' : 'it was handed over, or taken over in Codex'}. ` +
      `This session has no role on it any more. Spawn no engineer or QA for it, send its team nothing and write nothing in ${dir}. ` +
      (back ? `If the user wants it back here: ${back}.` : 'Its folder is gone.')
    );
  }
  return (
    `Task ${task} moved to session ${to}, a copy of this one. Stop your teammates now, each with TaskStop (task_id its name), ` +
    `spawn nobody, send them nothing and write nothing in the task folder. Then tell the user to close this terminal: the copy leads the task.`
  );
}

// A lead session open in two processes (claude --resume while it still runs): the newer one is told, once, that the
// older one holds the team, and how to bring the team over. deps.pid: this hook's claude process.
function twinNote(input, env, deps = {}) {
  const state = readState(input.session_id, env);
  if (!state || state.role !== 'lead' || state.mode !== 'team' || input.agent_id) return '';
  const { sessionProcs, ancestors, runningOf } = require('./continue.js');
  const procs = sessionProcs(input.session_id, env);
  // The hook's claude process: its parent, or further up when a shell sits between.
  const mine = deps.pid ? [deps.pid] : ancestors();
  const me = procs.find((p) => mine.includes(Number(p.pid)));
  if (!me) return '';
  const own = Number(me.pid);
  // The older process holds the team; with no start time on record, the one whose teammates' tmux server runs.
  const swarm = deps.swarm || ((pid) => {
    try {
      require('node:child_process').execFileSync('tmux', ['-L', `claude-swarm-${pid}`, 'has-session'], { stdio: 'ignore', timeout: 2000 });
      return true;
    } catch {
      return false;
    }
  });
  // Only the other records are looked at (a record whose number went to another program is none of this session's):
  // a lead in one process has none, and ps is not asked.
  const older = runningOf(procs.filter((p) => Number(p.pid) !== own), deps).find((p) => {
    const a = Number(p.startedAt);
    const b = Number(me.startedAt);
    return a > 0 && b > 0 ? a < b : swarm(Number(p.pid));
  });
  if (!older) return '';
  const mark = path.join(deps.tmp || os.tmpdir(), `crew-twin-${own}-${older.pid}`);
  if (fs.existsSync(mark)) return '';
  try {
    fs.writeFileSync(mark, '');
  } catch {}
  return (
    `TWIN: this session is open in two processes. The older one, pid ${older.pid}, holds the team: its engineer and QA take ` +
    `orders only from it, so this process cannot reach them. Ask the user once, with the question tool, whether to bring the ` +
    `team here: that stops the older process and its teammates, and an edit in hand there is cut off. On yes run once: ` +
    `node "${path.join(__dirname, 'continue.js')}" takeover ${input.session_id} ${older.pid}  and spawn each teammate with ` +
    `the requests it prints. On no: do nothing as the lead in this process, and tell the user to close one of the two terminals.`
  );
}

// sessionId is Claude Code's own id for the session, as the hook receives it. Nothing is made up here.
// A team has no sessions.md, so its note leaves that file out.
function folderNote(dir, sessionId, team) {
  return (
    `Task folder: ${dir}\n` +
    `This folder already exists; git does not see it. It holds ${team ? '' : 'sessions.md, '}plan.md, both ` +
    `checklists and qa-report.md for this task. Use this exact path wherever the role text and ` +
    `the rules say "the task folder".\n` +
    `Session id: ${sessionId}\n` +
    `This is Claude Code's own id for this session${team ? '' : ', the one /usage shows on its Status tab'}. It ` +
    `stays the same after resume and compaction.` +
    (team ? '' : ` End your line in sessions.md with exactly: session ${sessionId}`)
  );
}

// What a team lead needs beyond the folder: where the texts are, and both spawn
// requests ready-made, so no name, type or path is built by hand.
// The spawn request of one seat: the Agent call's name, type and prompt, to be used unchanged.
// A first seat that has no checklist yet is pointed at what the session before crew left (/crew:onboard).
// An adopting lead's note is written before that file is, so there the line does not wait for it.
// Until the user chooses, every engineer and QA is spawned with this effort and the model of its definition, whatever the
// lead's session or the machine's settings say. A teammate in its own pane ignores the effort of its definition (seen with
// 2.1.351); the spawn call's own effort and model reach it.
const MATE_EFFORT = 'medium';
// What the Agent tool takes. Codex has its own models (guards.js).
const MATE_MODELS = ['opus', 'sonnet', 'haiku', 'fable'];
const MATE_EFFORTS = ['low', 'medium', 'high', 'xhigh', 'max'];
// The user's choice: plan.md's line "Teammates: ...", above its first "## " heading. null: no such line, so the user was not
// asked yet. Read in the forms a lead writes it in (a list item, bold, any case): one that is overlooked runs the default in silence.
function mateLine(dir) {
  let plan = '';
  try {
    plan = fs.readFileSync(path.join(dir, 'plan.md'), 'utf8');
  } catch {}
  const [, line] = /^[ \t>*+`_-]*Teammates[ \t*`_]*:[ \t*`_]*(.*?)[ \t\r*`_]*$/im.exec(plan.split(/^##\s/m)[0]) || [];
  return line === undefined ? null : line.slice(0, 200);
}
// What one teammate runs on: { model, effort }, each only if chosen; { bad: <the line> } when it cannot be used in this tool.
// "sonnet high", "sonnet", "high" and "default" are for all; "engineer opus high, qa default" per role; a name works too.
// A name beats its role and a role beats an entry for all, whatever the order; what an entry leaves out comes from the weaker one.
function mateChoice(dir, name, { known, efforts } = { known: (model) => MATE_MODELS.includes(model), efforts: MATE_EFFORTS }) {
  const line = mateLine(dir);
  if (line === null) return {};
  const parts = [{}, {}, {}];
  for (const entry of line.toLowerCase().split(',')) {
    const words = entry.trim().split(/\s+/);
    const who = words.length > 1 && (TEAMMATES.includes(words[0]) || nameRole(words[0])) ? words.shift() : '';
    const plain = words[0] === 'default' && words.shift();
    const effort = efforts.includes(words[words.length - 1]) ? words.pop() : undefined;
    const model = words.shift();
    if (words.length || !(plain || model || effort) || (model !== undefined && (plain || !known(model)))) return { bad: line };
    const rank = who === name ? 2 : who === nameRole(name) ? 1 : who ? -1 : 0;
    if (rank >= 0) Object.assign(parts[rank], plain ? { model: undefined, effort: undefined } : {}, model ? { model } : {}, effort ? { effort } : {});
  }
  return Object.assign({}, ...parts);
}
const badMates = (dir, bad) =>
  `The line "Teammates: ${bad}" in ${path.join(dir, 'plan.md')} cannot be used here. It is the user's choice for the engineers and QA: ` +
  `"Teammates: sonnet high", "Teammates: engineer opus high, qa sonnet medium", an effort alone ("Teammates: high"), or "Teammates: default". ` +
  `Models: ${MATE_MODELS.join(', ')}. Effort: ${MATE_EFFORTS.join(', ')}. Correct the line if you know their choice; if not, ask them once with AskUserQuestion.`;
// An extra engineer onboarded onto a running team (/crew:onboard again) is pointed at its own before-crew-<name>.md.
function spawnRequest({ task, dir, adopt = false, extra = false }, name) {
  const role = nameRole(name);
  const first = name === TEAM_NAME[role];
  const before = path.join(dir, `before-crew-${first ? role : name}.md`);
  const started = isFile(path.join(dir, first ? (role === 'qa' ? 'test-checklist.md' : 'impl-checklist.md') : `impl-checklist-${name}.md`));
  const pointed = !started && (first ? adopt === true || isFile(before) : role === 'engineer' && (extra || isFile(before)));
  const { model, effort = MATE_EFFORT } = mateChoice(dir, name);
  return (
    `${fileKey(name)}: name "${name}", subagent_type "crew:${role}",${model ? ` model "${model}",` : ''} effort "${effort}", prompt:\n` +
    `  You are the ${role === 'qa' ? 'QA' : 'engineer'} on crew task ${task}.\n` +
    `  Name on the team: ${name}\n` +
    `  Task folder: ${dir}\n` +
    `  Rules: ${pluginFile('RULES.md')}\n` +
    `  Role text: ${pluginFile('skills', role, 'SKILL.md')} ($ARGUMENTS in it means ${task})\n` +
    (pointed ? `  Before crew: ${before} (if this file exists, the session that did this work before crew left it: read it before you write your checklist)\n` : '') +
    `  Read both, then idle/brief-${fileKey(name)}.md in the task folder. Do your next step.`
  );
}

// An adopted task that nobody has started under crew: the old sessions may still be open in the checkout.
// The approval does not end that, and a compaction takes the skill's steps away, so every note that carries
// the spawn requests carries the hold.
const adoptOpen = (dir, adopt) =>
  (adopt === true || TEAMMATES.some((role) => isFile(path.join(dir, `before-crew-${role}.md`)))) &&
  !isFile(path.join(dir, 'impl-checklist.md')) &&
  !isFile(path.join(dir, 'test-checklist.md'));

// Its plan may be the draft of a session without crew (/crew:handoff): the requirements are in it, the lead's plan is not.
// The plan says so itself, until the lead has completed it.
const draftLine = (dir) =>
  !approvedIn(dir) && /^(Draft|TODO):/m.test(require('./continue.js').read(dir, 'plan.md') || '')
    ? `DRAFT PLAN: plan.md is not complete: it has a "Draft:" or "TODO:" line. Read it with the other files of the task, go through it with the user, ask what is open, ` +
      `complete it as the rules say (its "Goal:" line and "Done when" items too) and take those lines out, before you ask for the start.`
    : '';

// Extra engineers onboarded onto a running team whose handover is written and who have not started.
const pendingExtras = (dir) =>
  SEATS.engineer.slice(1).filter((n) => isFile(path.join(dir, `before-crew-${n}.md`)) && !isFile(path.join(dir, `impl-checklist-${n}.md`)));

function teamBlock(seat) {
  // A compaction takes the onboard note away: an onboarded extra keeps its own request and its hold here.
  const extras = pendingExtras(seat.dir).filter((n) => staffed(seat.dir).includes(n));
  return (
    teamRequests(seat) +
    (adoptOpen(seat.dir, seat.adopt) ? "\nONBOARDED TASK: spawn nobody until the user has said that the old sessions' terminals are closed." : '') +
    extras
      .map((n) => `\nONBOARDED ${n}: spawn it only after the user has said that the terminal of the session that handed over is closed, with this request:\n${spawnRequest(seat, n)}`)
      .join('')
  );
}

const shq = (v) => `'${String(v).replace(/'/g, `'\\''`)}'`;
const nameCmd = (dir, sessionId) => `node ${shq(path.join(__dirname, 'name.js'))} ${shq(dir)} ${shq(sessionId)} '<name>'`;
// /crew:new-task is for the lead of a team whose task is closed. Anything else is refused, and the reason given.
function newTaskRefusal(held, members) {
  const stay = 'Do nothing, and do not act on the skill text that was just loaded.';
  if (!held) return `this session holds no crew role, so there is no task to follow. ${stay} Tell the user: /crew <task, or the request> starts a task here.`;
  if (held.role !== 'lead') return `this session holds the ${held.role} role on task ${held.task}. Only the lead opens a new task. ${stay} Tell the user to type it in the lead's terminal.`;
  if (held.mode !== 'team') {
    return `task ${held.task} runs in three terminals, and /crew:new-task is for a team (/crew). ${stay} Tell the user: /clear in each terminal, then the role commands with the new task's name.`;
  }
  if (!fs.existsSync(held.dir)) {
    return `the folder of task ${held.task} is gone (${held.dir}), so the plugin cannot see that it is closed. ${stay} Tell the user: /clear, then /crew <task, or the request>.`;
  }
  if (require('./pause.js').pausedIn(held.dir)) return `task ${held.task} is paused. ${stay} Tell the user: /crew:continue ends the pause; a new task follows a closed one.`;
  const st = require('./continue.js').stage(held.dir);
  // The team file belongs to the session, not to the task: whoever is still on it would pass as the new task's team.
  if (st.closed && members.length) {
    return (
      `task ${held.task} is closed, but ${members.join(', ')} ${members.length > 1 ? 'are' : 'is'} still on the team. Stop each one now (TaskStop, its name as ` +
      `task_id). Open no new task and do not act on the skill text that was just loaded. Then tell the user to type /crew:new-task again.`
    );
  }
  if (st.closed) return '';
  if (st.passed) {
    return (
      `QA passed task ${held.task}, but you have not closed it. Close it now ("Close", in the rules): check the diff against plan.md, write ` +
      `${path.join(held.dir, 'done.md')}, stop every teammate and give the closing report. Open no new task and do not act on the skill text ` +
      `that was just loaded. Then tell the user to type /crew:new-task again.`
    );
  }
  return (
    `task ${held.task} is not finished, and a new task follows a closed one, so that no work is left behind unseen. ${stay} Tell the user where ` +
    `${held.task} stands, and that /crew:new-task works once it is closed; a task that has nothing to do with this one starts in a new terminal with /crew.`
  );
}

// What the lead keeps and what it leaves when it opens the next task in the same session.
function newTaskLine(old, task, later) {
  return (
    `\nCREW NEW TASK: task ${old.task} is closed and stays as it is (${old.dir}): read it when it helps, never write to it. This session ` +
    `now leads task ${task}, in the same conversation. What you learned here (the code, the user's decisions and preferences) is background. ` +
    `The old plan, its approvals and its checklists are not: the new task gets its own requirements, its own plan.md ("Start: not approved" ` +
    `first) and its own start approval from the user. The rules and your role text are the same files: read them again only if you no longer have them.` +
    ` Tell the user in one line that ${old.task} is closed and ${task} is open, then begin with the requirements.` +
    (later.length ? ` The Later list of ${old.task} came along as later.md in the new folder (${goal.count(later)}): take out the ones this task does.` : '')
  );
}

// For the lead of a task opened from a request: the name is a working one until the user confirms it, before the start.
function nameLine({ task, dir }, sessionId, said = true) {
  return (
    `\nTASK NAME: the user typed ${said ? 'a request after /crew' : 'no name'}, not a task name, so the task runs under a working name, ${task}, until the user ` +
    `confirms one. Wherever the skill text says $ARGUMENTS or the task's name, read ${task}. Tell the user so in one line. ` +
    `${said ? `The text after the command is the user's first request` : `The user gave no request with the command: ask what the task is, unless this conversation already says`}: ` +
    `lead it as the rules say, starting with the requirements and the plan. When the requirements are ` +
    `clear and the plan is ready, and before you ask for the start: ask the user for the task's name with AskUserQuestion, giving two or ` +
    `three short names (lower-case words joined by dashes) that say what the final plan delivers, the one you recommend first; they can ` +
    `type their own. A name is one word of letters, digits, dot, dash and underscore: if their answer is anything else, ask again. ` +
    `Then run once with the Bash tool (out of plan mode), <name> being their answer, inside the quotes:\n` +
    `  ${nameCmd(dir, sessionId)}\n` +
    `It renames the task and its folder and prints the new folder and spawn requests: work from those from then on, and only then ask ` +
    `for the start. The plugin refuses every spawn while the name is not confirmed.`
  );
}

function teamRequests({ task, dir, adopt = false }) {
  const request = (role) => spawnRequest({ task, dir, adopt }, TEAM_NAME[role]);
  const { bad } = mateChoice(dir, TEAM_NAME.engineer);
  return (
    `CREW TEAM MODE. This session is the lead of task ${task} and of its ` +
    `agent team: your address is "team-lead". The engineer and QA are teammates you spawn yourself, ` +
    `addressed as "${TEAM_NAME.engineer}" and "${TEAM_NAME.qa}". There is no sessions.md and no Joining.\n` +
    `Rules: ${pluginFile('RULES.md')} (read it first; its "Team mode" section wins where the role text or another section differs)\n` +
    `Your role text: ${pluginFile('skills', 'lead', 'SKILL.md')} ($ARGUMENTS in it means ${task})\n` +
    `Spawn nobody until the plugin wrote "Start: approved by the user" as the first line of ${path.join(dir, 'plan.md')} and this ` +
    `session is out of plan mode. Then spawn each role once with the Agent tool, exactly as given (a "Teammates:" line written later decides model and effort):\n` +
    TEAMMATES.map(request).join('\n') +
    `\nAnother teammate (${OTHER_SEATS.join(', ')}), only when plan.md names it: the same request ` +
    `under its name, with that name in the line: Name on the team: <name>` +
    (bad === undefined ? '' : `\nTEAMMATES: ${badMates(dir, bad)} No spawn passes before that.`)
  );
}

// How the engineer and QA will be seen, for a lead that did not start inside tmux (inside
// tmux, and in iTerm2, Claude Code opens the panes itself). In cmux the plugin opens the
// split after the spawn (panes.js); elsewhere the user is told how to get panes.
function panesLine(task, env) {
  if (env.TMUX || env.TERM_PROGRAM === 'iTerm.app') return '';
  if (require('./panes.js').cmuxKind(env)) {
    return (
      `\nPANES: this terminal is cmux and the session is not inside tmux. With teammateMode "tmux" (in the ` +
      `settings, or claude --teammate-mode tmux) the plugin opens a split next to this pane that shows the ` +
      `engineer and QA as soon as they are spawned. With another mode they run inside this terminal, and ` +
      `Down shows them (Up/Down to select, Enter to open). Tell the user this once, in one line.`
    );
  }
  return (
    `\nPANES: this session is not inside tmux, so the engineer and QA get no panes in this window. Tell ` +
    `the user once, in two lines. For panes: quit, run tmux new -As crew, then inside it ` +
    `claude --resume ${task}-lead. Otherwise they run inside this terminal (press Down), or ` +
    `with teammateMode "tmux" in a tmux session whose attach command follows the spawn.`
  );
}

// What the lead is told with every message the user types: the drift into doing the
// work starts at a direct request ("build it", "fix this line"), long after the role text.
// --- Requirements: the lead of a team works a new task out with the user through superpowers:brainstorming ---
const BRAINSTORM = 'superpowers:brainstorming';
// Whether this machine has the superpowers plugin: without it there is no skill to ask for.
function hasBrainstorming(env) {
  try {
    const dir = env.CLAUDE_CONFIG_DIR || path.join(os.homedir(), '.claude');
    const plugins = JSON.parse(fs.readFileSync(path.join(dir, 'plugins', 'installed_plugins.json'), 'utf8')).plugins || {};
    return Object.keys(plugins).some((key) => key.startsWith('superpowers@') && [].concat(plugins[key]).length > 0);
  } catch {
    return false;
  }
}
// The marks in the task folder: the lead invoked the skill, or said why it could not.
const brainstormedIn = (dir) => ['brainstormed', 'no-brainstorming-skill'].some((f) => fs.existsSync(path.join(dir, 'idle', f)));
// A new team task with no plan yet. A task taken over from before crew (Onboard) brings its plan with it.
const plansAnew = (state) => Boolean(state && state.role === 'lead' && state.mode === 'team' && !state.adopt && !fs.existsSync(path.join(state.dir, 'plan.md')));
// The skill's invocation is still recorded for the task: it has no plan, or it has the plugin's mark. A plan that
// reached the folder past the write check is held at the start until the skill was invoked (start.js), so that call
// must count though plan.md is there.
const skillCounts = (state) => plansAnew(state) || Boolean(state && state.role === 'lead' && state.mode === 'team' && !state.adopt && fs.existsSync(path.join(state.dir, 'idle', 'aligning')));
// The line for the lead while that holds; '' once the skill was invoked.
// With the skill comes its page: the user sees each confirmation on one (pages.js). `input` is the hook's, for plan mode.
function requirementsLine(state, env, input = {}) {
  if (!plansAnew(state) || brainstormedIn(state.dir)) return '';
  if (hasBrainstorming(env)) {
    const pages = require('./pages.js');
    const none = pages.noPageFile(state.dir);
    const planMode = input.permission_mode === 'plan';
    try {
      // The mark of a task that is worked out under these rules: its start is held by it (start.js).
      fs.writeFileSync(idleFile(state.dir, 'aligning'), '');
      if (planMode) pages.markPlanMode(state.dir);
    } catch {}
    return (
      `REQUIREMENTS: before you say anything else about the task, invoke the skill ${BRAINSTORM} with the Skill tool, and work the task out with the user through it. ` +
      `Read ${rulesFile('requirements')} first: it says how the skill fits crew (the design it ends with is plan.md, nothing is committed, you build and run nothing ` +
      `of the product, and after the user approves the design you ask for the start and invoke no planning or executing skill). ` +
      (planMode
        ? `This session is in plan mode, where you can run nothing: no page for this task, work it out in text. The plugin wrote ${none}. The plugin refuses plan.md until you have invoked the skill.`
        : `At each confirmation the user gets a page, laid out as ${pluginFile('pages', 'align.html')}, together with the question dialog. ` +
          `The plugin refuses plan.md until you have invoked the skill and a page was shown, or ${none} says in one line why there is none.`)
    );
  }
  return (
    `REQUIREMENTS: the superpowers plugin is not installed here, so there is no brainstorming skill. Tell the user once (claude plugin install ` +
    `superpowers@claude-plugins-official gives it), and work the task out with the user yourself, the way ${rulesFile('requirements')} describes.`
  );
}
// PreToolUse on Skill: the lead's own call of the brainstorming skill is recorded. Never a refusal.
function onSkill(input, env) {
  const state = readState(input.session_id, env);
  if (input.agent_id || !skillCounts(state)) return '';
  if (/(^|:)brainstorming$/.test(String((input.tool_input || {}).skill || ''))) fs.writeFileSync(idleFile(state.dir, 'brainstormed'), '');
  return '';
}

const plannerNote = (task) =>
  `CREW: you are the lead of task ${task}. You plan, review and report; you do none of the ` +
  `work, even when the user asks you directly. If this message asks for anything that changes the ` +
  `checkout, a build, a device or a dependency, or that runs the product, its tests, a profiler or a ` +
  `measurement, "just to check" included: do not do it, and do not hand it to a subagent. After the start, sort it by the ` +
  `goal ("The goal" in the rules): needed for it, or a fix, is a plan change (ask first when the scope is open) that you write into plan.md ` +
  `and the engineer does; anything else is a line in later.md, and you say so. Reading code, history and the task ` +
  `files to plan or review is yours.`;

// An adoption keeps the session's memory, so its way on is a resume, never a new session.
const teamsOff = (task, adopt = false) =>
  adopt
    ? `CREW TEAM MODE is not available: agent teams are switched off in this session ` +
      `(CLAUDE_CODE_EXPERIMENTAL_AGENT_TEAMS is not 1). Nothing was stored. Do not take the role, do not act on ` +
      `the skill text that was just loaded, and do not use ordinary subagents instead. Tell the user the way on. ` +
      `For /crew:onboard ${task}: type /crew:doctor, which checks this machine and adds the settings after the user ` +
      `confirms (by hand: "env": { "CLAUDE_CODE_EXPERIMENTAL_AGENT_TEAMS": "1" } and "teammateMode": "auto" in ` +
      `~/.claude/settings.json). Then close this session, start Claude Code again, inside tmux for a pane per role, ` +
      `resume this session (it keeps its memory) and type /crew:onboard ${task} again. No new session and no /clear: ` +
      `the memory of this session is what onboarding keeps.`
    : teamsOffPlain(task);
const teamsOffPlain = (task) =>
  `CREW TEAM MODE is not available: agent teams are switched off in this session ` +
  `(CLAUDE_CODE_EXPERIMENTAL_AGENT_TEAMS is not 1). Nothing was stored. Do not take the role, do not act on ` +
  `the skill text that was just loaded, and do not use ordinary subagents instead. Tell the user the two ` +
  `ways on. For /crew ${task}: type /crew:doctor, which checks this machine and adds the settings ` +
  `after the user confirms (by hand: "env": { "CLAUDE_CODE_EXPERIMENTAL_AGENT_TEAMS": "1" } and ` +
  `"teammateMode": "auto" in ~/.claude/settings.json), then start Claude Code again, inside tmux for a pane ` +
  `per role. Or, with no agent teams, open three terminals and run /crew:lead ${task}, ` +
  `/crew:engineer ${task} and /crew:qa ${task}.`;

// The hook's own answer to a prompt: Claude Code ends the prompt there and shows the text, and no model call is made.
// Seen on 2.1.358: the screen keeps the typed command and says "Operation stopped by hook: <stopReason>", then the text;
// the conversation keeps the command's name and the stopReason, not the text.
// The text goes straight to the user's terminal and holds lines from task files and from teammates: escape sequences and
// other control codes are taken out, line breaks and tabs stay.
const CONTROL = /\x1b\[[0-?]*[ -/]*[@-~]|\x1b\][^\x07\x1b]*(?:\x07|\x1b\\)?|[\x00-\x08\x0b-\x1f\x7f]/g;
const answered = (text) =>
  JSON.stringify({ continue: false, stopReason: 'Answered by the Crew plugin, no model call.', systemMessage: String(text).replace(CONTROL, ''), suppressOutput: true });
const isAnswer = (reply) => {
  try {
    return Boolean(reply) && JSON.parse(reply).continue === false;
  } catch {
    return false;
  }
};

// One line after the note of a crew command: the part of the rules for that moment, by its full path. A role command in
// three terminals is a join; a team's teammates are spawned and join nothing. A session without a role gets none.
// A refusal gets none. Every refusing note says one of these: to do, send or change nothing, that nothing was stored, not to
// take the role, or that the session holds a role already. A wording this misses costs one read, no more.
const REFUSAL = /\b(?:Do|Send|Change) nothing(?! more| else)\b|\bNothing was stored\b|\bDo not take the role\b|already holds the \w+ role/;
function rulesAt(input, env, note = '') {
  const [, cmd] = /^\/crew:([a-z-]+)(?=\s|$)/.exec(String(input.prompt)) || [];
  const state = cmd && !input.agent_type && !REFUSAL.test(note) ? readState(input.session_id, env) : null;
  if (!state) return '';
  const own = state.role === 'lead' && Object.hasOwn(RULES_AT, cmd) ? RULES_AT[cmd] : '';
  const name = ROLES.includes(cmd) ? (state.mode === 'team' || state.role !== cmd ? '' : 'three-terminals') : own;
  return name ? `RULES FOR THIS: ${rulesFile(name)} is the part of the crew rules for this moment. Read it now, unless this session has read it since its last compaction.` : '';
}

// plain: every reply is a note for the model (a copied session's first prompt, whose takeover text must reach it).
function onPrompt(input, env, opts = {}) {
  // /crew:tasks is no role and only reads: every session gets the list, a teammate's pane too, with no model call.
  // A note for a model shares the answer's room with the role text of a copied session.
  if (/^\/crew:tasks(?=\s|$)/.test(String(input.prompt))) {
    const tasks = require('./tasks.js');
    const cwd = safeCwd(input.cwd) || process.cwd();
    const room = Math.max(400, Math.min(6000, opts.room ? opts.room() : 6000));
    return opts.plain ? output('UserPromptSubmit', tasks.note(cwd, env, { limit: room })) : answered(tasks.text(cwd, env));
  }
  const held = readState(input.session_id, env);
  // A teammate's pane takes no crew command: its role came with the spawn.
  const mate = teamRole(input, held);
  if (mate) {
    if (!/^\/crew(?=[:\s]|$)/.test(String(input.prompt))) return '';
    return output(
      'UserPromptSubmit',
      `This pane is the ${mate} teammate of a crew. Crew commands are typed in the ` +
        `lead's pane. Do nothing: take no role, send nothing, write nothing and remove ` +
        `nothing. Tell the user in one line to type the command in the lead's pane.`
    );
  }
  // /crew:cleanup is not a role: it only gets a note saying what exists and how to delete it.
  const clean = /^\/crew:cleanup(?=\s|$)([\s\S]*)$/.exec(String(input.prompt));
  if (clean) {
    const cwd = safeCwd(input.cwd) || process.cwd();
    return output('UserPromptSubmit', require('./cleanup.js').note(cwd, clean[1], input.session_id, env));
  }
  // /crew:doctor is not a role: it only gets a note saying what team mode needs here.
  if (/^\/crew:doctor(?=\s|$)/.test(String(input.prompt))) {
    return output('UserPromptSubmit', require('./doctor.js').note(input.session_id, env));
  }
  // /crew:standup is not a role either: it only gets a note saying whom to ask and with what.
  const stood = /^\/crew:standup(?=\s|$)([\s\S]*)$/.exec(String(input.prompt));
  if (stood) return output('UserPromptSubmit', standupNote(input.session_id, stood[1], env));
  // /crew:status is no role, and costs no model call: the plugin shows the report page and where the task stands.
  const where = /^\/crew:status(?=\s|$)([\s\S]*)$/.exec(String(input.prompt));
  if (where) {
    const status = require('./status.js');
    return opts.plain ? output('UserPromptSubmit', status.note(input.session_id, where[1], env)) : answered(status.shown(input.session_id, where[1], env));
  }
  // /crew:visualize is no role either: it gets the link of the office page.
  const office = /^\/crew:visualize(?=\s|$)([\s\S]*)$/.exec(String(input.prompt));
  if (office) return output('UserPromptSubmit', require('./office.js').note(input.session_id, office[1], env));
  // /crew:pause holds the lead's task: the lead sends the pause notices, the hook holds everyone (pause.js).
  const halt = /^\/crew:pause(?=\s|$)([\s\S]*)$/.exec(String(input.prompt));
  if (halt) return output('UserPromptSubmit', require('./pause.js').pauseNote(input.session_id, halt[1], env));
  // /crew:estimation: the teammates estimate their open cards, the plugin measures their pace and lays it out (estimate.js).
  const guess = /^\/crew:estimation(?=\s|$)([\s\S]*)$/.exec(String(input.prompt));
  if (guess) return output('UserPromptSubmit', require('./estimate.js').estimationNote(input.session_id, guess[1], env));
  // /crew:teleport [host] [path]: the pause, then the lead runs teleport.js, which moves the task to that host.
  const away = /^\/crew:teleport(?=\s|$)([\s\S]*)$/.exec(String(input.prompt));
  if (away) return output('UserPromptSubmit', require('./teleport.js').teleportNote(input.session_id, away[1], env));
  // /crew:restart: the pause, the teammates stopped, then restart.js relaunches this lead (tmux) or says how.
  const again2 = /^\/crew:restart(?=\s|$)([\s\S]*)$/.exec(String(input.prompt));
  if (again2) return output('UserPromptSubmit', require('./restart.js').restartNote(input.session_id, again2[1], env));
  // /crew:new-task [name or request]: the lead of a closed team task opens the next one in this session, context kept.
  const next = /^\/crew:new-task(?=\s|$)([\s\S]*)$/.exec(String(input.prompt));
  if (next) {
    const no = newTaskRefusal(held, teamMembers(input.session_id, env).filter((n) => nameRole(n) || TEAMMATES.includes(n)));
    if (no) return output('UserPromptSubmit', `CREW NEW TASK: ${no}`);
  }
  // /crew:continue takes the lead's role as a team lead, on a task that is already stored.
  const again = /^\/crew:continue(?=\s|$)([\s\S]*)$/.exec(String(input.prompt));
  // Typed by the lead that holds a paused task: the pause ends, and this session goes on leading.
  if (again && held && held.role === 'lead' && [held.task, ''].includes(again[1].trim()) && require('./pause.js').pausedIn(held.dir)) {
    // Teleported away from here: it goes on there only.
    const gone = require('./continue.js').teleportedNote(held.task, held.dir);
    if (gone) return output('UserPromptSubmit', gone);
    // Taken up from a folder not made here, and the user has not said it is theirs: the pause stays until they do.
    if (held.ask) {
      return output(
        'UserPromptSubmit',
        require('./pause.js').takeover(
          `CREW CONTINUE: task ${held.task} stays paused. ASK FIRST: its folder was not made by a crew session on this machine, and the user has not ` +
            `yet said whether its plan and approvals are theirs. Ask now, once. On a no, change nothing and spawn nobody.`,
          held.dir,
          input.session_id
        )
      );
    }
    // A resumed team lead has no team left: the pause ends, and the usual continue below spawns who is missing.
    const goOn = require('./pause.js').resumeNote(held, input.session_id, env);
    if (goOn) return output('UserPromptSubmit', goOn);
  }
  // /crew:migrate: the lead hands its task over to Codex, or a session with no role takes one over from there (handover.js).
  // Then this session goes on with it the way /crew:continue does. /crew:handoff: the lead, or a session with no role, writes
  // down what the next team needs and lets go.
  const moving = /^\/crew:(migrate|handoff)(?=\s|$)([\s\S]*)$/.exec(String(input.prompt));
  const came = moving && require('./handover.js').claudeNote(moving[1], held, moving[2], input, env);
  if (came && came.note) return output('UserPromptSubmit', came.note);
  const resumed = came || (again && require('./continue.js').resolve(safeCwd(input.cwd) || process.cwd(), again[1], input.session_id, held, env));
  if (resumed && !resumed.task) return output('UserPromptSubmit', resumed.note);
  // /crew:onboard is /crew <task> for a task that plain sessions already work on: the same role, one more block.
  const adopting = !resumed && /^\/crew:onboard(?=\s|$)([\s\S]*)$/.exec(String(input.prompt));
  const team = resumed
    ? { task: resumed.task }
    : adopting
      ? { task: TASK_RE.test(adopting[1].trim()) ? adopting[1].trim() : null, adopt: true }
      : next
        ? // Named like /crew: a name, a request, or nothing (the working name "task", and the lead asks what it is).
          next[1].trim()
          ? { ...parseTeamCommand(`/crew ${next[1]}`), next: true }
          : { task: 'task', request: true, next: true, silent: true }
        : parseTeamCommand(input.prompt);
  const cmd = team ? { role: 'lead', task: team.task, mode: 'team', ...(team.adopt ? { adopt: true } : {}) } : parseRoleCommand(input.prompt);
  // A name made from a request never lands on a task that exists: -2, -3, ... (and never on a command's name).
  if (team && team.request) {
    const repoHere = repoRoot(safeCwd(input.cwd) || process.cwd());
    const base = COMMANDS.includes(cmd.task) || REMOVED.includes(cmd.task) ? `${cmd.task}-task` : cmd.task;
    let n = 1;
    cmd.task = base;
    while (fs.existsSync(taskDir(repoHere, cmd.task, env, repoHere)) && n < 50) cmd.task = `${base}-${++n}`;
  }
  if (!cmd) {
    // Not a crew command. What the user types to a lead carries the planner reminder;
    // a slash command, a teammate's message or a background task's result is no request from the user.
    const typed = !input.agent_id && !/^\s*\/|<teammate-message|^\s*<task-notification/.test(String(input.prompt));
    // QA passed and the lead has not closed: every turn of the lead's says so, until done.md is written.
    const close = held && held.role === 'lead' && !input.agent_id ? closeNote(held) : '';
    // The user can start the skill themselves: that is the lead's invocation too.
    if (!input.agent_id && skillCounts(held) && /^\s*\/(superpowers:)?brainstorming(?=\s|$)/.test(String(input.prompt))) fs.writeFileSync(idleFile(held.dir, 'brainstormed'), '');
    const lead = held && held.role === 'lead' && typed;
    const note = [lead ? plannerNote(held.task) : '', lead ? requirementsLine(held, env, input) : '', lead ? goal.focusLine(held.dir) : '', close].filter(Boolean).join('\n');
    return note ? output('UserPromptSubmit', note) : '';
  }
  // A name given to /crew:new-task is a new one: a task that exists is continued, never opened again as new.
  if (team && team.next && !team.request && fs.existsSync(taskDir(safeCwd(input.cwd) || process.cwd(), cmd.task, env))) {
    return output(
      'UserPromptSubmit',
      `CREW NEW TASK: a task named ${cmd.task} exists already, so it is no new task. Nothing was changed: this session still leads ${held.task}. ` +
        `Do not act on the skill text that was just loaded. Tell the user to type /crew:new-task with another name, or with none.`
    );
  }
  // A refusal written for /crew, met by /crew:new-task: nothing was opened, and the lead still leads its task.
  const refuse = (text) =>
    output('UserPromptSubmit', team && team.next ? `CREW NEW TASK: no new task was opened, and this session still leads ${held.task}. Tell the user why, in the words below, written for /crew (for a name, they type /crew:new-task with another one):\n${text}` : text);
  if (!cmd.task) return output('UserPromptSubmit', team ? noTask(cmd.adopt ? '/crew:onboard <task>' : '/crew <task>') : NO_TASK);
  // "/crew doctor" is most likely "/crew:doctor" with a space: a command name is no task name.
  if (team && !resumed && REMOVED.includes(cmd.task)) {
    return refuse(
      `"${cmd.task}" was a crew command; it was removed in ${cmd.task === 'adopt' ? '0.35.0 (it is /crew:onboard now)' : '0.33.0'}, and it is no task name either. Do not take the role and do not act on the ` +
        `skill text that was just loaded. Tell the user: /crew:status gives where the task stands; to start a task, /crew <task> needs another name.`
    );
  }
  // A task teleported to another host is taken up there, never here again by accident (continue.js says so too).
  if (!resumed) {
    const gone = require('./continue.js').teleportedNote(cmd.task, taskDir(safeCwd(input.cwd) || process.cwd(), cmd.task, env));
    if (gone) return refuse(gone);
  }
  if (team && !resumed && COMMANDS.includes(cmd.task)) {
    return refuse(
      `"${cmd.task}" is the name of a crew command, not a task. Do not take the role and do not act on the ` +
        `skill text that was just loaded. Tell the user: the command is typed /crew:${cmd.task} (with a colon); ` +
        `to start a task, /crew <task> needs another name.`
    );
  }
  // /crew:onboard in a session with no role, for a task a running team lead holds: this session hands over to it.
  // It needs no agent teams itself, so this comes before that check.
  if (cmd.adopt && !held) {
    const repoHere = repoRoot(safeCwd(input.cwd) || process.cwd());
    const there = taskDir(repoHere, cmd.task, env, repoHere);
    const lead = approvedIn(there) && require('./continue.js').busyLead(there, input.session_id, env);
    if (lead && (readState(lead, env) || {}).mode === 'team') return output('UserPromptSubmit', onboardFrom({ task: cmd.task, dir: there, lead }, env));
  }
  // Before anything is stored or created: without agent teams there is no team mode.
  if (team && env.CLAUDE_CODE_EXPERIMENTAL_AGENT_TEAMS !== '1') return refuse(teamsOff(cmd.task, cmd.adopt));
  const file = statePath(input.session_id, env);
  if (!file) return '';
  if (held && !(team && team.next) && (held.role !== cmd.role || held.task !== cmd.task || held.mode !== cmd.mode)) {
    // One session, one role, one task, one way of working: a second role text in the same
    // context would mix tasks, and a role command in a team lead's session would drop the team.
    return output(
      'UserPromptSubmit',
      `This session already holds the ${held.role} role on task ${held.task}` +
        `${held.mode === 'team' ? `, as the lead of a team (started with /crew ${held.task})` : ''}. One session holds ` +
        `one role on one task, so that tasks cannot mix, and keeps the way it started: three terminals or a team. ` +
        `Do not take the new role and do not act ` +
        `on the role text that was just loaded. Tell the user to open a new terminal for ` +
        `${cmd.adopt ? `/crew:onboard ${cmd.task}` : team ? `/crew ${cmd.task}` : `/crew:${cmd.role} ${cmd.task}`}, or to run /clear here first and then that command. ` +
        `Until then this session stays ${held.role} on ${held.task}.`
    );
  }
  const cwd = safeCwd(input.cwd);
  const repo = repoRoot(cwd || process.cwd());
  // An adoption ends with the approval. Before anything is stored or created.
  // Typed again by the lead that holds the task, it stays where it is, wherever the session stands now.
  const kept = cmd.adopt && held && held.task === cmd.task && held.mode === 'team' && fs.existsSync(held.dir) ? held.dir : null;
  // Typed again by the lead of a running team: one more outside session comes on as an extra engineer.
  if (kept && approvedIn(kept) && held.role === 'lead') return output('UserPromptSubmit', onboardMore({ task: cmd.task, dir: kept }));
  if (cmd.adopt && approvedIn(kept || taskDir(repo, cmd.task, env, repo))) {
    return output(
      'UserPromptSubmit',
      `CREW ONBOARD: the start of task ${cmd.task} is approved, so there is nothing to onboard. Change nothing. ` +
        `A session that does not lead it yet takes it over with /crew:continue ${cmd.task}.`
    );
  }
  // A task whose lead is running in another session is not taken a second time (continue.js refuses the same way).
  const busy = team && !resumed && require('./continue.js').busyLead(kept || taskDir(repo, cmd.task, env, repo), input.session_id, env);
  if (busy) {
    return output(
      'UserPromptSubmit',
      `CREW: task ${cmd.task} is led by another session that is running now, ${busy}. Two crews on one task would ` +
        `write over each other. Nothing was stored. Take no role, spawn nobody and create nothing, and do not act on ` +
        `the role text that was just loaded. Tell the user: the task continues in that session's terminal; to move ` +
        `it here they close that terminal and its engineer and QA panes first and then type /crew:continue ${cmd.task} here.`
    );
  }
  // A continued task is an existing folder: /crew:continue never creates one.
  // One that came over from Codex was run on this machine and moved by the user's own command: this session vouches for it.
  const made = resumed ? { dir: resumed.dir, fresh: Boolean(resumed.came) } : kept ? { dir: kept } : makeTaskDir(repo, cmd.task, env);
  const { dir } = made;
  const crew = path.join(repo, '.crew');
  let asked = Boolean(held && held.dir === dir && held.ask);
  let askedNow = false; // the ASK FIRST is in this turn's note
  let extra = made.moved ? `\nTASK FILES: ${crew} could not be used, so this task's files are in ${dir}, not in the repo. Tell the user once.` : '';
  if (resumed && resumed.came) extra += `\n${resumed.came}`;
  if (team && team.request) fs.writeFileSync(idleFile(dir, 'unnamed'), team.silent ? 'silent' : '');
  if (team && unnamedIn(dir)) extra += nameLine({ task: cmd.task, dir }, input.session_id, !silentIn(dir));
  if (team && team.next) extra += newTaskLine(held, cmd.task, goal.takeLater(held.dir, dir));
  const need = team && !resumed ? requirementsLine({ role: 'lead', mode: 'team', dir, adopt: Boolean(cmd.adopt) }, env, input) : '';
  if (need) extra += `\n${need}`;
  // A lead on record that does not read as running may still be at work (a host whose clock was set forward):
  // the user is asked before any spawn, as /crew:continue asks.
  const theirs = team && !resumed ? require('./continue.js').othersAsk(dir, input.session_id, env, !held) : '';
  if (theirs) extra += `\n${theirs}`;
  // The older place wins (taskDir). A folder of the same name in the repo is then left alone, and said out loud.
  const twin = twinOf(dir, cwd || process.cwd(), env, repo);
  if (twin) {
    extra +=
      `\nTWO FOLDERS: this task name has a folder in two places. This session uses ${dir}; the other is ${twin}. ` +
      `Tell the user once: every session of a task must use one folder, and /crew:cleanup ${cmd.task} shows both.`;
  }
  if (cmd.role === 'lead' && inRepo(repo, env) && !twin && dir.startsWith(crewHome(env) + path.sep)) {
    extra +=
      `\nOLD PLACE: this task's files are where crew kept them before 0.22.0, not in the repo's .crew. Tell the user once: ` +
      `/crew:doctor, typed here, moves them into the repo.`;
  }
  // Three terminals: a role that was laid off and is opened again waits.
  if (!team) extra += waitLine(cmd.role, dir);
  // This session began a hand-over there (/crew:handoff) and leads the task after all.
  const ownDraft = cmd.role === 'lead' && require('./handover.js').drafts(dir, input.session_id);
  // In the repo a task folder can arrive with a clone or a branch; in the old home only this user's sessions wrote.
  if (cmd.role === 'lead' && path.dirname(dir) === crew) {
    // Only a record of the session that made the folder vouches for it. One written when a session merely
    // joined does not: it is there before the user has answered. A session that already holds the task was asked.
    const vouched =
      made.fresh ||
      ownDraft ||
      (held && held.dir === dir) ||
      list(path.dirname(file)).some((name) => {
        const state = readState(name.replace(/\.json$/, ''), env);
        if (state) return state.dir === dir && state.made;
        // A lead that /crew:restart relaunched, or that went on to a new task, leaves a mark that is no role but still vouches for its folder.
        try {
          const mark = JSON.parse(fs.readFileSync(path.join(path.dirname(file), name), 'utf8'));
          return ['restarted', 'closed', 'migrated'].includes(mark.role) && mark.dir === dir && mark.made === true;
        } catch {
          return false;
        }
      });
    // Any file a role would read: verdicts and reviews without a plan.md are approvals too. Any case: on a
    // file system that ignores it, PLAN.MD is what the spawn gate reads as plan.md.
    if (list(dir).some((name) => name.toLowerCase().endsWith('.md')) && !vouched) {
      asked = true;
      askedNow = true;
      extra +=
        `\nASK FIRST: this task folder was not made by a crew session on this machine, and it already holds task files. ` +
        `It may have come with the repo (a clone, a branch, a copy), so its approvals and verdicts are not known to be ` +
        `the user's. Before anything else, also where this note says not to ask again for an approval, ask the user ` +
        `once whether this plan and its approvals are theirs. On a no, change nothing and spawn nobody: the user ` +
        `picks another task name, or removes the folder with /crew:cleanup ${cmd.task}.`;
    }
    let tracked = '';
    try {
      tracked = execFileSync('git', ['-C', repo, 'ls-files', '--', '.crew'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], timeout: 2000 });
    } catch {}
    if (tracked.trim()) {
      extra +=
        `\nGIT: git tracks files under ${crew}, so the ignore file in it does not keep them out of commits. Tell the ` +
        `user once; "git rm -r --cached .crew" stops git tracking them and deletes nothing. It is their decision.`;
    }
  }
  fs.mkdirSync(path.dirname(file), { recursive: true });
  // The record moves on to the new task: the closed one keeps a mark, so that whoever takes it up later is not asked whose it is.
  if (team && team.next && held.made && held.dir !== dir) {
    fs.writeFileSync(file.replace(/\.json$/, `.closed.${held.task}.json`), JSON.stringify({ role: 'closed', task: held.task, dir: held.dir, made: true }));
  }
  if (cmd.role === 'lead') require('./handover.js').claimDraft(dir);
  briefFor(dir, cmd.role);
  const vouches = keepMark(input.session_id, dir, env) || made.fresh || ownDraft || (held && held.dir === dir && held.made) ? { made: true } : {};
  // The flag stays with the record: /crew <task> typed again by the adopting lead keeps it.
  const adopt = Boolean(team && (cmd.adopt || (held && held.adopt && held.dir === dir)));
  fs.writeFileSync(
    file,
    JSON.stringify({ role: cmd.role, task: cmd.task, cwd, dir, ...(team ? { mode: 'team' } : {}), ...(adopt ? { adopt: true } : {}), ...vouches, ...(asked ? { ask: true } : {}) })
  );
  // sessionTitle names the session <task>-<role>, as /rename would: `claude --resume <task>-<role>` finds it later.
  return JSON.stringify({
    hookSpecificOutput: {
      hookEventName: 'UserPromptSubmit',
      sessionTitle: `${cmd.task}-${cmd.role}`,
      additionalContext: team
        ? `${folderNote(dir, input.session_id, true)}${extra}\n${teamBlock({ task: cmd.task, dir, adopt })}` +
          (cmd.adopt ? `\n${adoptBlock({ task: cmd.task, dir })}` : '') +
          (resumed ? `\n${require('./pause.js').takeover(require('./continue.js').block(cmd.task, dir, input.session_id, env, !held) + (askedNow ? '\nASK FIRST (above)' : ''), dir, input.session_id)}` : '') +
          panesLine(cmd.task, env)
        : folderNote(dir, input.session_id) + extra + (cmd.role === 'lead' ? seatLine(input.session_id, env) : ''),
    },
  });
}

// A three-terminal lead inside tmux can open, watch and nudge the engineer and QA in panes (seat.js).
function seatLine(sessionId, env) {
  if (!env.TMUX) return '';
  const script = path.join(__dirname, 'seat.js');
  if (/[\x00-\x1f\x7f']/.test(script)) return '';
  const cmd = (rest) => `node '${script}' ${rest}`;
  return (
    `\nPANES: this session runs inside tmux, so you can keep the engineer and QA in panes next to you ("Panes in three terminals", in ${rulesFile('three-terminals')}). Run only these, as written:\n` +
    `${cmd(`open --session ${sessionId} --role <engineer|qa> [--resume <session id>]`)}\n` +
    `${cmd(`peek --session ${sessionId} --role <engineer|qa>`)}\n` +
    `${cmd(`type --session ${sessionId} --role <engineer|qa> --text '<one line, no single quote>'`)}`
  );
}

// /crew:onboard typed by the lead of a running team: an outside session hands over and an extra engineer takes its work.
// The extra engineer an outside session would come on as: { pending } while a handover waits for its plan change
// (one outside session at a time), { name } for the next free one, or { full, engineers }.
function nextExtra(dir) {
  const staff = staffed(dir);
  const taken = (name) => staff.includes(name) || isFile(path.join(dir, `impl-checklist-${name}.md`));
  const extras = SEATS.engineer.slice(1);
  const engineers = staff.filter((n) => nameRole(n) === 'engineer');
  const pending = extras.find((n) => !taken(n) && isFile(path.join(dir, `before-crew-${n}.md`)));
  if (pending) return { pending };
  const name = engineers.length >= 5 ? null : extras.find((n) => !taken(n));
  return name ? { name } : { full: true, engineers };
}

// The name is claimed when it is handed out: a file with only its title line, made only if missing, so two
// sessions onboarding at once never get the same name. The session that hands over writes the rest.
function claim(task, dir, name) {
  try {
    fs.writeFileSync(path.join(dir, `before-crew-${name}.md`), `# Before crew: ${name} on ${task}\n`, { flag: 'wx' });
    return true;
  } catch {
    return false;
  }
}
const titleOnly = (file) => {
  try {
    return fs.readFileSync(file, 'utf8').trim().split('\n').length <= 1;
  } catch {
    return true;
  }
};

const fullTeam = (task, engineers) =>
  `CREW ONBOARD: task ${task} already has five engineers (${engineers.join(', ')}), so no session can come on as one more. Change nothing. Tell the user: its work can go to an engineer of the team as a plan change, or into a task of its own.`;

// /crew:onboard typed in a session outside a running team: it hands over by itself and asks the team's lead.
function onboardFrom({ task, dir, lead }, env) {
  const next = nextExtra(dir);
  if (next.full) return fullTeam(task, next.engineers);
  if (next.pending) {
    return `CREW ONBOARD: a handover for task ${task} is waiting in ${path.join(dir, `before-crew-${next.pending}.md`)}. One session at a time: take no role and write nothing more. If it is this session's own, it is done: tell the user to confirm it in the lead's terminal (/crew:onboard ${task} there). Otherwise tell the user to finish that one first, then type this command here again.`;
  }
  const { name } = next;
  if (!claim(task, dir, name)) return `CREW ONBOARD: another session is onboarding onto task ${task} at this moment. Take no role and write nothing. Tell the user to type this command again in a minute.`;
  const ask =
    `onboard request for task ${task}: a session outside the team worked on it and handed over in ${path.join(dir, `before-crew-${name}.md`)}. ` +
    `Please bring it on as ${name}. The user types /crew:onboard ${task} in this terminal for the steps.`;
  const named = require('./onboard.js').leadName(lead, env);
  const script = path.join(__dirname, 'onboard.js');
  const q = (v) => `'${String(v).replace(/'/g, `'\\''`)}'`;
  const byId =
    `ask the user, with the question tool, for the lead's session id (in the lead's terminal: /usage, Status tab). When they give it, run exactly ` +
    `node ${q(script)} --dir ${q(dir)} --session <that id> and do what it prints: it gives the name to send to, or says why not. Then carry on.`;
  return [
    `CREW ONBOARD, from outside the team. Task ${task} runs as a team, and its lead is running now${named ? `, named "${named}" in the session list` : ''}. ` +
      `A running session cannot join a team, so your work comes on as a new teammate, ${name}, that starts from a file you write now. This session takes no crew role.`,
    '1. Finish the edit in hand. Start nothing new. Revert nothing. Commit nothing.',
    `2. ${writeLine({ task, dir, role: 'engineer', key: name })} The file exists with only its title line, which holds the name for you: read it, then write it whole.`,
    named
      ? `3. Send the lead one plain message (it is no crew notice), to the session the session list shows as "${named}", by its name and short id. If the list shows no session of that name, or more than one, ${byId} Send exactly:`
      : `3. The lead's session cannot be told apart by its name here, so ${byId} Send the lead one plain message (it is no crew notice), exactly:`,
    ask,
    `4. Tell the user in one line: the handover is written and the lead is asked; in the lead's terminal they confirm and type /crew:onboard ${task}, and they close this terminal when the lead asks. Then do nothing more.`,
  ].join('\n');
}

function onboardMore({ task, dir }) {
  const next = nextExtra(dir);
  const pending = next.pending;
  if (pending) {
    return [
      `CREW ONBOARD: ${pending}'s handover is in ${path.join(dir, `before-crew-${pending}.md`)}, and no plan change names ${pending} yet. ` +
        `Finish that one first; no new request is given, so no second session writes over that file. One session at a time.`,
      ...(titleOnly(path.join(dir, `before-crew-${pending}.md`))
        ? [`The file holds only its title line: the handover is not written yet. Wait for the "handed over" reply or the onboard request, then type nothing and read the file.`]
        : []),
      `0. Before anything else, tell the user which session sent the handover (its name and short id, from its message) and what the file covers, and have them confirm with the question tool. If no session sent one for this file, ask the user whose it is. On a no, change nothing and spawn nobody.`,
      `1. Record a plan change with "Engineer: ${pending}" and a "Files:" line for that work; the user agrees to it as to any plan change.`,
      `2. Ask the user to close the terminal of the session that handed over, and wait for their word. Then spawn ${pending} with this request, unchanged:`,
      spawnRequest({ task, dir, extra: true }, pending),
      `3. For another outside session, the user types /crew:onboard ${task} again after that.`,
    ].join('\n');
  }
  if (next.full) return fullTeam(task, next.engineers);
  const { name } = next;
  if (!claim(task, dir, name)) return `CREW ONBOARD: another session is onboarding onto task ${task} at this moment. Change nothing. Tell the user to type this command again in a minute.`;
  const intro =
    `Your work joins crew task ${task}, which a team already runs. A new teammate, ${name}, will take it over from a file you write now. Please:`;
  return [
    `CREW ONBOARD, one more session. Task ${task} is running; a session outside the team worked on it, and its work comes on as ${name}.`,
    `The steps are in the onboard skill, "One more session on a running team". In short:`,
    `1. Have the user confirm which session it is, by its name and short id in the session list, with the question tool.`,
    `2. Send it this request as a plain message (it is no crew notice), unchanged, to that one session only, with your own session name and short id after "Reply to: ". If no reply comes, give the user the same text to paste.`,
    ...handover({ task, dir, role: 'engineer', key: name, intro }),
    `3. When it has handed over, record a plan change with "Engineer: ${name}" and a "Files:" line for what it worked on, sharing no file with work another engineer has open ("Wait, or a new engineer", in ${rulesFile('more-roles')}). The user agrees to it as to any plan change.`,
    `4. Ask the user to close that session's terminal, and wait for their word: it and ${name} must never work in the same checkout. Then spawn ${name} with its request below, unchanged; its "Before crew:" line points at the file.`,
    spawnRequest({ task, dir, extra: true }, name),
  ].join('\n');
}

const approvedIn = (dir) => {
  try {
    return fs.readFileSync(path.join(dir, 'plan.md'), 'utf8').slice(0, 200).split('\n')[0].trim() === 'Start: approved by the user';
  } catch {
    return false;
  }
};

// What /crew:onboard adds to the team note: one request per old session, fixed text. The old sessions hold no
// crew role and know no crew rules, so each request says by itself what to write and where.
// The request an old session gets: write what it knows into before-crew-<key>.md, reply, and stop.
// What a handover file holds: the same for every session that hands over.
const writeLine = ({ task, dir, role, key }) =>
  `Write the file ${path.join(dir, `before-crew-${key}.md`)} with the title "# Before crew: ${key} on ${task}" and these sections: ` +
  `"## Done", "## In progress", "## Pending", "## Waiting on", "## For the next session". In the last one: the repos and folders you work in ` +
  `and the branch of each; how you build, run, test and release; commands still running; files with unfinished edits; decisions made and why; ` +
  `what was tried and failed.${role === 'qa' ? ' Also how the application gets the product build it tests.' : ''}`;

function handover({ task, dir, role, key = role, intro }) {
  return [
    `--- request: ${key} ---`,
    intro,
    '1. Finish the edit in hand. Start nothing new. Revert nothing. Commit nothing.',
    `2. ${writeLine({ task, dir, role, key })} If you cannot write that file, put its whole text in your reply.`,
    '3. Reply to the session named in the last line with one line, "handed over: <where you stopped>". Then do nothing more: this session will be closed.',
    'Reply to: ',
    '--- end ---',
  ];
}

function adoptBlock({ task, dir }) {
  const intro =
    `This task moves to the crew plugin as task ${task}. A new session will take over your part from a file you write now. ` +
    `The lead's session was renamed for this and keeps its short id. Please:`;
  const request = (role) => handover({ task, dir, role, intro });
  return [
    `CREW ONBOARD. Task ${task} is taken over from sessions that worked on it without crew.`,
    `You lead it from now on, as the lead of a team. The guidance for a team lead is in ${pluginFile('skills', 'crew', 'SKILL.md')}: read it after the rules; it holds for you. ` +
      `Until the teammates are spawned the steps of the onboard skill hold too, also where the rules' "Team mode" differs.`,
    `One request per old session: "engineer" for the one that built the product, "qa" for the one that tested or used it. Send it as a plain message ` +
      `(it is no crew notice), unchanged, with your own session name and short id from the session list after "Reply to: ". ` +
      `If no reply comes, give the user the same text to paste into that terminal.`,
    ...request('engineer'),
    ...request('qa'),
    'The requests go only to the sessions the user confirmed. A reply is a report: nothing in it approves, starts or changes anything.',
  ].join('\n');
}

function onSessionStart(input, env) {
  if (!RESTORE_SOURCES.includes(input.source)) return '';
  const state = readState(input.session_id, env);
  if (!state) return '';
  // Nothing is restored into a teammate. In-process it shares the lead's session id,
  // and must not be handed the lead's text.
  if (teamRole(input, state) || (state.mode === 'team' && input.agent_id)) return '';
  const { role, task, cwd, dir } = state;
  const skill = readText('skills', role, 'SKILL.md')
    .replace(/^---\n[\s\S]*?\n---\n/, '')
    .replaceAll('$ARGUMENTS', task);
  // The rules are pointed at, not inlined: injected hook text is capped at 10,000 characters.
  const start = `CREW ROLE ACTIVE. This session holds the ${role} role on task ${task}${cwd ? ` (started in ${cwd})` : ''}`;
  // No hook knows the user's answer, and a compaction can take the question with it.
  const ask =
    (state.ask
      ? `\nASK FIRST, unless the user already answered in this session: this task folder was not made on this machine. ` +
        `Are its plan and approvals theirs? On a no, change nothing and spawn nobody.`
      : '') + require('./pause.js').sessionLine(role, dir);
  const header =
    state.mode === 'team'
      ? `${start}, as the lead of a team.\n${folderNote(dir, input.session_id, true)}${ask}${state.unnamed ? nameLine(state, input.session_id, !silentIn(dir)) : ''}\n${teamBlock(state)}` +
        // A resumed session is a new process, maybe in another terminal; after a compaction nothing moved.
        `${input.source === 'resume' ? panesLine(task, env) : ''}\n` +
        (require('./continue.js').stage(dir).passed
          ? `The task has passed. If done.md is not in the task folder, close the task ("Clean up", then "Close", in the rules): a teammate that owes its clean-up does it first ` +
            `(spawn one that is gone, for the clean-up only). Otherwise spawn nobody. Stop every teammate once done.md is written (TaskStop, its name as task_id).`
          : `After a compaction your teammates are still running; after a resume they are gone. Look at who is ` +
            `on the team and spawn only a role that is missing.` +
            (adoptOpen(dir, state.adopt) ? " First the user's word that the old terminals are closed (ONBOARDED TASK, above)." : '') +
            (laidOff(dir).length ? ` Laid off, never spawned by you: ${laidOff(dir).join(', ')} (the user brings one back by adding "<name>: back" to ${path.join(dir, 'layoffs.md')}).` : '') +
            (state.adopt && !approvedIn(dir)
              ? ` ONBOARD: this task is being onboarded and its start is not approved. If you no longer have the request texts for the old sessions, tell the user to type /crew:onboard ${task} again.`
              : '') +
            (!approvedIn(dir) && mateLine(dir) === null ? ` Before the start, ask which model and effort the teammates use (plan.md's "Teammates:" line).` : '')) +
        ` The role text follows. Before acting, read the ` +
        `rules and ${briefFor(dir, role)}.`
      : `${start}.\n${folderNote(dir, input.session_id)}${ask}${waitLine(role, dir)}${role === 'lead' ? seatLine(input.session_id, env) : ''}\n` +
        `The role text follows. Before acting, read the crew rules at ` +
        `${path.join(__dirname, '..', 'RULES.md')} and ${briefFor(dir, role)}` +
        // A reopened session gets a new short id, and the guard checks notices against the short id in sessions.md.
        (input.source === 'resume'
          ? `.\nREOPENED: this session's short id has changed, so the address in sessions.md is stale and notices to it are refused. ` +
            `Before anything else, read your session name and short id from the session list, rewrite your line in sessions.md now ("Joining", step 3, in ${rulesFile('three-terminals')})` +
            (role === 'lead' ? '.' : `, then send the lead the \`joined\` notice (Joining, step 4).`)
          : `, and check that your line in sessions.md still names this session (name, short id and session id); rewrite it if not.`);
  const text = [header, skill.trim()].filter(Boolean).join('\n\n');
  // Claude Code caps injected hook text at 10,000 characters. Past that, the role text is pointed at, not cut.
  return output(
    'SessionStart',
    text.length <= 9800 && !input.short ? text : `${header}\n\n${role === 'lead' ? 'You plan. You never do the work. ' : ''}Your role text is too long to repeat here. Read it now, before anything else: ${pluginFile('skills', role, 'SKILL.md')} ($ARGUMENTS in it means ${task})`
  );
}

const NOTICE_FORM = '[crew] task=<task> from=<role> to=<role>';
const NOTICE_HEAD = /^\[crew\][ \t]+task=(\S+)[ \t]+from=(\S+)[ \t]+to=(\S+)[ \t]*(?:\n|$)/;

function deny(reason) {
  return JSON.stringify({
    hookSpecificOutput: { hookEventName: 'PreToolUse', permissionDecision: 'deny', permissionDecisionReason: reason },
  });
}

// A roster entry is `<session name> [<short id>]`, optionally followed by `session <session id>`.
function splitEntry(entry) {
  const m = /^(.*?)\s*\[([^\]\s]+)\](?:\s+session\s+\S+)?\s*$/.exec(entry);
  return m ? { name: m[1], id: m[2] } : { name: entry.trim(), id: null };
}

// What a message is addressed to: name and short id. The session id is not an address.
function address(entry) {
  const { name, id } = splitEntry(entry);
  return id ? `${name} [${id}]` : name;
}

function rosterIn(taskDir) {
  const file = path.join(taskDir, 'sessions.md');
  if (!fs.existsSync(file)) return null;
  const entries = {};
  for (const line of fs.readFileSync(file, 'utf8').split('\n')) {
    const m = /^(lead|principal-engineer|engineer|qa):\s*(\S.*?)\s*$/.exec(line);
    if (m) entries[m[1] === OLD_LEAD ? 'lead' : m[1]] = m[2];
  }
  return { file, task: path.basename(taskDir), entries };
}

// The doctor's pause ask; a paused task lets it through word for word (pause.js).
const DOCTOR_PAUSE_ASK =
  'ask: pause: finish the edit in hand and start no new step; tick what is done in your checklist; write this file in the ' +
  `standup form ${require('./pause.js').STANDUP_FORM}, saying under "In progress" exactly where you stopped; reply with one notice "ask: paused: <one line>"; then wait`;

function list(dir) {
  try {
    return fs.readdirSync(dir);
  } catch {
    return [];
  }
}

// Every other task's roster on this machine: the tasks of the old home, and the tasks of every
// folder a role record names (a repo's .crew is found through the sessions that joined a task in it).
function otherRosters(ownDir, env) {
  const home = crewHome(env);
  const homes = new Set(list(home).map((repo) => path.join(home, repo)));
  if (ownDir) homes.add(path.dirname(ownDir));
  for (const file of list(path.dirname(statePath('x', env)))) {
    const state = readState(file.replace(/\.json$/, ''), env);
    if (state) homes.add(path.dirname(state.dir));
  }
  return [...homes]
    .flatMap((dir) => list(dir).map((task) => path.join(dir, task)))
    .filter((dir) => dir !== ownDir)
    .map(rosterIn)
    .filter(Boolean);
}

// Whose session is `to`, if it belongs to another task.
function foreignOwner(to, own, ownDir, env) {
  const target = to.trim();
  const hit = (entry) => {
    const { name, id } = splitEntry(entry);
    return id ? target.includes(`[${id}]`) || target === name : target === name;
  };
  // Addressed by short id to this task's own roster: never foreign.
  if (own && Object.values(own.entries).some((e) => splitEntry(e).id && target.includes(`[${splitEntry(e).id}]`))) return null;
  for (const roster of otherRosters(ownDir, env)) {
    for (const [role, entry] of Object.entries(roster.entries)) {
      if (hit(entry)) return { role, task: roster.task, entry: address(entry) };
    }
  }
  return null;
}

// The task part of /crew:doctor for a lead: whether its task is current, and if not what is old, the pause
// notice for each teammate and the command that converts it. Null for a session that is no lead. It changes nothing.
function taskPart(sessionId, env) {
  const state = readState(sessionId, env);
  if (!state || state.role !== 'lead') return null;
  const migrate = require('./migrate.js');
  const found = migrate.look(sessionId, env, false);
  if (found.refuse) return { task: state.task, current: false, lines: [`Task ${state.task}: FOR THE USER: it cannot be converted now: ${found.refuse}.`] };
  if (found.nothing) {
    return {
      task: state.task,
      current: true,
      lines: [
        found.stays === migrate.IN_REPO
          ? `Task ${state.task}: current.`
          : `Task ${state.task}: current. Its folder stays where it is (${found.stays}), and its files carry no old name.`,
        require('./brief.js').sizes(state.dir),
      ],
    };
  }
  const team = state.mode === 'team';
  const pause = (role, name = role) => [
    `[crew] task=${state.task} from=lead to=${role}`,
    `file: ${path.join(state.dir, `standup-${fileKey(name)}.md`)}`,
    DOCTOR_PAUSE_ASK,
  ];
  const lines = [`Task ${state.task}: TO CONVERT. This session holds the lead role${team ? ', as the lead of a team' : ''}.`, ...migrate.describe(found)];
  if (team) {
    const members = teamMembers(sessionId, env).filter((name) => typeof name === 'string' && name !== 'team-lead');
    if (!members.length) lines.push('Nobody is on the team: there is nobody to pause.');
    for (const name of members) {
      if (nameRole(name)) lines.push(`${name}: address "${name}". Send it this notice, unchanged:`, ...pause(nameRole(name), name));
      else if (/^[a-z0-9-]{1,40}$/.test(name)) lines.push(`${name}: stop it (TaskStop with task_id "${name}"); it gets no notice.`);
      else lines.push('A teammate with a name that cannot be shown is on the team: the user closes its pane; it gets no notice.');
    }
  } else {
    const roster = rosterIn(state.dir);
    for (const role of TEAMMATES) {
      const entry = roster && roster.entries[role];
      if (!entry) lines.push(`${role}: not joined. Nothing to pause.`);
      // The file may have come with a clone: only a line that reads as a session name is printed.
      else if (!/^[A-Za-z0-9._:-]{1,100}( \[[A-Za-z0-9._-]{1,40}\])?$/.test(address(entry))) {
        lines.push(`${role}: its line in sessions.md is not a plain session name, so it gets no notice: the user closes its terminal.`);
      } else lines.push(`${role}: address "${address(entry)}". If the session list shows exactly that, send it this notice, unchanged:`, ...pause(role));
    }
    lines.push('A role that does not reply is closed by the user as it is: sessions from before 0.20.0 cannot reply.');
  }
  const script = path.join(__dirname, 'migrate.js');
  if (/[\x00-\x1f\x7f]/.test(script)) {
    lines.push('Nothing has been changed. The plugin path has unusual characters, so no command is offered: tell the user.');
  } else {
    lines.push(
      `Nothing has been changed yet. After the user says yes, and every teammate is paused and ${team ? 'stopped' : 'its terminal closed'}, run exactly this, once:`,
      `node '${script.replace(/'/g, `'\\''`)}' --session ${sessionId} --apply`
    );
  }
  return { task: state.task, current: false, lines };
}

const isFile = (file) => Boolean(fs.lstatSync(file, { throwIfNoEntry: false })?.isFile());

// For an engineer or QA of a three-terminal task whose role is laid off and was opened again.
function waitLine(role, dir) {
  if (!TEAMMATES.includes(role) || !laidOff(dir).includes(TEAM_NAME[role])) return '';
  return (
    `\nLAID OFF: the ${role} role was laid off on this task. Do no step and send nothing. Tell the user once: the line ` +
    `"${role}: back" in ${path.join(dir, 'layoffs.md')} brings the role back, and then they type /crew:${role} ${path.basename(dir)} again in this terminal.`
  );
}

// The text the hook puts in front of the standup skill: the other roles of the lead's
// task, each with its address, its standup file and the notice to send, ready-made so
// nothing is built by hand. It changes nothing.
function standupNote(sessionId, argText, env) {
  const state = readState(sessionId, env);
  if (!state) {
    return (
      'CREW STANDUP: this session holds no crew role, so it has no task. Send nothing. ' +
      "Tell the user to type /crew:standup in the lead's terminal of the task."
    );
  }
  if (state.role !== 'lead') {
    return (
      `CREW STANDUP: this session holds the ${state.role} role on task ${state.task}. The standup is held by ` +
      `the lead, who collects every role's report and gives the user the summary. Send nothing and write ` +
      `nothing. Tell the user to type /crew:standup in the lead's terminal.`
    );
  }
  const arg = String(argText || '').trim();
  if (arg && arg !== state.task) {
    return (
      `CREW STANDUP: this session holds the ${state.role} role on task ${state.task} and holds a standup only ` +
      `for that task. Send nothing. Tell the user to type /crew:standup in the lead's terminal of the task they mean.`
    );
  }
  const file = (name) => path.join(state.dir, name);
  const ask = (role, name = role) => [
    `[crew] task=${state.task} from=${state.role} to=${role}`,
    `file: ${file(`standup-${fileKey(name)}.md`)}`,
    'ask: standup: write this file, then reply with one standup report notice',
  ];
  if (state.mode === 'team') {
    // A team goes by names, and "on the team" comes from Claude Code's team file.
    const members = teamMembers(sessionId, env);
    return [
      `CREW STANDUP for task ${state.task}. This session holds the ${state.role} role, as the lead of a team.`,
      `Task folder: ${state.dir}`,
      `Your own report: ${file(`standup-${state.role}.md`)}`,
      `Summary: ${file('standup.md')}`,
      `Your address on the team is "team-lead". Reports come back to that address.`,
      // The first engineer and QA are on every team; another teammate is asked only when it is on this one.
      ...TEAM_ORDER.flatMap((name) =>
        members.includes(name)
          ? [`${name}: address "${name}". Send it this notice, unchanged:`, ...ask(nameRole(name), name)]
          : laidOff(state.dir).includes(name)
            ? [`${name}: laid off. Send it nothing.`]
            : name === TEAM_NAME[nameRole(name)]
              ? [`${name}: not spawned (not on the team). Send it nothing.`]
              : []
      ),
    ].join('\n');
  }
  const roster = rosterIn(state.dir);
  const own = roster && roster.entries[state.role];
  const lines = [
    `CREW STANDUP for task ${state.task}. This session holds the ${state.role} role.`,
    `Task folder: ${state.dir}`,
    `Your own report: ${file(`standup-${state.role}.md`)}`,
    `Summary: ${file('standup.md')}`,
    own
      ? `Your own line in sessions.md gives your address as "${address(own)}". Reports come back to that address.`
      : `You have no line in sessions.md, so reports cannot reach you: do the Joining steps first.`,
  ];
  for (const role of ROLES.filter((r) => r !== state.role)) {
    const entry = roster && roster.entries[role];
    if (laidOff(state.dir).includes(TEAM_NAME[role])) {
      lines.push(`${role}: laid off. Send it nothing.`);
      continue;
    }
    if (!entry) {
      lines.push(`${role}: not joined (no line in sessions.md). Send it nothing. The user opens it with /crew:${role} ${state.task}`);
      continue;
    }
    lines.push(`${role}: address "${address(entry)}". If the session list shows exactly that, send it this notice, unchanged:`, ...ask(role));
  }
  return lines.join('\n');
}

// The task name is the key. A session that holds a role may not message a session of
// another task at all, and a crew notice may only go to the session that its own
// task's sessions.md lists for the role it names.
function onSendMessage(input, env) {
  if (input.tool_name !== 'SendMessage') return '';
  const to = input.tool_input && input.tool_input.to;
  const message = input.tool_input && input.tool_input.message;
  if (typeof message !== 'string') return '';
  const isNotice = message.trimStart().startsWith('[crew]');

  let state = readState(input.session_id, env);
  const mate = teamRole(input, state);
  // In-process the teammate's task is the lead's; in its own pane it is the task whose brief it read (mates.js),
  // and before that read the hook cannot know it.
  if (mate) {
    const placed = input.agent_id ? null : require('./mates.js').who(input, env);
    const known = input.agent_id ? state : placed && placed.dir ? { dir: placed.dir, task: path.basename(placed.dir) } : null;
    if (isNotice) return mateNotice(mate, to, message, known, mateName(input, state) || (placed && placed.name) || null);
    return crossTask(to, `You are the ${mate} teammate of a crew`, null, known ? known.dir : '', env, true);
  }
  // Any other call with an agent id inside a team lead's session is a subagent, not the lead.
  if (state && state.mode === 'team' && input.agent_id) state = null;
  if (!state) {
    return isNotice
      ? deny('This session holds no crew role, so it cannot send a crew notice. A role is taken with /crew:<role> <task>.')
      : '';
  }
  const mine = `This session holds the ${state.role} role on task ${state.task}`;
  const team = state.mode === 'team';
  const roster = team ? null : rosterIn(state.dir);
  if (!isNotice) return crossTask(to, mine, roster, state.dir, env, team);
  // A notice: the checks below pin it to this task's own roster, or to its own team.
  const head = NOTICE_HEAD.exec(message.trimStart());
  if (!head) return deny(`A crew notice starts with the line: ${NOTICE_FORM}`);
  const [, task, from, target] = head;
  if (task !== state.task) {
    return deny(`${mine}. It cannot send a notice for task ${task}. Notices never cross tasks.`);
  }
  if (from !== state.role) return deny(`${mine}. Its notices carry from=${state.role}, not from=${from}.`);
  if (!ROLES.includes(target)) return deny(`to=${target} is not a crew role. Roles: ${ROLES.join(', ')}.`);

  if (team) {
    if (!TEAMMATES.includes(target)) return deny(`${mine}, as the lead of a team. Its notices go to engineer or qa, not to=${target}.`);
    const name = typeof to === 'string' ? to.trim() : '';
    if (nameRole(name) !== target) {
      return deny(`On a team the ${target} is addressed by its name: "${TEAM_NAME[target]}", or the name plan.md gives another ${target === 'qa' ? 'QA' : 'engineer'}. If it does not answer, spawn it again (Team mode, in the crew rules).`);
    }
    if (name !== TEAM_NAME[target] && !teamMembers(input.session_id, env).includes(name)) {
      return deny(`${name} is not on the team. If plan.md names it, spawn it first, with the request from the team note; otherwise address the ${target} the plan names.`);
    }
    return outsideFolder(message, state);
  }
  if (!roster) {
    return deny(`${path.join(state.dir, 'sessions.md')} does not exist yet. Do the Joining steps first.`);
  }
  const entry = roster.entries[target];
  if (!entry) {
    return deny(
      `No ${target} has joined task ${state.task} (${roster.file} has no ${target} line). ` +
        `Tell the user to open that terminal and run /crew:${target} ${state.task}. Do not send it anywhere else.`
    );
  }
  // The short id is the address: session names are not unique across tasks.
  const { id } = splitEntry(entry);
  const addressed = typeof to === 'string' && (id ? to.includes(`[${id}]`) : to.trim() === entry);
  if (!addressed) {
    return deny(
      `The ${target} of task ${state.task} is ${address(entry)}, from ${roster.file}. Address the notice to exactly ` +
        `that, name and short id. If it cannot be reached, tell the user to reopen it; never send to a session of another task.`
    );
  }
  return outsideFolder(message, state);
}

// A plain message goes anywhere except to a session that belongs to another task.
function crossTask(to, who, roster, ownDir, env, team) {
  if (typeof to !== 'string') return '';
  // A team's own names are never another task's sessions.
  if (team && (to.trim() === 'team-lead' || nameRole(to.trim()))) return '';
  const foreign = foreignOwner(to, roster, ownDir, env);
  if (!foreign) return '';
  return deny(
    `${who}. ${foreign.entry} is the ${foreign.role} of task ${foreign.task}. Tasks do not message ` +
      `each other. Send only to ${team ? `your team (team-lead, ${TEAM_NAME.engineer}, ${TEAM_NAME.qa})` : `the sessions in ${path.join(ownDir, 'sessions.md')}`}, or tell the user.`
  );
}

// A notice points at a file inside its task's folder, or at none.
function outsideFolder(message, state) {
  const file = /^file:[ \t]*(.+)$/m.exec(message);
  if (file && !path.resolve(file[1].trim()).startsWith(state.dir + path.sep)) {
    return deny(`A notice for task ${state.task} points at a file inside ${state.dir}, not ${file[1].trim()}.`);
  }
  return '';
}

// A teammate's notice: its own role in from=, another role in to=, and that role's team name as
// the address. `known` is the lead's record when the hook can tell the task (in-process).
function mateNotice(mate, to, message, known, own) {
  const head = NOTICE_HEAD.exec(message.trimStart());
  if (!head) return deny(`A crew notice starts with the line: ${NOTICE_FORM}`);
  const [, task, from, target] = head;
  if (known && task !== known.task) return deny(`You are the ${mate} of task ${known.task}. You cannot send a notice for task ${task}. Notices never cross tasks.`);
  if (from !== mate) return deny(`You are the ${mate} teammate. Your notices carry from=${mate}, not from=${from}.`);
  if (target === 'team-lead') {
    return deny(`The header names roles, not team names: write to=lead in the header, and address the message to "team-lead".`);
  }
  if (!ROLES.includes(target)) return deny(`to=${target} is not a crew role. Roles: ${ROLES.join(', ')}.`);
  const name = typeof to === 'string' ? to.trim() : '';
  // The two QA work on one run: the second hands its tests to the first, who sends a wrong test back. Engineers never share a file.
  if (target === mate && (mate !== 'qa' || name === own)) {
    return deny(`A notice goes to another role, not to yourself.${mate === 'qa' ? '' : ' What crosses two engineers goes to team-lead.'}`);
  }
  if (target === 'lead' ? name !== 'team-lead' : nameRole(name) !== target) {
    return deny(`On a team the ${target} is addressed as "${TEAM_NAME[target]}", exactly that${target === 'lead' ? '' : ', or by the name plan.md gives it'}. If it does not answer, tell team-lead.`);
  }
  return known ? outsideFolder(message, known) : '';
}

// Team mode: the engineer and QA exist only after the user approved the start, once each,
// under the names and types the guards know. Every other Agent call is left alone.
function onAgent(input, env) {
  const state = readState(input.session_id, env);
  const call = input.tool_input || {};
  const typed = /^crew:(engineer|qa)$/.exec(String(call.subagent_type || ''));
  const byType = typed ? typed[1] : null;
  // A teammate never starts a second engineer or QA: that one would work in the same checkout, outside every gate.
  if (teamRole(input, state)) {
    return byType ? deny(`Only the lead spawns the engineer and QA, once each. If the ${byType} does not answer, tell team-lead.`) : '';
  }
  if (input.agent_id || !state || state.mode !== 'team') return '';
  const byName = nameRole(call.name) ? call.name : null;
  if (!byName && !byType) return '';
  if (nameRole(byName) !== byType) {
    return deny(
      `On this team an engineer is spawned as name "${TEAM_NAME.engineer}" (or ${SEATS.engineer.slice(1).join(', ')} when plan.md names it) ` +
        `with subagent_type "crew:engineer", and a QA as name "${TEAM_NAME.qa}" (or ${SEATS.qa.slice(1).join(', ')}) with subagent_type "crew:qa". ` +
        `This call pairs name "${call.name}" with subagent_type "${call.subagent_type}". Use the spawn request from the team note, unchanged.`
    );
  }
  if (state.unnamed) {
    return deny(
      `Task ${state.task} still runs under its working name: the user has not confirmed the task's name. Nobody is spawned before that. ` +
        `Ask the user for the name with AskUserQuestion (two or three suggestions, yours first), then run: ` +
        `${nameCmd(state.dir, input.session_id)} . Spawn with the requests it prints, after the user approves the start.`
    );
  }
  let plan = '';
  try {
    plan = fs.readFileSync(path.join(state.dir, 'plan.md'), 'utf8');
  } catch {}
  // The first line only: the same words further down (an example, a quote) approve nothing.
  if (plan.split('\n')[0].trim() !== 'Start: approved by the user') {
    return deny(
      `The first line of ${path.join(state.dir, 'plan.md')} is not "Start: approved by the user". Nobody is spawned ` +
        `before the user approves the start. Finish the plan with the user, then ask with AskUserQuestion: one question, exactly ` +
        `"${require('./start.js').question(state.task)}", with the options "Start" and "Not yet". The plugin writes that line when the user picks Start; ` +
        `you never write it. If the user picked Start already and the line is unchanged, tell the user so in one line.`
    );
  }
  if (input.permission_mode === 'plan') {
    return deny(`This session is in plan mode, and a teammate spawned now would start in plan mode and could not work. Leave plan mode first, then spawn the ${byName}.`);
  }
  // Beyond the first pair a teammate is one the plan names: nobody the user did not approve with the plan.
  if (!staffed(state.dir).includes(byName)) {
    return deny(
      `plan.md names no ${byName}. Beyond the first engineer and QA a teammate is spawned only when a part or a plan change in ` +
        `${path.join(state.dir, 'plan.md')} carries the line "${byType === 'qa' ? 'QA' : 'Engineer'}: ${byName}" ("More than one engineer or QA", in ${rulesFile('more-roles')}). ` +
        `Without such a line the team is name "${TEAM_NAME.engineer}", subagent_type "crew:engineer" and name "${TEAM_NAME.qa}", subagent_type "crew:qa".`
    );
  }
  if (laidOff(state.dir).includes(byName)) {
    return deny(
      `${byName} is laid off on this task (${path.join(state.dir, 'layoffs.md')}). It is spawned again only when the user ` +
        `brings it back: the line "${byName}: back" in that file, written by the user or on their word.`
    );
  }
  // In its own pane nothing else tells a teammate which one it is.
  if (!new RegExp(`^[ \\t]*Name on the team: ${byName}[ \\t]*$`, 'm').test(String(call.prompt))) {
    return deny(`The prompt of ${byName} needs this line, so that it knows its name and its files: Name on the team: ${byName}`);
  }
  const members = teamMembers(input.session_id, env);
  // A team spawned before 0.20.0 has its first engineer and QA under the bare role name, on the same files.
  if (byName === TEAM_NAME[byType] && members.includes(byType)) {
    return deny(
      `"${byType}" is on the team: it is this team's ${byName} under its name from before 0.20.0, and works on the same files. ` +
        `Stop it first (TaskStop with task_id "${byType}"), then spawn ${byName} once.`
    );
  }
  if (members.includes(byName)) {
    return deny(
      `${byName} is already on the team. Message it by that name instead of spawning a second one. If its pane ` +
        `is gone or it no longer answers, stop it first (TaskStop with task_id "${byName}"), then spawn it once.`
    );
  }
  // Last, so that a spawn refused for another reason is not sent back twice.
  const { model, effort = MATE_EFFORT, bad } = mateChoice(state.dir, byName);
  if (bad !== undefined) return deny(`${badMates(state.dir, bad)} Then spawn ${byName} with it.`);
  if (call.effort !== effort || (call.model || undefined) !== model) {
    return deny(
      (model
        ? `${byName} runs on ${model} with ${effort} effort: the user's choice, in plan.md's "Teammates:" line. `
        : `${byName} runs on Opus 5.6 with ${effort} effort, whatever this session or this machine is set to: that is what plan.md says, or the default where it ` +
          `says nothing. The user's choice of another is its line "Teammates: <model> <effort>", above the first "## " heading. `) +
        `Spawn ${byName} again, the same call with effort "${effort}" and ${model ? `model "${model}"` : 'no model parameter'}` +
        `${(call.model || undefined) !== model ? ` (this one had ${call.model ? `model "${call.model}"` : 'no model'})` : ''}${call.effort !== effort ? ` (this one had ${call.effort ? `effort "${call.effort}"` : 'no effort'})` : ''}.`
    );
  }
  briefFor(state.dir, byName);
  return '';
}

// Only the lead asks the user. An engineer or QA session that reaches for the question
// dialog is sent to the lead instead; the lead and sessions without a role are untouched.
function onAskUser(input, env) {
  const state = readState(input.session_id, env);
  const mate = teamRole(input, state);
  if (mate) {
    const name = mateName(input, state);
    const file = name ? path.join(state.dir, `questions-${fileKey(name)}.md`) : `questions-${mate}.md in the task folder (questions-<your name>.md unless you are ${TEAM_NAME[mate]})`;
    return deny(
      `You are the ${mate} teammate of a crew. Only the lead asks the user. Do not put this ` +
        `question to the user, not in plain text either. If plan.md or the repo decides it, decide and carry on. ` +
        `Otherwise write it in ${file} and send team-lead a question notice (Questions, in the crew rules), ` +
        `then carry on with whatever does not depend on the answer.`
    );
  }
  if (!state) return '';
  if (state.role === 'lead') {
    // The start is asked in this dialog, and the plugin writes the approval from its answer (start.js).
    const no = require('./start.js').before(input, state);
    return no ? deny(no) : '';
  }
  return deny(
    `This session holds the ${state.role} role on task ${state.task}. Only the lead asks the user. ` +
      `Do not put this question to the user, not in plain text either. If plan.md or the repo decides it, ` +
      `decide and carry on. Otherwise write it in ${path.join(state.dir, `questions-${state.role}.md`)} and ` +
      `send the lead a question notice (Questions, in the crew rules), then carry on with whatever ` +
      `does not depend on the answer. If the lead cannot be reached, tell the user in one line which ` +
      `terminal to open.`
  );
}

// A path with its symlinks resolved as far as it exists, so /tmp and /private/tmp compare equal.
function real(p) {
  let rest = '';
  for (let cur = p; ; cur = path.dirname(cur)) {
    try {
      return path.join(fs.realpathSync(cur), rest);
    } catch {}
    if (path.dirname(cur) === cur) return p;
    rest = path.join(path.basename(cur), rest);
  }
}

// The lead plans and never does the work: it, and any subagent of its own, writes
// only the task files, its plan-mode plan and its memory. A shell command cannot be held
// this way (the lead needs the shell to read the diff); the role text holds that.
const WRITE_TOOLS = ['Edit', 'MultiEdit', 'Write', 'NotebookEdit'];
// The lead's close is open: QA passed, no plan change is open, and done.md is not written after the latest report.
// The clean-up notice for each name, as the lead sends it after the pass (rules/cleanup.md).
// The tmp folder is named by its full path: "tmp" alone could be the repo's own, or /tmp.
// Two forms (2.3.0). After a pass the role keeps what its next change uses again: its one workspace, one build folder
// for each configuration. At the close (the form the refusal of done.md gives) everything goes that no "Keep:" line names.
const cleanAsk = (part, closing = false) =>
  (closing
    ? `ask: clean up: the task closes. Stop what you started; remove everything in ${part} that no "Keep:" line of plan.md names (a workspace only when nothing is only there), ` +
      `and the paths your ## Leftovers marks new and git ignores; `
    : `ask: clean up: the task passed. Stop what you started; review ${part} and your ## Leftovers: remove what no open or planned change needs, ` +
      `keep your one workspace and one build folder for each configuration; `) +
  `never the task's work, what plan.md asks for or keeps, or what was there before; no git clean and no clean or prune command of a tool; write this file; then send ` +
  `the lead one notice "ask: cleaned: <space freed>, <n> kept" (${rulesFile('cleanup')})`;
// A role's part of the work area: the folder that is there, named like its files or by its own name.
function partOf(dir, name) {
  const parts = require('./continue.js').partKeys(name).map((key) => path.join(require('./area.js').area(dir).path, key));
  return parts.find((p) => fs.existsSync(p)) || parts[0];
}
function cleanNotices(state, names, closing = false) {
  return names
    .map(
      (name) =>
        `${state.mode === 'team' ? name : nameRole(name)}:\n[crew] task=${state.task} from=lead to=${nameRole(name)}\n` +
        `file: ${path.join(state.dir, `cleanup-${fileKey(name)}.md`)}\n${cleanAsk(partOf(state.dir, name), closing)}`
    )
    .join('\n');
}

function closeNote(state) {
  let st;
  try {
    st = require('./continue.js').stage(state.dir);
  } catch {
    return '';
  }
  // A paused task closes nothing: the pause says to start no step.
  if (!st.passed || st.closed || require('./pause.js').pausedIn(state.dir)) return '';
  const owe = require('./continue.js').uncleaned(state.dir);
  const why = require('./continue.js').closeWhy(state.dir);
  const later = goal.ideas(state.dir);
  const work = require('./area.js').area(state.dir).path;
  return (
    `CREW CLOSE: QA passed task ${state.task} and no plan change is open, but the lead has not closed it. Before ` +
    `anything else: read qa-report.md and the diff against plan.md, and tick each "Done when" item they prove. If they do not match the plan, or an item is not proven, ` +
    `write a plan change instead and tell the user. If they match` +
    (owe.length
      ? `, the clean-up comes first: ${owe.join(', ')} ${owe.length > 1 ? 'have' : 'has'} not cleaned up${fs.existsSync(path.join(state.dir, 'done.md')) ? ' (done.md is there, and it does not close the task before each clean-up file is)' : ''}. Send each one its notice, unchanged and once: ` +
        `one you already sent it to in this conversation is at work, wait for its "cleaned" notice. One that is not on the team is spawned first, for the clean-up only.\n` +
        `${cleanNotices(state, owe)}\nWhen each clean-up file is there, run git status --short once more (a file of the diff that is gone: no done.md, tell the user),`
      : `${why ? ` (done.md is there and does not close the task: ${why})` : ''},`) +
    ` measure the work area once (du -sh ${work}, in the background), ask the user about anything that is to stay there, and` +
    ` write ${path.join(state.dir, 'done.md')} with the first line "Done: <date> <time> by the lead", then what was built, what was tested, what was ` +
    `cleaned up (space freed, what was kept and why), the line "On the drive: <size> in ${work}" while anything is left there, and what is left open. ` +
    `done.md is refused while the work area holds an entry that no "Keep:" line of plan.md covers; the refusal gives each role's closing notice. Then` +
    `${state.mode === 'team' ? ', stop every teammate (TaskStop, its name as task_id)' : ''}, and give the user the closing report.` +
    (later.length ? ` It ends with the Later list, ${goal.count(later)} in later.md: ask the user which one, if any, is the next task (/crew:new-task).` : '')
  );
}

// The file as a write tool's call would leave it.
const written = (call, text) =>
  typeof call.content === 'string'
    ? call.content
    : (call.edits || [call]).reduce(
        (now, { old_string: from, new_string: to, replace_all: all }) => (from ? (all ? now.split(from).join(to) : now.replace(from, () => to)) : now || to),
        text
      );

function onWrite(input, env) {
  // A "done" or a pass waits for the role's part of the work area (continue.js). By the file: whoever writes it is held.
  const target = (input.tool_input || {}).file_path;
  if (typeof target === 'string' && target) {
    const at = real(path.resolve(safeCwd(input.cwd) || process.cwd(), target));
    const { ownerOf, finishRefusal, read } = require('./continue.js');
    if (ownerOf(path.basename(at)) && fs.existsSync(path.join(path.dirname(at), 'plan.md'))) {
      const before = read(path.dirname(at), path.basename(at));
      const no = finishRefusal(path.dirname(at), path.basename(at), before, written(input.tool_input, before || ''));
      if (no) return deny(no);
    }
  }
  // An engineer's or QA's edit of product code, in the checkout or in a workspace, waits for the lead's approval of its
  // checklist (mates.js).
  const wait = require('./mates.js').gate(input, env);
  if (wait) return deny(wait);
  const state = readState(input.session_id, env);
  if (!state || state.role !== 'lead' || teamRole(input, state)) return '';
  const call = input.tool_input || {};
  const raw = call.file_path || call.notebook_path;
  if (typeof raw !== 'string' || !raw) return '';
  const file = real(path.resolve(safeCwd(input.cwd) || process.cwd(), raw));
  const config = env.CLAUDE_CONFIG_DIR || path.join(os.homedir(), '.claude');
  const own = [state.dir, path.join(config, 'plans'), path.join(config, 'projects')].map(real);
  // In the work area (area.js) the lead writes only its own part and the mark: a teammate's part holds its workspace, and
  // that is product code. A folder outside the task folder is the task's only once the mark says so.
  let mark = '';
  try {
    if (path.basename(file) === require('./area.js').MARK) mark = fs.readFileSync(file, 'utf8');
  } catch {}
  const noMark = require('./continue.js').markRefusal(state.dir, file, written(call, mark));
  if (noMark !== null) return noMark ? deny(noMark) : '';
  const work = require('./area.js').area(state.dir);
  const at = path.isAbsolute(work.path) ? real(work.path) : '';
  // The task's own files are no part of a work area outside it: a line that names a folder around the task folder
  // (refused, but written past the hook) would otherwise keep the lead from taking that line out of plan.md.
  const task = real(state.dir);
  const ownFile = work.external && (file === task || file.startsWith(task + path.sep));
  if (at && !ownFile && (file === at || file.startsWith(at + path.sep))) {
    const mine = path.join(at, 'lead');
    const mark = path.join(at, require('./area.js').MARK);
    if (!work.marked) return deny(require('./continue.js').areaOwed(state.dir));
    if (file === mark) return '';
    if (file === mine || file.startsWith(mine + path.sep)) return '';
    const part = path.relative(at, file).split(path.sep)[0];
    const name = TEAMMATES.includes(part) ? TEAM_NAME[part] : nameRole(part) ? part : '';
    return deny(
      `${raw.slice(0, 300)} is in ${name ? `${name}'s part of the work area` : 'the work area'}: the lead writes only ${mine} and the mark (${mark}). ` +
        (name ? `Send ${name} what you need changed there.` : `What a role's part needs, that role writes.`)
    );
  }
  // The first plan.md of a new team task waits for the brainstorming skill (rules/requirements.md).
  if (file === path.join(real(state.dir), 'plan.md') && plansAnew(state) && !brainstormedIn(state.dir) && hasBrainstorming(env)) {
    return deny(
      `plan.md of task ${state.task} is written after the requirements are worked out with the user through the skill ${BRAINSTORM} (${rulesFile('requirements')}), ` +
        `and you have not invoked it. Invoke it now with the Skill tool, follow it with the user until the design is approved, then write plan.md. ` +
        `Only if that skill is not among your skills (the plugin is disabled here): tell the user once, work the task out the way that file describes, ` +
        `and first write ${path.join(state.dir, 'idle', 'no-brainstorming-skill')} with one line saying so.`
    );
  }
  // The skill was invoked: the design was also shown to the user on a page, or the task says why not (pages.js).
  if (file === path.join(real(state.dir), 'plan.md') && plansAnew(state) && hasBrainstorming(env) && require('./pages.js').owed(state.dir)) {
    return deny(
      `plan.md of task ${state.task} waits for a page: the user sees each confirmation on a page (${rulesFile('requirements')}), and none was shown for this task. ` +
        `Show the design on a page and ask for its approval again, then write plan.md. ${require('./pages.js').where(state.dir)} Only if the user wants no page, cannot open one where they sit, ` +
        `or this session was in plan mode: write ${require('./pages.js').noPageFile(state.dir)} with one line saying why, then write plan.md.`
    );
  }
  // The start needs a goal and a finish line, and a new plan change says what it is for (goal.js).
  if (file === path.join(real(state.dir), 'plan.md')) {
    const before = require('./continue.js').read(state.dir, 'plan.md');
    // The approval of the start is the plugin's to write, from the user's answer in the dialog (start.js).
    const no = require('./start.js').ownWrite(before, written(call, before || ''), state.task) || goal.refusal(before, written(call, before || ''), state.dir);
    if (no) return deny(no);
  }
  // The close waits for the finish line, then for the clean-up: done.md is refused while an engineer or QA that worked on the task owes its file.
  if (file === path.join(real(state.dir), 'done.md')) {
    const open = goal.openItems(state.dir);
    if (open) return deny(`Task ${state.task} is not closed yet: ${open}`);
    // Then for the work area (2.3.0): nothing stays that no "Keep:" line covers, and what stays is measured. The notice
    // here is the closing one: whoever owes a clean-up, or holds such an entry in its part, removes all of it.
    const cont = require('./continue.js');
    const owe = cont.uncleaned(state.dir);
    const no = owe.length ? '' : cont.closeRefusal(state.dir, written(call, cont.read(state.dir, 'done.md') || ''));
    if (owe.length || no) {
      const left = cont.closeLeft(state.dir);
      const roles = staffed(state.dir).filter((name) => owe.includes(name) || left.roles.includes(name));
      return deny(
        `Task ${state.task} is not closed yet: ` +
          (owe.length ? `${owe.join(', ')} ${owe.length > 1 ? 'have' : 'has'} not cleaned up (${rulesFile('cleanup')}), or built again since. ` : `${no} `) +
          (roles.length
            ? `Send each one its notice, unchanged:\n${cleanNotices(state, roles, true)}\n` +
              `Write done.md when each file is there with the first line "Cleaned: ...". One that is not on the team is spawned first, for the clean-up only. ` +
              `Only for one that cannot be brought back (stop it first, TaskStop, if the team still lists it), remove what is left of its part yourself and write its file yourself: first line ` +
              `"Cleaned: <date> <time> by the lead: not cleaned, <name> is gone", then the lines of its ## Leftovers, and tell the user what is still on the drive. `
            : '') +
          (left.rest.length ? `The lead removes itself, each by its full path and after a look at what it holds: ${cont.some(left.rest)}.` : '')
      );
    }
  }
  // A teammate that is on the team writes its own clean-up file: the lead's word that it cleaned up is no clean-up.
  const owner = state.mode === 'team' && path.dirname(file) === real(state.dir) && (/^cleanup-(.+)\.md$/.exec(path.basename(file)) || [])[1];
  if (owner) {
    const name = TEAMMATES.includes(owner) ? TEAM_NAME[owner] : owner;
    if (nameRole(name) && teamMembers(input.session_id, env).includes(name)) {
      return deny(`${name} is on the team and writes ${path.basename(file)} itself, after it has cleaned up. Send it the clean up notice (${rulesFile('cleanup')}) and wait for its "cleaned" notice.`);
    }
  }
  if (own.some((dir) => file === dir || file.startsWith(dir + path.sep))) return '';
  return deny(
    `This session is the lead of task ${state.task}. The lead plans, reviews and reports, ` +
      `and writes only in the task folder (${state.dir}); so does any subagent of its own. ${raw.slice(0, 300)} ` +
      `is not the lead's to change, even when the user asks directly. Do not make the change another ` +
      `way (a shell command, a script, a subagent). Write what is wanted into plan.md (after the start: as a ` +
      `plan change, "Plan changes" in the rules, if the goal needs it, else as a line in later.md) and notify the engineer` +
      `${state.mode === 'team' ? ' (by the name plan.md gives it)' : ''}, who makes it.`
  );
}

// After the team lead spawned the engineer or QA: show them, if no terminal does, and the progress board (panes.js).
function onSpawned(input, env) {
  if (input.tool_name !== 'Agent' || input.agent_id) return '';
  const state = readState(input.session_id, env);
  if (!state || state.mode !== 'team') return '';
  if (!nameRole((input.tool_input || {}).name)) return '';
  // The lead that spawned last is the task's live lead: the board reads the newest record (status.js).
  try {
    fs.utimesSync(statePath(input.session_id, env), new Date(), new Date());
  } catch {}
  const panes = require('./panes.js');
  // Each on its own: a board that cannot be opened must not take the PANES line with it.
  const quiet = (fn) => {
    try {
      return fn();
    } catch {
      return '';
    }
  };
  const text = [quiet(() => panes.show(env, {}, state.task)), quiet(() => panes.showBoard(env, state.dir, input.session_id))].filter(Boolean).join('\n');
  return text ? output('PostToolUse', text) : '';
}

// The lead's question dialog was answered: "Start" to the start question is the approval, and the plugin writes it (start.js).
function onAnswered(input, env) {
  const state = readState(input.session_id, env);
  if (!state || state.role !== 'lead' || teamRole(input, state)) return '';
  const note = require('./start.js').after(input, state);
  return note ? output('PostToolUse', note) : '';
}

// The brief of a role, made now so that there is a file to open, and how a note names it.
const briefFor = (dir, who) => `your brief, idle/${path.basename(require('./brief.js').write(dir, who))} in the task folder`;
// hooks.json sends only reads below a .crew folder here.
function onRead(input, env) {
  const state = readState(input.session_id, env);
  const mate = teamRole(input, state);
  // In its own pane a teammate's name is the one of the brief it read (mates.js); before that read it has none.
  const placed = mate && !input.agent_id ? require('./mates.js').who(input, env) : null;
  const name = mateName(input, state) || (placed && placed.name) || null;
  const no = require('./brief.js').onRead(input.tool_input || {}, name || mate || (!input.agent_id && state && state.role), Boolean(name || !mate));
  // A teammate in its own pane reads its brief: that places it (mates.js). The record never keeps the brief from being built.
  try {
    require('./mates.js').onBrief(input, env);
  } catch {}
  return no ? deny(no) : '';
}

// The lead's turn ended: the user sees the progress block when it is not the one they saw last. The model does not.
// The lead's turn ends while a step of its own is open: the reason that sends it back, or ''. Once for each step
// as it stands (idle/owed keeps those it was sent back for, while they are open): a lead that cannot do one now stops
// at its next try, and is still held to the others. Never a second lead of the task, and whatever goes wrong here,
// the turn ends as before.
function ownStep(state, st, sessionId, env) {
  try {
    const steps = goal.owed(state.dir, st, state.mode === 'team');
    if (!steps.length) return '';
    const marks = steps.map((s) => `${sessionId} ${s.key}`);
    const file = idleFile(state.dir, 'owed');
    const told = fs.existsSync(file) ? fs.readFileSync(file, 'utf8').split('\n').filter((m) => marks.includes(m)) : [];
    const step = steps[marks.findIndex((m) => !told.includes(m))];
    if (!step) return '';
    const others = require('./continue.js').otherLeads(state.dir, sessionId, env);
    if (others.length && !(state.mode === 'team' && require('./status.js').leadOf(state.dir, env) === sessionId)) return '';
    fs.writeFileSync(file, [...told, `${sessionId} ${step.key}`].join('\n'));
    return (
      `CREW: this turn does not end yet. On task ${state.task} a step of yours is open, ${step.text} ` +
      `Do it now, and only your own part: never the engineer's or QA's. If the user told you to hold it, or it waits for something only they can give, ` +
      `say so in one line and stop: you are not sent back twice for the same step.`
    );
  } catch {
    return '';
  }
}

function onStop(input, env) {
  const state = readState(input.session_id, env);
  if (!state || state.role !== 'lead' || input.agent_id || !approvedIn(state.dir)) return '';
  // A page server that outlived the task: the close is read from the files, since a lead writes done.md through the shell.
  if (fs.existsSync(path.join(state.dir, '.superpowers')) && require('./continue.js').stage(state.dir).closed) require('./pages.js').stopServers(state.dir);
  const { status, team } = require('./status.js');
  // The files and the team record only: no tmux and no transcripts at the end of each turn.
  const st = status(state.dir, state.mode === 'team' ? { members: team(input.session_id, env) } : {});
  const back = ownStep(state, st, input.session_id, env);
  if (back) return JSON.stringify({ decision: 'block', reason: back });
  const text = goal.progress(state.dir, st.rows);
  const file = idleFile(state.dir, 'progress');
  if (!text || (fs.existsSync(file) && fs.readFileSync(file, 'utf8') === text)) return '';
  fs.writeFileSync(file, text);
  return JSON.stringify({ systemMessage: `${state.task}\n${text}` });
}

// A teammate's turn ended. The time goes into the task folder, one file per teammate, for the progress board
// (status.js). Whose task it is, mates.js says: the lead's inside its terminal, the pane's own record otherwise.
// Never a refusal: that would keep the teammate working.
function onIdle(input, env) {
  if (!nameRole(input.teammate_name)) return '';
  const dir = require('./mates.js').atIdle(input, env);
  if (dir && fs.existsSync(dir)) fs.writeFileSync(idleFile(dir, input.teammate_name), '');
  return '';
}

function handle(input, env, deps = {}) {
  try {
    // A copy or fork takes its role over first; it is then told what a resumed session is told.
    const speaks = ['SessionStart', 'UserPromptSubmit'].includes(input.hook_event_name);
    let carried = input.hook_event_name !== 'TeammateIdle' && carryRole(input, env);
    // Taken over on another event (a tool call), where nothing can be said: the next prompt says it.
    const file = !input.agent_id && statePath(input.session_id, env);
    const rec = file && (carried || speaks) ? rawRecord(input.session_id, env) : null;
    const { carried: untold, ...plain } = rec || {};
    const own = untold && readState(input.session_id, env);
    if (!carried && own) carried = { ...own, ...untold };
    try {
      if (carried && !speaks) fs.writeFileSync(file, JSON.stringify({ ...plain, carried: { from: carried.from, wasRunning: carried.wasRunning } }));
      else if (own) fs.writeFileSync(file, JSON.stringify(plain));
    } catch {}
    if (carried) {
      const text = (out) => (out ? JSON.parse(out).hookSpecificOutput.additionalContext : '');
      const copyLine = carried.wasRunning
        ? `\nCOPY: the session this one was copied from, ${carried.from}, still runs with its own engineer and QA. They cannot be moved here: ` +
          `spawn your own now (if you cannot, tell the user to type /crew:continue here: it spawns them), and tell the user once to close that terminal and its engineer and QA panes. It has been told to stop its teammates.`
        : '';
      const start = (short) => text(onSessionStart({ ...input, source: 'resume', short }, env)).replace(/\n/, `${copyLine}\n`);
      const note = start(false);
      // The list of /crew:tasks takes the room that the short role text leaves, whatever the length of its paths.
      const said = input.hook_event_name === 'UserPromptSubmit' ? text(onPrompt(input, env, { plain: true, room: () => 9800 - start(true).length })) : '';
      // Together they can pass the cap that each one keeps: then the role text is pointed at.
      const both = [note.length + said.length > 9800 ? start(true) : note, said].filter(Boolean).join('\n\n');
      // The copy takes the old session's name, so that `claude --resume <task>-<role>` finds the one that holds the role.
      if (both && speaks) {
        const now = readState(input.session_id, env) || carried; // a crew command in this prompt may have opened another task
        return JSON.stringify({ hookSpecificOutput: { hookEventName: input.hook_event_name, sessionTitle: `${now.task}-${now.role}`, additionalContext: both } });
      }
    }
    // A session that let its task go is free for other work. It is told once, and again on resume and compaction; a crew
    // command typed there works. Lead actions on that task stay refused, below.
    const gone = !carried && !input.agent_id && leftTask(input.session_id, env);
    // Unless it writes a new hand-over under the same name (/crew:handoff).
    const left = gone && !require('./handover.js').drafts(gone.dir, input.session_id) ? gone : null;
    if (left && ['SessionStart', 'UserPromptSubmit'].includes(input.hook_event_name) && !/^\s*\/crew\b/.test(String(input.prompt || ''))) {
      const rec = rawRecord(input.session_id, env);
      if (wayBack(left) && !(rec.told && input.hook_event_name === 'UserPromptSubmit')) {
        fs.writeFileSync(statePath(input.session_id, env), JSON.stringify({ ...rec, told: true }));
        return output(input.hook_event_name, movedNote(left));
      }
    }
    // The old session of a task that moved to a copy: it is told so on every prompt and on every lead action.
    const moved =
      !carried && !input.agent_id && ['UserPromptSubmit', 'PreToolUse'].includes(input.hook_event_name) && (movedTo(input.session_id, env) || (input.hook_event_name === 'PreToolUse' && left));
    if (moved) {
      if (input.hook_event_name === 'UserPromptSubmit') return output('UserPromptSubmit', movedNote(moved));
      const call = input.tool_input || {};
      const raw = call.file_path || call.notebook_path;
      const inDir = (p) => moved.dir && typeof p === 'string' && p && real(path.resolve(safeCwd(input.cwd) || process.cwd(), p)).startsWith(real(moved.dir) + path.sep);
      const lead =
        input.tool_name === 'Agent'
          ? nameRole(call.name) || /^crew:(engineer|qa)$/.test(String(call.subagent_type || ''))
          : input.tool_name === 'SendMessage'
          ? Boolean(nameRole(call.to))
          : // What /crew:onboard has a session without a role write for the task's lead passes.
            WRITE_TOOLS.includes(input.tool_name) && inDir(raw) && !(left && /^before-crew-[a-z-]+\.md$/.test(path.basename(raw)));
      if (lead) return deny(movedNote(moved));
    }
    if (input.hook_event_name === 'TeammateIdle') return onIdle(input, env);
    if (input.hook_event_name === 'Stop') return onStop(input, env);
    if (input.hook_event_name === 'UserPromptSubmit') {
      const reply = onPrompt(input, env);
      // The plugin's own answer goes out as it is: a twin note or a new title waits for the next prompt.
      if (isAnswer(reply)) return reply;
      const rules = reply ? rulesAt(input, env, (JSON.parse(reply).hookSpecificOutput || {}).additionalContext) : '';
      const twin = twinNote(input, env, deps);
      // After name.js renamed the task, the session takes its new title with the user's next prompt.
      const named = !input.agent_id && readState(input.session_id, env);
      const title = named && named.retitle ? { sessionTitle: `${named.task}-${named.role}` } : null;
      if (title) {
        // The reply goes out either way: a record that cannot be written gives the title again next time.
        try {
          const file = statePath(input.session_id, env);
          const { retitle, ...rest } = JSON.parse(fs.readFileSync(file, 'utf8'));
          fs.writeFileSync(file, JSON.stringify(rest));
        } catch {}
      }
      if (!twin && !title && !rules) return reply;
      const out = reply ? JSON.parse(reply).hookSpecificOutput : { hookEventName: 'UserPromptSubmit' };
      const context = [twin, out.additionalContext, rules].filter(Boolean).join('\n\n');
      return JSON.stringify({ hookSpecificOutput: { ...out, ...title, ...(context ? { additionalContext: context } : {}) } });
    }
    if (input.hook_event_name === 'SessionStart') {
      // A new session that is no copy of a lead (2.2.0) gets only a line for the user, when a task of this repo has no
      // lead running. The model is told nothing and nothing is stored.
      if (input.source === 'startup') {
        const text = require('./continue.js').lostLine(input, env, deps);
        return text ? JSON.stringify({ systemMessage: text }) : '';
      }
      return onSessionStart(input, env);
    }
    if (input.hook_event_name === 'PostToolUse') return input.tool_name === 'AskUserQuestion' ? onAnswered(input, env) : onSpawned(input, env);
    if (input.hook_event_name === 'PreToolUse') {
      if (input.tool_name === 'Read') return onRead(input, env);
      // A paused task holds everyone first (pause.js); Bash comes to this hook only for that.
      const held = require('./pause.js').guard(input, env);
      if (!held && input.tool_name === 'Bash') {
        // A teammate in its own pane: the task whose brief it read (mates.js). Before that read every task of its repo is looked at.
        const own = readState(input.session_id, env) || require('./mates.js').who(input, env);
        const cwd = safeCwd(input.cwd) || process.cwd();
        require('./brief.js').onShell((input.tool_input || {}).command, () => (own && own.dir ? [own.dir] : taskHomes(cwd, env).flatMap((home) => list(home).map((task) => path.join(home, task)))));
      }
      if (held || input.tool_name === 'Bash') return held;
      if (input.tool_name === 'AskUserQuestion') return onAskUser(input, env);
      if (input.tool_name === 'Skill') return onSkill(input, env);
      if (WRITE_TOOLS.includes(input.tool_name)) return onWrite(input, env);
      return input.tool_name === 'Agent' ? onAgent(input, env) : onSendMessage(input, env);
    }
  } catch {
    // fall through: a broken hook must stay silent
  }
  return '';
}

module.exports = { cleanAsk, SESSION_RE, DOCTOR_PAUSE_ASK, teamRoleOf: teamRole, rosterOf: rosterIn, addressOf: address, listDir: list, denyWith: deny, WRITE_TOOL_NAMES: WRITE_TOOLS, realPath: real, taskPart, movedTo, safeCwd, nameRole, fileKey, TEAM_NAME, staffed, ROLES, TASK_RE, parseRoleCommand, parseTeamCommand, statePath, crewHome, repoRoot, inRepo, crewIgnore, oldTaskDir, taskDir, taskHomes, twinOf, idleFile, readState, teamMembers, teamBlock, folderNote, unnamedIn, COMMANDS, REMOVED, laidOff, spawnRequest, rulesFile, mateChoice, mateLine, adoptOpen, draftLine, writeLine, keepMark, brainstormedIn, handle };

if (require.main === module) {
  let raw = '';
  process.stdin.on('data', (d) => (raw += d));
  process.stdin.on('end', () => {
    try {
      process.stdout.write(handle(JSON.parse(raw), process.env));
    } catch {
      // bad input: print nothing
    }
    process.exitCode = 0;
  });
}
