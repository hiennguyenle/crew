// /crew:migrate (Claude Code) and $crew migrate (Codex): a task changes tool on one machine, in one checkout.
// The lead being left pauses the team, writes handover.md, stops everyone and lets the task go: a mark in the folder.
// The session in the other tool then moves the folder into its own store and leads it. One rename: there is never a
// second copy, the file times the close check compares stay as they are, and the product files are not touched.
// /crew:handoff and $crew handoff end in that same state, for a team that comes later in either tool. In a session without
// crew they first make the task: that session writes a draft plan and what the next lead, engineer and QA need.
// Not to be confused with migrate.js, which converts a task from an older crew version (/crew:doctor).
//   node handover.js leave <task folder> <lead session id>      run by a Claude lead, as its last call
//   node handover.js take <Codex task folder> <session id>      run by a Claude session once the user said yes
//   node handover.js save <task name> <session id>              run twice by a Claude session without a role (/crew:handoff)

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createHash } = require('node:crypto');
const { execFileSync } = require('node:child_process');

const NOTE = 'handover.md';
// Lives as long as the pause it belongs to: pause.js removes it when the pause ends, on either side.
const MARK = '.handover.json';
const SIDES = {
  claude: { store: '.crew', name: 'Claude Code', migrate: '/crew:migrate', goOn: '/crew:continue', away: 'codex' },
  codex: { store: '.crew-codex', name: 'Codex', migrate: '$crew migrate', goOn: '$crew continue', away: 'claude' },
};
const LIST_MAX = 20;
const hook = () => require('./role-hook.js');
const records = () => require('../codex/store.js');

const json = (file) => {
  try {
    return fs.lstatSync(file).isFile() ? JSON.parse(fs.readFileSync(file, 'utf8')) : null;
  } catch {
    return null;
  }
};
const there = (file) => Boolean(fs.lstatSync(file, { throwIfNoEntry: false }));
const folder = (file) => Boolean(fs.lstatSync(file, { throwIfNoEntry: false })?.isDirectory());
const codexHome = (env) => path.resolve(env.CODEX_HOME || path.join(env.HOME || os.homedir(), '.codex'), 'crew');
// The checkout a session works in: a linked worktree has the same task folder and other product files.
function checkout(cwd) {
  try {
    return execFileSync('git', ['-C', cwd, 'rev-parse', '--show-toplevel'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], timeout: 2000 }).trim();
  } catch {
    try {
      return fs.realpathSync(cwd);
    } catch {
      return '';
    }
  }
}

// Where Codex keeps a task of a repo it cannot write to.
const fallback = (repo, task, env) => path.join(codexHome(env), 'fallback', createHash('sha256').update(repo).digest('hex'), task);
// What a tool keeps about its sessions, outside the repo: [{ file, rec }].
function sessionsOf(side, env) {
  const dir = side === 'claude' ? path.dirname(hook().statePath('x', env)) : codexHome(env);
  let names = [];
  try {
    names = fs.readdirSync(dir).filter((f) => f.endsWith('.json'));
  } catch {}
  return names.map((f) => ({ file: path.join(dir, f), rec: json(path.join(dir, f)) })).filter(({ rec }) => rec && typeof rec === 'object');
}
// A session on this machine ran this folder's task, so its approvals did not arrive with a clone. In Claude Code a
// session that merely joined such a folder has a record too: only one that made it ("made") counts.
const known = (side, dir, env) => sessionsOf(side, env).some(({ rec }) => rec.dir === dir && (side === 'codex' || rec.made === true));
// Where the work is: the checkout of the lead that let go, else of the last session that led the task.
function workedIn(side, dir, env) {
  const [led] = sessionsOf(side, env)
    .filter(({ rec }) => rec.dir === dir && rec.cwd && (side === 'codex' || ['lead', 'migrated', 'restarted'].includes(rec.role)))
    .sort((a, b) => fs.statSync(b.file).mtimeMs - fs.statSync(a.file).mtimeMs);
  const cwd = (json(path.join(dir, MARK)) || {}).cwd || (led && led.rec.cwd);
  return typeof cwd === 'string' && fs.existsSync(cwd) ? checkout(cwd) : '';
}
// The lead let go of it, and nobody took it up since.
const ready = (side, dir, env) => (json(path.join(dir, MARK)) || {}).from === side && require('./pause.js').pausedIn(dir) && known(side, dir, env);
// The session that is still writing this folder for /crew:handoff; '' for any other task. Nobody approved such a plan, whatever it says.
// The file may have come with a clone, and this goes into notes: nothing but a session id is passed on.
const draftBy = (dir) => {
  const by = folder(dir) && (json(path.join(dir, MARK)) || {}).by;
  return by ? (typeof by === 'string' && hook().SESSION_RE.test(by) ? by : 'unknown') : '';
};
// Whatever the first line of the plan says, nobody approved it.
function unapprove(dir) {
  const plan = path.join(dir, 'plan.md');
  if (fs.lstatSync(plan, { throwIfNoEntry: false })?.isFile() && require('./continue.js').stage(dir).approved) fs.writeFileSync(plan, fs.readFileSync(plan, 'utf8').replace(/^[^\n]*/, 'Start: not approved'));
}
// A session took the lead of a draft instead of finishing the hand-over: it is a task like any other now.
function claimDraft(dir) {
  if (!draftBy(dir)) return;
  unapprove(dir);
  fs.rmSync(path.join(dir, MARK), { force: true });
}
// Codex keeps the user's approval in its own record, not in the plan's first line alone.
const approvedIn = (side, dir) => !draftBy(dir) && require('./continue.js').stage(dir).approved && (side === 'claude' || (json(path.join(dir, '.owner.json')) || {}).approved === true);

