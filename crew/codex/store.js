const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const { createHash, randomUUID } = require('node:crypto');
const { execFileSync } = require('node:child_process');
const { TASK_RE, repoRoot } = require('../hooks/role-hook');

// A record's text; null when it is not there.
function text(file) {
  const stat = fs.lstatSync(file, { throwIfNoEntry: false });
  if (!stat) return null;
  if (!stat.isFile()) throw Error('Unsafe record ' + file);
  return fs.readFileSync(file, 'utf8');
}
function read(file) {
  const raw = text(file);
  return raw === null ? null : JSON.parse(raw);
}
function save(file, data) {
  const tmp = file + '.' + randomUUID();
  fs.writeFileSync(tmp, JSON.stringify(data), { flag: 'wx', mode: 0o600 });
  fs.renameSync(tmp, file);
}
function folder(dir, create = false) {
  let stat = fs.lstatSync(dir, { throwIfNoEntry: false });
  if (!stat && create) {
    fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
    stat = fs.lstatSync(dir);
  }
  if (stat && !stat.isDirectory()) throw Error('Expected a real directory at ' + dir);
  return !!stat;
}
function within(root, file) {
  const rel = path.relative(root, file);
  return rel === '' || (!path.isAbsolute(rel) && rel !== '..' && !rel.startsWith('..' + path.sep));
}
function hostPid() {
  let pid = process.ppid;
  for (let i = 0; i < 4; i++) {
    const line = execFileSync('ps', ['-p', String(pid), '-o', 'ppid=,comm='], { encoding: 'utf8' }).trim();
    const [parent, ...name] = line.split(/\s+/);
    if (!['sh', 'bash', 'zsh', 'dash'].includes(path.basename(name.join(' ')))) break;
    pid = Number(parent);
  }
  return pid;
}
// When a file was last written, in ms: the time its process number went on record.
const written = (file) => {
  try {
    return fs.statSync(file).mtimeMs;
  } catch {
    return undefined;
  }
};
// With the time the number went on record, a process that started after it is another program's: the host went down in
// between. That is looked at before the signal, which a process of another user answers with EPERM.
function live(pid, since) {
  // Required late: the hooks folder loads this file too.
  if (Number(since) > 1e12 && !require('../hooks/continue').runningOf([{ pid, startedAt: since }]).length) return false;
  try {
    process.kill(pid, 0);
    return true;
  } catch (e) {
    if (e.code === 'ESRCH') return false;
    throw e;
  }
}
// Codex kills a hook at its time limit (hooks.json), wherever it is: holding the lock, between creating it and writing
// its number, or while it clears a dead holder's. What such a hook left is nobody's once every hook that could have
// made it is gone, so this is longer than any of those limits.
const STALE = 35000;
const stale = (file) => Date.now() - written(file) > STALE;
// A slot is an empty folder, so rmdir: what is not Crew's stays, and the hook says so.
const drop = (slot) => {
  try {
    fs.rmdirSync(slot);
  } catch (e) {
    if (e.code !== 'ENOENT') throw e;
  }
};
// Remove a lock that nobody holds. One hook clears at a time: it takes the slot with mkdir and looks at the lock
// again inside it, so the lock of a hook that took it meanwhile stays.
function clear(lock) {
  const was = text(lock);
  if (was === null) return;
  const holder = Number(was);
  const numbered = Number.isSafeInteger(holder) && holder > 1;
  // No number in it: its writer was killed between creating it and writing it (seen: 2 of about 1,100 killed hooks).
  // shortcut: such a lock is waited out for STALE, with "Crew is busy" until then; create the lock by link from a
  // temp file if that wait shows up in use.
  // The number on a lock that was just written is its writer's. Only an old lock's number can have gone to another
  // program, so only then is ps asked: a process is slow to start on a loaded host, and this runs early in the wait.
  if (numbered ? live(holder, stale(lock) ? written(lock) : 0) : !stale(lock)) return;
  const slot = lock + '.' + (numbered ? holder : 'empty');
  for (let tries = 0; ; tries++) {
    try {
      fs.mkdirSync(slot);
      break;
    } catch (err) {
      if (err.code !== 'EEXIST') throw err;
      // A slot is held for an instant. An old one is of a hook that was killed in it: without this, every later hook gave up.
      // shortcut: two hooks that take the same old slot in the same instant both go on, which is harmless unless a
      // third takes the lock between one's look at it and its removal; take the slot by rename if that ever shows.
      if (tries || !stale(slot)) return;
      drop(slot);
    }
  }
  try {
    if (text(lock) === was) fs.rmSync(lock, { force: true });
  } finally {
    drop(slot);
  }
}
// The ids of every worker this session led; null when one never reported its id. Codex may still run them.
const retired = (s) => {
  const ids = Object.values(s.team || {}).map((w) => w.id);
  return s.retired === null || !ids.every(Boolean) ? null : [...(s.retired || []), ...ids];
};
// What stays of a session that leads no task any more: it is free, its old workers are not. dir and cwd vouch for the task.
const detached = (s, dir = s.dir) => ({ detached: true, dir, cwd: s.cwd, generation: s.generation, retired: retired(s) });
function store(input, env) {
  const sid = input.session_id;
  if (!/^[a-zA-Z0-9_-]{1,128}$/.test(sid || '')) throw Error('Missing Codex session ID');
  const home = path.resolve(env.CODEX_HOME || path.join(env.HOME || os.homedir(), '.codex'));
  const db = path.join(home, 'crew');
  const file = path.join(db, sid + '.json');
  function project(repo) {
    const id = createHash('sha256').update(repo).digest('hex');
    const local = path.join(repo, '.crew-codex');
    const backup = path.join(db, 'fallback', id);
    const legacy = path.resolve(env.CREW_HOME || path.join(env.HOME || os.homedir(), '.crew'));
    for (const root of [local, db]) {
      for (const foreign of [legacy, path.join(repo, '.crew')]) {
        if (within(root, foreign) || within(foreign, root)) throw Error('Overlapping Crew storage');
      }
    }
    if (within(local, db) || within(db, local)) throw Error('Overlapping Codex storage');
    folder(path.join(db, 'fallback'));
    const roots = [local, backup];
    function locate(task, create = false) {
      if (!TASK_RE.test(task || '')) throw Error('Invalid task name');
      const found = roots.filter((r) => folder(r) && folder(path.join(r, task)));
      if (found.length > 1) throw Error('Two task folders exist. Resolve the duplicate first.');
      if (!found.length && !create) return null;
      if (found.length && create) throw Error('Task exists. Use $crew continue ' + task);
      let root = found[0];
      if (!root) {
        try {
          folder(local, true);
          const ignore = path.join(local, '.gitignore');
          if (!fs.lstatSync(ignore, { throwIfNoEntry: false })) fs.writeFileSync(ignore, '*\n', { flag: 'wx' });
          if (!fs.lstatSync(ignore).isFile() || !fs.readFileSync(ignore, 'utf8').split(/\r?\n/).includes('*'))
            throw Error('Unsafe .crew-codex/.gitignore');
          fs.accessSync(local, fs.constants.W_OK);
          root = local;
        } catch (e) {
          if (!['EACCES', 'EROFS', 'EPERM'].includes(e.code)) throw e;
          folder(backup, true);
          root = backup;
        }
        fs.mkdirSync(path.join(root, task), { mode: 0o700 });
      }
      return path.join(root, task);
    }
    function list() {
      return roots.flatMap((r) =>
        folder(r)
          ? fs
              .readdirSync(r, { withFileTypes: true })
              .filter((d) => d.isDirectory() && TASK_RE.test(d.name))
              .map((d) => d.name)
          : [],
      );
    }
    return { locate, list };
  }
  function load(cancelTransfer = false) {
    if (!folder(db)) return null;
    const s = read(file);
    if (!s) return null;
    const dir = s.detached ? null : project(s.repo).locate(s.task);
    if (!dir) {
      // Keep a tombstone so late worker calls cannot become unrestricted. The folder vanished: every worker is refused.
      // After a release by the lead only its own old workers are.
      const left = s.detached ? s : detached({ ...s, retired: null });
      if (!s.detached) save(file, left);
      if (input.agent_id && !(left.retired && !left.retired.includes(input.agent_id))) throw Error('Worker task is gone.');
      if (!s.detached) input.detachedTask = s.task;
      return null;
    }
    if (dir !== s.dir) throw Error('Codex task folder changed or disappeared');
    if (!cancelTransfer && fs.existsSync(path.join(s.dir, 'teleported.md')))
      throw Error('Task moved or pending. Check the destination before using $crew teleport cancel.');
    const owner = read(path.join(s.dir, '.owner.json'));
    if (owner?.token !== s.token) throw Error('Another lead now owns this task');
    if (input.hook_event_name && (owner.host !== os.hostname() || (owner.pid !== hostPid() && live(owner.pid, written(path.join(s.dir, '.owner.json'))))))
      throw Error('Another lead may still be active.');
    return s;
  }
  // What this session led before. A task it let go keeps its record, which vouches for that folder.
  function previous(dir) {
    const prev = read(file);
    if (prev?.detached && prev.dir && prev.dir !== dir) save(file.replace(/\.json$/, '.left.' + path.basename(prev.dir) + '.json'), prev);
    return prev;
  }
  // A task this session wrote down without leading it ($crew handoff): it waits for a lead, and this session vouches for it.
  function handOff(dir, cwd) {
    const prev = previous(dir);
    save(path.join(dir, '.owner.json'), { released: true, host: os.hostname(), approved: false, brainstormed: true, unnamed: false });
    save(file, { detached: true, dir, cwd, generation: prev?.generation || 0, retired: prev ? prev.retired || null : [] });
  }
  function claim(task, create, incoming = false) {
    const repo = repoRoot(input.cwd);
    const dir = project(repo).locate(task, create);
    if (!dir)
      throw Error('Unknown Codex task ' + task + (fs.existsSync(path.join(repo, '.crew', task)) ? '. Claude Code has one of that name. Use $crew migrate ' + task + '.' : ''));
    const elsewhere = !create && require('../hooks/handover').notHere('codex', dir, input.cwd);
    if (elsewhere) throw Error(elsewhere[0].toUpperCase() + elsewhere.slice(1));
    const owner = path.join(dir, '.owner.json'),
      old = read(owner);
    if (old?.closed) throw Error('Task closed. Use a new task for changes or $crew cleanup ' + task + '.');
    if (incoming) {
      const marker = path.join(dir, '.incoming.json');
      const plan = path.join(dir, 'plan.md');
      if (old || !read(marker)?.source || !fs.lstatSync(plan).isFile() || !require('../hooks/pause').pausedIn(dir))
        throw Error('Expected a paused transfer');
      const text = fs.readFileSync(plan, 'utf8');
      if (!/^Start: approved by the user\r?($|\n)/.test(text)) throw Error('Expected a transferred plan');
      fs.writeFileSync(plan, text.replace(/^Start: approved by the user/, 'Start: not approved'));
      fs.writeFileSync(path.join(dir, '.transferred'), '');
      fs.unlinkSync(marker);
    }
    if (!create && !old && !incoming) throw Error('Missing owner record. Refusing to take over this folder.');
    if (old && (old.host !== os.hostname() || (!old.released && live(old.pid, written(owner)))))
      throw Error('Another lead may still be active. Resume it or close it first.');
    if (fs.existsSync(path.join(dir, 'teleported.md'))) throw Error('Task moved to another host');
    const token = randomUUID();
    const prev = previous(dir);
    const s = {
      repo,
      dir,
      task,
      token,
      team: {},
      resumed: !create,
      // Codex never frees a worker's name within a session, so its next team has other names.
      generation: prev ? (prev.generation || 0) + 1 : 0,
      retired: !prev ? [] : prev.detached ? prev.retired || null : retired(prev),
      unnamed: !!old?.unnamed,
      approved: !!old?.approved,
      brainstormed: incoming || !!old?.brainstormed,
    };
    save(owner, { token, pid: hostPid(), host: os.hostname() });
    save(file, s);
    return s;
  }
  function update(s) {
    save(file, s);
    save(path.join(s.dir, '.owner.json'), {
      token: s.token,
      closed: !!s.closed,
      pid: hostPid(),
      host: os.hostname(),
      approved: s.approved,
      unnamed: s.unnamed,
      brainstormed: s.brainstormed,
      // One without an id never started: Codex may have refused its spawn.
      members: Object.values(s.team).filter((w) => w.id).map((w) => ({ name: w.name, isActive: w.active, activity: w.activity, ticks: w.ticks })),
    });
  }
  // Serialize worker and lead hooks. A hook that was killed cannot leave the others locked out (clear, above).
  function locked(fn) {
    folder(db, true);
    const lock = path.join(db, '.lock');
    for (let i = 0; i < 150; i++) {
      try {
        fs.writeFileSync(lock, String(process.pid), { flag: 'wx' });
        break;
      } catch (e) {
        if (e.code !== 'EEXIST') throw e;
        // At the start of the wait, for what was left before it, and once more for a holder that died during it. A
        // hook that looks only at the end of its wait is itself killed while it clears.
        if (i === 5 || i === 100) clear(lock);
        if (i === 149) throw Error('Crew is busy. Retry.');
        Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 10);
      }
    }
    try {
      return fn();
    } finally {
      fs.unlinkSync(lock);
    }
  }
  return { home, db, file, cwd: input.cwd, project, load, claim, handOff, update, locked };
}
module.exports = { detached, store, read, save, folder, within, live, STALE };