// Why this task cannot change tool; '' when it can. The words go to the user.
function blocked(dir, env) {
  const store = path.dirname(dir);
  const from = path.basename(store) === SIDES.codex.store || dir.startsWith(codexHome(env) + path.sep) ? 'codex' : 'claude';
  const { away } = SIDES[from];
  const task = path.basename(dir);
  const repo = path.dirname(store);
  if (path.basename(store) !== SIDES[from].store) {
    return `the files of task ${task} are in ${dir}, not in the repo's ${SIDES[from].store}. ${from === 'claude' ? 'Type /crew:doctor in its lead\'s terminal: it moves them there.' : 'A task kept outside the repo cannot change tool.'}`;
  }
  if (away === 'claude' && !hook().inRepo(repo, env)) return `${path.join(repo, SIDES.claude.store)} cannot hold a task of this repo (it is a link, or the repo is the home folder).`;
  if (!folder(store) || !folder(dir)) return `${dir} is no task folder (a link is not followed).`;
  if (there(path.join(dir, 'teleported.md'))) return `task ${task} was moved to another machine. It goes on there.`;
  if (there(path.join(dir, '.incoming.json'))) return `task ${task} came from another machine and is not taken up yet. In Codex type $crew import ${task} first.`;
  const plan = fs.lstatSync(path.join(dir, 'plan.md'), { throwIfNoEntry: false });
  if (!plan || !plan.isFile()) return `task ${task} has no plan.md yet, so there is nothing to take over. Its lead writes one first, or start it in the other tool instead.`;
  if (from === 'claude' ? hook().unnamedIn(dir) : (json(path.join(dir, '.owner.json')) || {}).unnamed) return `task ${task} still has a working name. Confirm its name first.`;
  if (require('./continue.js').stage(dir).closed) return `task ${task} is closed. Start a new task in the other tool for what comes next.`;
  const old = away === 'codex' ? hook().staffed(dir).filter((name) => /-\d$/.test(name)) : [];
  if (old.length) return `its plan names ${old.join(' and ')}, names from an older crew version that Codex does not know. Type /crew:doctor in the lead's terminal: it converts them.`;
  const taken = [
    path.join(repo, SIDES[away].store, task),
    away === 'claude' ? hook().oldTaskDir(repo, task, env) : fallback(repo, task, env),
  ].find(there);
  if (taken && !there(path.join(taken, 'plan.md'))) return `a folder of that name without a plan is in the way: ${taken}. Look at what is in it, remove it, and type the command again.`;
  if (taken) return `${SIDES[away].name} has a task named ${task} already (${taken}). Remove or finish that one first; two tasks are never merged.`;
  return '';
}

// handover.md, written since the pause began.
function written(dir) {
  try {
    const note = fs.lstatSync(path.join(dir, NOTE));
    return note.isFile() && note.size > 0 && note.mtimeMs >= fs.statSync(path.join(dir, 'paused.md')).mtimeMs;
  } catch {
    return false;
  }
}
const WHAT =
  `what the user decided or asked for that plan.md does not say, what is open with them, what you were about to do next, ` +
  `commands that still run, and anything you learned that the files do not hold; no password, token or key, only where it is kept. The next lead has the task folder and none of this conversation`;

// --- /crew:handoff in a session without crew ---
const SEAT_ROLES = ['engineer', 'qa'];
const DRAFT = `Start: not approved
Base commit: (filled in at the hand-over)
Uncommitted at start: (filled in at the hand-over)

## Goal

TODO: what the user wants and why.

## Requirements and decisions

TODO: each requirement, each decision of the user, and what is out of scope.

## Before crew

TODO: what is done, as facts, with the files changed.

## Left to do

TODO: what is open, in order, and how to tell that it is done.
`;
// This session writes that folder now.
const drafts = (dir, sessionId) => Boolean(sessionId) && draftBy(dir) === sessionId;
// The folder of a typed name, spelled as on disk: a file system may ignore the case.
function named(side, cwd, task) {
  const store = path.join(hook().repoRoot(cwd), SIDES[side].store);
  if (!hook().TASK_RE.test(task || '')) return store;
  const names = there(path.join(store, task)) ? fs.readdirSync(store) : [];
  return path.join(store, names.includes(task) ? task : names.find((n) => n.toLowerCase() === task.toLowerCase()) || task);
}
// Why this tool's own continue command does not take the task here; '' when it can.
function notHere(side, dir, cwd) {
  const { name, goOn } = SIDES[side];
  const task = path.basename(dir);
  const handoff = side === 'claude' ? '/crew:handoff' : '$crew handoff';
  const by = draftBy(dir);
  if (by) {
    return (
      `task ${task} is a hand-over that was never finished, begun by session ${by}. Nothing was changed. The user resumes that session and types ${handoff} ${task} there. ` +
      `If it is gone, they type ${handoff} ${task} here: this session finishes it from the files.`
    );
  }
  const at = hook().safeCwd((json(path.join(dir, MARK)) || {}).cwd);
  const work = at && fs.existsSync(at) ? checkout(at) : '';
  return work && work !== checkout(cwd) ? `the work of task ${task} is in another checkout, ${work}. Nothing was changed. The user opens ${name} there and types ${goOn} ${task}.` : '';
}
// The user typed the hand-over's name in a session that did not begin it: that one is closed, and this one finishes.
function adoptDraft(side, dir, sessionId, env) {
  const by = draftBy(dir);
  if (side === 'claude' && require('./continue.js').running(by, env)) throw Error(`session ${by}, which began the hand-over of task ${path.basename(dir)}, is still running. Type the command there, or close it first.`);
  records().save(path.join(dir, MARK), { from: side, by: sessionId });
  return dir;
}
// Makes the task folder with the draft plan. Throws with the reason, and then there is no folder.
function openDraft(side, task, cwd, sessionId, env) {
  const { TASK_RE, COMMANDS, REMOVED, repoRoot, inRepo, crewIgnore, oldTaskDir } = hook();
  if (!TASK_RE.test(task) || COMMANDS.includes(task) || REMOVED.includes(task)) throw Error(`"${String(task).slice(0, 80)}" is no task name: letters, digits, dot, dash and underscore, and not the name of a crew command.`);
  const repo = repoRoot(cwd);
  const dir = path.join(repo, SIDES[side].store, task);
  const taken = () => Error(`task ${task} exists already in ${SIDES[side].name}. ${ready(side, dir, env) ? `It was handed over and waits: ${after(side, dir, cwd)}.` : 'Use another name.'}`);
  if (there(dir) || (side === 'codex' && there(fallback(repo, task, env)))) throw taken();
  if (side === 'claude' && (!inRepo(repo, env) || there(oldTaskDir(repo, task, env)))) throw Error(`${path.join(repo, SIDES.claude.store)} cannot hold a task of that name (it is a link, the repo is the home folder, or an old task has the name).`);
  if (there(path.dirname(dir)) && !folder(path.dirname(dir))) throw Error(`${path.dirname(dir)} is no plain folder.`);
  const cannot = (e) => Error(`${path.dirname(dir)} cannot be written (${e.message}), so there is no place for the files.`);
  try {
    crewIgnore(path.dirname(dir));
  } catch (e) {
    throw cannot(e);
  }
  try {
    fs.mkdirSync(dir);
  } catch (e) {
    // Two sessions at once: the other one has the name.
    throw e.code === 'EEXIST' ? taken() : cannot(e);
  }
  fs.writeFileSync(path.join(dir, 'plan.md'), DRAFT, { flag: 'wx' });
  const why = blocked(dir, env);
  if (why) {
    fs.rmSync(dir, { recursive: true });
    throw Error(why);
  }
  records().save(path.join(dir, MARK), { from: side, by: sessionId });
  return dir;
}
const toWrite = (dir) => {
  const task = path.basename(dir);
  const old = fs.existsSync(path.join(dir, NOTE)) || !/^TODO:/m.test(require('./continue.js').read(dir, 'plan.md') || '');
  return [
    ...(old ? ['Files from an earlier try are there. Read them, and bring each up to date with everything that happened since.'] : []),
    `Write these files in ${dir}. The next team has them, the code, and none of this conversation. Point at files of the repo instead of copying them. Write no password, token or key: say where it is kept.`,
    `- plan.md is there: replace each TODO line, keep its first three lines, and start no line with "Engineer:", "QA:" or "Teammates:".`,
    ...SEAT_ROLES.map((role) => `- ${hook().writeLine({ task, dir, role, key: role })}${role === 'qa' ? ' What was not tested, say so.' : ''}`),
    `- ${NOTE}: ${WHAT}. If the user named a model or effort for the engineers or QA, say it here.`,
  ].join('\n');
};
// What still keeps the draft from being handed over; [] when nothing does.
function unfinished(dir) {
  const { mateLine } = hook();
  const out = [];
  for (const name of ['plan.md', ...SEAT_ROLES.map((role) => `before-crew-${role}.md`), NOTE]) {
    const file = fs.lstatSync(path.join(dir, name), { throwIfNoEntry: false });
    if (!file || !file.isFile() || !file.size) out.push(`${name} is missing or empty`);
  }
  if (out.length) return out;
  const plan = fs.readFileSync(path.join(dir, 'plan.md'), 'utf8');
  if (!/^Start: not approved\r?\n/.test(plan)) out.push('the first line of plan.md must be "Start: not approved": the user approves the start with the new lead');
  if (/^TODO:/m.test(plan)) out.push('plan.md still has TODO lines');
  if (/^(Engineer|QA):/m.test(plan) || mateLine(dir) !== null) out.push('plan.md has a line that starts with "Engineer:", "QA:" or "Teammates:": the new lead decides those with the user');
  return out;
}
// The draft becomes a task that waits. Throws with what is missing, and then nothing changed.
function closeDraft(side, dir, cwd, env) {
  const missing = unfinished(dir);
  if (missing.length) throw Error(`${missing.join('; ')}.`);
  if (sessionsOf('claude', env).some(({ rec }) => rec.dir === dir && rec.role === 'lead') || there(path.join(dir, '.owner.json'))) throw Error('another session has taken this task up already.');
  const why = blocked(dir, env);
  if (why) throw Error(why);
  // Taken now, when this session has stopped: what it left uncommitted is the work the task goes on with.
  // Codex ends a hook after 10 seconds, so git gets less. What it cannot say is said to be unknown, never clean.
  const git = (at, ...args) => {
    try {
      return execFileSync('git', ['-C', at, ...args], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], timeout: 4000, maxBuffer: 1 << 28 }).trimEnd();
    } catch {
      return null;
    }
  };
  const top = git(cwd, 'rev-parse', '--show-toplevel');
  const mute = top === null && there(path.join(path.dirname(path.dirname(dir)), '.git'));
  const changed = top === null ? (mute ? null : '') : git(top, 'status', '--short');
  const lines = (changed || '').split('\n').filter(Boolean).map((l) => l.trim());
  const base = mute ? 'unknown, git gave no answer: run git rev-parse HEAD' : top === null ? 'none (not a git repo)' : git(top, 'rev-parse', '--verify', '-q', 'HEAD') || 'none (no commit yet)';
  const open = changed === null ? 'unknown, git status gave no answer: run it' : lines.length ? [...lines.slice(0, 100), ...(lines.length > 100 ? [`and ${lines.length - 100} more: run git status`] : [])].join(', ') : 'clean';
  const branch = top === null ? '' : git(top, 'rev-parse', '--abbrev-ref', 'HEAD');
  const file = path.join(dir, 'plan.md');
  const [first, ...rest] = fs.readFileSync(file, 'utf8').split(/\r?\n/);
  const body = rest.findIndex((l) => l.startsWith('## '));
  fs.writeFileSync(
    file,
    [
      first,
      `Base commit: ${base}`,
      `Uncommitted at start: ${open}`,
      `Draft: written by a session without crew, which worked in ${top || cwd}${branch ? `, branch ${branch}` : ''}. The lead completes this plan with the user, then removes this line.`,
      ...rest.filter((l, i) => (body >= 0 && i >= body) || !/^(Base commit|Uncommitted at start|Draft):/.test(l)),
    ].join('\n')
  );
  require('./pause.js').mark(dir);
  letGo(side, dir, cwd);
}

const letGo = (side, dir, cwd) => records().save(path.join(dir, MARK), { from: side, cwd, at: new Date().toISOString() });
// What the user types to go on with a task that waits, in either tool.
const after = (side, dir, cwd) => {
  const { away, name, goOn } = SIDES[side];
  const task = path.basename(dir);
  return `in ${checkout(cwd) || path.dirname(path.dirname(dir))} open ${SIDES[away].name} and type  ${SIDES[away].migrate} ${task}  or open ${name} and type  ${goOn} ${task}`;
};

const askedFile = (sessionId, env) => hook().statePath(sessionId, env).replace(/\.json$/, '.asked.json');

// The task folder, from the other tool's store into this one's. Throws with the reason, and then nothing moved.
function move(dir, env) {
  const why = blocked(dir, env);
  if (why) throw Error(why);
  const from = path.basename(path.dirname(dir)) === SIDES.codex.store ? 'codex' : 'claude';
  const to = SIDES[from].away;
  const target = path.join(path.dirname(path.dirname(dir)), SIDES[to].store, path.basename(dir));
  const approved = approvedIn(from, dir);
  hook().crewIgnore(path.dirname(target));
  // Both before the rename. A first line that nobody's approval stands behind must not read as one in the other tool.
  if (!approved) unapprove(dir);
  // Cut right after the rename, the task is one that $crew continue takes up.
  if (to === 'codex') records().save(path.join(dir, '.owner.json'), { released: true, host: os.hostname(), approved, brainstormed: true, unnamed: false });
  // A page server of the task serves the folder that moves: it goes first (pages.js).
  require('./pages.js').stopServers(dir);
  fs.renameSync(dir, target);
  // The old side's sessions, its dashboard, its pages and its marks. Codex sends only the task's own files to another machine.
  for (const name of ['idle', 'sessions.md', 'report.html', '.superpowers', MARK, ...(to === 'claude' ? ['.owner.json'] : [])]) fs.rmSync(path.join(target, name), { recursive: true, force: true });
  // A Claude session that is resumed later must not lead a task that left (Codex sees by itself that it is gone).
  if (from === 'claude') {
    for (const { file, rec } of sessionsOf('claude', env)) if (rec.dir === dir && rec.role !== 'migrated') records().save(file, { role: 'migrated', task: rec.task, cwd: rec.cwd, dir, ...(rec.made === true ? { made: true } : {}) });
  }
  return target;
}

// What typing migrate <task> in this tool means: { text } for the user, or the task that can be taken.
// ready: its lead let go of it. Otherwise the user must say that the old terminals are closed.
function offer(to, task, cwd, env) {
  const from = SIDES[to].away;
  const repo = hook().repoRoot(cwd);
  const store = path.join(repo, SIDES[from].store);
  const list = () => {
    let names = [];
    try {
      names = folder(store) ? fs.readdirSync(store).filter((n) => hook().TASK_RE.test(n) && folder(path.join(store, n))) : [];
    } catch {}
    const open = names.filter((n) => !blocked(path.join(store, n), env));
    if (!open.length) return `No task of ${SIDES[from].name} in this repo can come over.`;
    return [
      `Tasks of ${SIDES[from].name} that can come over, with ${SIDES[to].migrate} <task>:`,
      ...open.slice(0, LIST_MAX).map((n) => `  ${n}: ${ready(from, path.join(store, n), env) ? 'handed over, ready' : 'not handed over by its lead'}; ${require('./continue.js').stage(path.join(store, n)).text}`),
      ...(open.length > LIST_MAX ? [`  and ${open.length - LIST_MAX} more`] : []),
    ].join('\n');
  };
  if (!task) return { text: list() };
  if (!hook().TASK_RE.test(task)) return { text: `That is no task name. ${list()}` };
  const old = from === 'claude' ? hook().oldTaskDir(repo, task, env) : '';
  const dir = old && there(old) ? old : path.join(store, task);
  if (!there(dir)) {
    if (there(path.join(repo, SIDES[to].store, task))) return { text: `Task ${task} is in ${SIDES[to].name} already. Type ${SIDES[to].goOn} ${task} to take it up.` };
    return { text: `${SIDES[from].name} has no task named ${task} in this repo. ${list()}` };
  }
  const why = blocked(dir, env);
  if (why) return { text: `Task ${task} cannot come over: ${why}` };
  const work = workedIn(from, dir, env);
  if (work && work !== checkout(cwd)) return { text: `The work of task ${task} is in another checkout, ${work}. Open ${SIDES[to].name} there and type ${SIDES[to].migrate} ${task}. Nothing was moved.` };
  const by = from === 'claude' && draftBy(dir);
  if (by && require('./continue.js').running(by, env)) return { text: `Claude Code session ${by} is still writing the hand-over of task ${task}. Finish it there, or close that session first. Nothing was moved.` };
  const isReady = ready(from, dir, env);
  const live = require('./continue.js').runningIds(env);
  const busy =
    from === 'claude' &&
    sessionsOf('claude', env)
      .map(({ file }) => path.basename(file, '.json'))
      .map((id) => ({ id, state: hook().readState(id, env) }))
      .find(({ id, state }) => state && state.dir === dir && live.has(id));
  if (busy) {
    return {
      text:
        `Task ${task} has a Claude Code session that is running now: its ${busy.state.role}, ${busy.id}. Two teams on one task would write over each other, so nothing was moved. ` +
        `Type /crew:migrate in the lead's terminal, or close every terminal and pane of the task (lead, engineer, QA), then type ${SIDES[to].migrate} ${task} here again.`,
    };
  }
  return { task, dir, from, ready: isReady, approved: approvedIn(from, dir) };
}

const ARRIVED = (o, target) =>
  `CREW MIGRATE: task ${o.task} came over from ${SIDES[o.from].name}. Its folder is ${target} now: where a file of the task names a path under ${o.dir}, read this folder instead. ` +
  (o.ready
    ? `Read ${NOTE} in it first: the last session wrote it for you. `
    : `Its last session wrote no handover${fs.existsSync(path.join(target, NOTE)) ? `: ${NOTE} in it is from an earlier move or an unfinished one, and may be out of date` : ''}. Ask the user what was decided that the files do not say. `) +
  `Names of agents, tools or commands of ${SIDES[o.from].name} in those files do not apply here; the plan, the verdicts and the work do. ` +
  // Also a line that is valid in both tools ("high", "default"): it was said about the other one's models.
  (hook().mateLine(target) === null ? '' : `The "Teammates:" line of plan.md was chosen for ${SIDES[o.from].name}: before a spawn ask the user once which model and effort to use here, and rewrite it. `) +
  `Look at git status and the diff before you spawn anyone: work may be half done.`;

// Claude Code: what /crew:migrate or /crew:handoff (cmd) means in this session. { note }, or { task, dir, came } when this
// session takes the lead. The lead of a task does the same for both: it lets the task go.
function claudeNote(cmd, held, argText, input, env) {
  const { TASK_RE, teamMembers, nameRole, safeCwd } = hook();
  const arg = String(argText || '').trim();
  const head = `CREW ${cmd.toUpperCase()}`;
  const sh = (t) => `'${String(t).replace(/'/g, `'\\''`)}'`;
  const nothing = 'Take no role, spawn nobody and create nothing.';
  if (held && held.role !== 'lead') return { note: `${head}: this session holds the ${held.role} role on task ${held.task}. Only the lead hands a task over. Do nothing. Tell the user to type /crew:${cmd} in the lead's terminal.` };
  if (held) {
    const { task, dir } = held;
    const no = (why) => ({ note: `${head}: task ${task} stays here. Do nothing but tell the user why: ${why}` });
    if (arg && arg !== task) return no(cmd === 'handoff' ? `this session leads ${task}, and hands over only that one: /crew:handoff, without a name.` : `this session leads ${task}, and one session holds one task. To take ${arg.slice(0, 80)} over from Codex they open a new terminal and type /crew:migrate ${arg.slice(0, 80)} there.`);
    if (!fs.existsSync(dir)) return no(`the folder of task ${task} is gone (${dir}).`);
    if (held.mode !== 'team') return no(`it runs in three terminals, which this session cannot stop. They close all three, then type $crew migrate ${task} in Codex, or /crew:continue ${task} in a new Claude Code session: each asks them once and takes it from the files.`);
    if (held.ask) {
      return {
        note:
          `${head}: ASK FIRST. The folder of task ${task} was not made by a crew session on this machine, and it is not on record that the user said its plan and approvals are theirs. ` +
          `Ask them now, once. On a yes run  node ${sh(path.join(__dirname, 'pause.js'))} --lift ${sh(dir)} ${sh(input.session_id)}  once, and tell them to type /crew:${cmd} again. On a no, change nothing. Nothing was moved.`,
      };
    }
    if (!there(path.join(dir, 'plan.md'))) {
      // The next lead goes through this draft with the user, so it does not wait for the discussion that was cut short,
      // nor for the page that discussion would have shown.
      fs.writeFileSync(hook().idleFile(dir, 'brainstormed'), '');
      require('./pages.js').sayWhy(dir, 'handed over before a page was shown');
      return {
        note:
          `${head}: task ${task} has no plan.md yet, and the next lead starts from it. Write ${path.join(dir, 'plan.md')} now, as far as this conversation got: first line "Start: not approved", ` +
          `then the goal, the requirements, the user's decisions, and one line "TODO: ..." for each open point. Leave out what is not known, and approve nothing. Then tell the user to type /crew:${cmd} again.`,
      };
    }
    const why = blocked(dir, env);
    if (why) return no(why);
    const { pauseNote, HANDOVER_ASK } = require('./pause.js');
    const pause = pauseNote(input.session_id, '', env, new Date(), HANDOVER_ASK).replace(/^CREW PAUSE: /, '');
    const mates = teamMembers(input.session_id, env).filter((n) => nameRole(n));
    return {
      note: [
        `${head}: the user ${cmd === 'handoff' ? `hands task ${task} over to a new team, which takes it up later from the files, here or in Codex` : `moves task ${task} from Claude Code to Codex`}. First the pause: ${pause}`,
        '',
        mates.length
          ? `Read each standup file when its teammate has replied "paused". A busy one may have replied to the pause before it read your notice: without "## For the next session" in its file, wait for its next reply. ` +
            `When every file has that section (or after a few minutes, they are held anyway):`
          : 'Then:',
        `1. Write ${path.join(dir, NOTE)}, new: ${WHAT}.`,
        mates.length ? `2. Stop each teammate (TaskStop, its name as task_id): ${mates.join(', ')}.` : '',
        `${mates.length ? 3 : 2}. As your last tool call, run once with the Bash tool:`,
        `  node ${sh(__filename)} leave ${sh(dir)} ${sh(input.session_id)}`,
        `If it prints HANDED OVER: you no longer lead the task. Give the user its line and do nothing more on the task. If it prints FAILED: tell the user why and how to fix it; the task stays paused here.`,
      ]
        .filter(Boolean)
        .join('\n'),
    };
  }
  if (cmd === 'handoff') {
    const named = TASK_RE.test(arg);
    fs.mkdirSync(path.dirname(askedFile(input.session_id, env)), { recursive: true });
    records().save(askedFile(input.session_id, env), { role: 'asked', handoff: true });
    return {
      note: [
        `${head}: the user hands this session's work over to a crew team, which starts later from files you write now, here or in Codex. This session takes no crew role.`,
        '1. Finish the edit in hand. Start nothing new. Revert nothing. Commit nothing.',
        named ? `2. The task's name is ${arg}.` : `2. ${arg ? 'What the user typed is no task name. ' : ''}Ask the user once, with AskUserQuestion, for the task's name: suggest two or three short ones made from this work (letters, digits, dot, dash, underscore).`,
        '3. Run once with the Bash tool. It makes the task folder, or finds the one of an earlier try, and prints what to write there:',
        `  cd ${sh(safeCwd(input.cwd) || process.cwd())} && node ${sh(__filename)} save ${named ? sh(arg) : "'<name>'"} ${sh(input.session_id)}`,
        '4. Write the files, then run the same command again. If it prints HANDED OVER: give the user its line and do nothing more on this work. If it prints FAILED: do what it names if it is yours, and run it again; otherwise tell the user why.',
      ].join('\n'),
    };
  }
  if (env.CLAUDE_CODE_EXPERIMENTAL_AGENT_TEAMS !== '1') {
    return { note: `${head}: agent teams are switched off in this session (CLAUDE_CODE_EXPERIMENTAL_AGENT_TEAMS is not 1), so it cannot lead a task that comes over. Nothing was moved. ${nothing} Tell the user: /crew:doctor sets it up after they confirm; then they start Claude Code again and type the command again.` };
  }
  const cwd = safeCwd(input.cwd) || process.cwd();
  const o = offer('claude', arg, cwd, env);
  if (o.text) return { note: `${head}: ${o.text}\n${nothing} Show the user the text above.` };
  if (!o.ready) {
    // The take below runs only for a task whose move the user typed in this session. (No crew ran here before: no folder yet.)
    fs.mkdirSync(path.dirname(askedFile(input.session_id, env)), { recursive: true });
    records().save(askedFile(input.session_id, env), { role: 'asked', task: o.task, dir: o.dir });
    return {
      note:
        `${head}: ASK FIRST. The Codex lead of task ${o.task} has not handed it over${known('codex', o.dir, env) ? '' : ', and no Codex session of this machine is known to have run it, so its plan and approvals may have come with the repo'}. ` +
        `Nothing was moved. Ask the user once, with AskUserQuestion: are the task's Codex session and every command it started closed${known('codex', o.dir, env) ? '' : ', and are this plan and its approvals theirs'}? ` +
        `(If Codex can still answer, $crew migrate typed there is the better way: its lead writes down what it knows.) On a yes, run once with the Bash tool:\n` +
        `  cd ${sh(cwd)} && node ${sh(__filename)} take ${sh(o.dir)} ${sh(input.session_id)}\nand work from what it prints. On a no, do nothing more. ${nothing}`,
    };
  }
  try {
    const target = move(o.dir, env);
    return { task: o.task, dir: target, came: ARRIVED(o, target) };
  } catch (e) {
    return { note: `${head}: task ${o.task} did not come over: ${e.message} ${nothing} Tell the user why. If /crew:continue lists the task now, it moved before this failed: they type /crew:continue ${o.task}.` };
  }
}

module.exports = { codexHome, fallback, NOTE, MARK, SIDES, WHAT, ARRIVED, drafts, draftBy, named, claimDraft, notHere, adoptDraft, openDraft, toWrite, unfinished, closeDraft, blocked, written, letGo, after, move, offer, claudeNote };

if (require.main === module) {
  const { readState, statePath, teamMembers, nameRole, folderNote, teamBlock, repoRoot, keepMark } = hook();
  const env = process.env;
  const [what, given, sessionId, yes] = process.argv.slice(2);
  const fail = (why) => {
    process.stdout.write(`FAILED: ${why}\n`);
    process.exit(1);
  };
  const dir = path.resolve(given || '');
  const state = readState(sessionId, env);
  try {
    if (what === 'leave') {
      if (!state || state.role !== 'lead' || state.mode !== 'team' || path.resolve(state.dir) !== dir) fail(`this session does not lead the task of ${dir} with a team.`);
      if (state.ask) fail('it is not on record that the user said this plan and its approvals are theirs. Ask them; the user types the command again and the note says how a yes is recorded.');
      const why = blocked(dir, env);
      if (why) fail(why);
      if (!require('./pause.js').pausedIn(dir)) fail('the task is not paused. The user types /crew:handoff or /crew:migrate again: it pauses the task first.');
      if (!written(dir)) fail(`${path.join(dir, NOTE)} is missing or older than the pause. Write it (${WHAT}), then run this again.`);
      const left = teamMembers(sessionId, env).filter((n) => nameRole(n));
      if (left.length) fail(`${left.join(' and ')} ${left.length > 1 ? 'are' : 'is'} still on the team. Stop ${left.length > 1 ? 'them' : 'it'} (TaskStop), then run this again.`);
      const cwd = state.cwd || path.dirname(path.dirname(dir));
      letGo('claude', dir, cwd);
      records().save(statePath(sessionId, env), { role: 'migrated', task: state.task, cwd, dir, made: true });
      process.stdout.write(`HANDED OVER: this session no longer leads task ${state.task}. To go on, the user types: ${after('claude', dir, cwd)}.\n`);
    } else if (what === 'take') {
      const file = statePath(sessionId, env);
      if (!file) fail('no session id was given.');
      if (state) fail(`this session holds the ${state.role} role on task ${state.task} already.`);
      if (path.basename(path.dirname(dir)) !== SIDES.codex.store || path.dirname(path.dirname(dir)) !== repoRoot(process.cwd())) fail(`${dir} is no Codex task folder of this repo.`);
      if ((json(askedFile(sessionId, env)) || {}).dir !== dir) fail(`the user did not ask for this in this session. They type /crew:migrate ${path.basename(dir)} here.`);
      const o = offer('claude', path.basename(dir), process.cwd(), env);
      if (o.text) fail(o.text);
      const target = move(dir, env);
      fs.rmSync(askedFile(sessionId, env), { force: true });
      hook().keepMark(sessionId, target, env);
      // The user said the plan is theirs, so the folder counts as made here. The title follows with the next prompt.
      records().save(file, { role: 'lead', task: o.task, cwd: process.cwd(), dir: target, mode: 'team', made: true, retitle: true });
      process.stdout.write(
        `${folderNote(target, sessionId, true)}\n${ARRIVED(o, target)}\n${teamBlock(readState(sessionId, env))}\n` +
          `${require('./pause.js').takeover(require('./continue.js').block(o.task, target, sessionId, env, false), target, sessionId)}\n`
      );
    } else if (what === 'save') {
      const file = statePath(sessionId, env);
      if (!file) fail('no session id was given.');
      if (state) fail(`this session holds the ${state.role} role on task ${state.task}. Its lead types /crew:handoff.`);
      const asked = json(askedFile(sessionId, env)) || {};
      if (!asked.handoff) fail('the user did not ask for this in this session. They type /crew:handoff here.');
      const cwd = process.cwd();
      const draft = named('claude', cwd, given);
      // The first run after the command was typed only says what to write: files of an earlier try may be out of date.
      if (asked.listed !== given || !drafts(draft, sessionId)) {
        const by = given && !drafts(draft, sessionId) && draftBy(draft);
        if (by && yes !== 'adopt') {
          fail(
            `task ${given} is a hand-over that session ${by} began and never finished. Ask the user once, with AskUserQuestion: finish that one here (its session is closed, and the files in ${draft} are theirs: they may have come with the repo), or use another name? ` +
              `Only on a yes to both, to finish it, run the same command with  adopt  at its end; its files are there, so change only what you know better.`
          );
        }
        const made = by ? adoptDraft('claude', draft, sessionId, env) : drafts(draft, sessionId) ? draft : openDraft('claude', given, cwd, sessionId, env);
        records().save(askedFile(sessionId, env), { ...asked, listed: given });
        process.stdout.write(`${toWrite(made)}\nThen run the same command again.\n`);
      } else {
        closeDraft('claude', draft, cwd, env);
        fs.rmSync(askedFile(sessionId, env), { force: true });
        keepMark(sessionId, draft, env);
        records().save(file, { role: 'migrated', task: path.basename(draft), cwd, dir: draft, made: true });
        process.stdout.write(`HANDED OVER: task ${given} waits in ${draft}. This session is done with it: the user closes it, so that two sessions never change the same code. To go on, they type: ${after('claude', draft, cwd)}.\n`);
      }
    } else fail('usage: node handover.js leave|take <task folder> <session id>, or save <task name> <session id>');
  } catch (e) {
    fail(what === 'save' ? e.message : `${e.message} ${fs.existsSync(dir) ? 'Nothing was moved.' : `The folder has moved already: the user types ${SIDES.claude.goOn} ${path.basename(dir)} to take it up.`}`);
  }
}
