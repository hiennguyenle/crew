#!/usr/bin/env node
// /crew:cleanup <task>: shows, and with --delete removes, what the plugin stored for
// one task: its folder (<repo>/.crew/<task>/, or ~/.crew/<repo>/<task>/ for an older task) and the
// role records of its sessions.
// Session transcripts belong to Claude Code and are never touched.
//
// usage: node cleanup.js --cwd <folder in the repo> [<task>] [--delete]

const fs = require('node:fs');
const path = require('node:path');
const goal = require('./goal.js');
const { TASK_RE, taskDir, taskHomes, twinOf, statePath, readState, staffed, repoRoot, realPath } = require('./role-hook.js');
const area = require('./area.js');
const partKeys = (name) => require('./continue.js').partKeys(name);

function list(dir) {
  try {
    return fs.readdirSync(dir, { withFileTypes: true });
  } catch {
    return [];
  }
}

function human(bytes) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

function firstLine(file) {
  try {
    return fs.readFileSync(file, 'utf8').split('\n')[0].trim().slice(0, 80);
  } catch {
    return '';
  }
}

// Every file under dir, as { name (relative), bytes }.
function filesIn(dir, prefix = '') {
  const out = [];
  for (const e of list(dir)) {
    // The work area (area.js) can hold whole source trees and builds: it is counted one level deep, never walked.
    if (!prefix && e.name === 'tmp') continue;
    const rel = prefix + e.name;
    if (e.isDirectory()) out.push(...filesIn(path.join(dir, e.name), `${rel}/`));
    else out.push({ name: rel, bytes: fs.lstatSync(path.join(dir, e.name)).size });
  }
  return out;
}

// Session ids whose stored role belongs to this task folder.
function recordsFor(dir, env) {
  const stateDir = path.dirname(statePath('x', env));
  return list(stateDir)
    .map((e) => e.name.replace(/\.json$/, ''))
    .filter((id) => {
      const state = readState(id, env);
      return state && state.dir === dir;
    });
}

function inspect(cwd, task, env) {
  if (typeof task !== 'string' || !TASK_RE.test(task)) return null;
  const dir = taskDir(cwd, task, env);
  // Belt and braces: a task folder is always directly inside the repo's .crew or its folder in the old home.
  if (!taskHomes(cwd, env).includes(path.dirname(dir))) return null;
  // lstat: a link is no task folder, and what it points at is not the plugin's to list or delete.
  const exists = fs.existsSync(dir) && fs.lstatSync(dir).isDirectory();
  const files = exists ? filesIn(dir) : [];
  // The work area: tmp/ in the folder, or the marked folder plan.md names. One without this task's mark is not the task's.
  const work = area.area(dir);
  // Never the checkout this was called for, or a folder that holds it, whatever carries the mark (area.js refuses such a
  // line where it can tell; here the checkout is known).
  if (work.external && path.isAbsolute(work.path) && [cwd, repoRoot(cwd)].some((p) => area.within(realPath(work.path), realPath(p)))) Object.assign(work, { marked: false, repo: true });
  const parts = exists ? [...staffed(dir).flatMap(partKeys), 'lead'] : [];
  // What a conversion run (/crew:doctor) that did not finish left next to the task, in either place: its stage and
  // its lock, and the original it set aside. The original goes only when the folder here is the converted
  // one (it still carries the run's mark); next to any other folder it may be the task itself.
  const beside = (kind) => taskHomes(cwd, env).map((home) => path.join(home, kind + task)).filter((p) => fs.lstatSync(p, { throwIfNoEntry: false }));
  const converted = exists && fs.existsSync(path.join(dir, '.crew-migrate'));
  const left = [...beside('.migrate-'), ...(converted ? beside('.migrated-') : []), ...beside('.migrating-')];
  const aside = converted ? [] : beside('.migrated-');
  return {
    task,
    dir,
    exists,
    // The same task name in the other place: it is unused while this folder exists, and listed once this one is gone.
    twin: exists ? twinOf(dir, cwd, env) : null,
    files,
    area: { ...work, entries: exists && work.marked ? area.all(dir, parts).length : 0 },
    left,
    aside,
    bytes: files.reduce((n, f) => n + f.bytes, 0),
    records: recordsFor(dir, env),
    plan: firstLine(path.join(dir, 'plan.md')),
    verdict: firstLine(path.join(dir, 'qa-report.md')),
  };
}

function tasksOf(cwd, env) {
  const names = new Set(taskHomes(cwd, env).flatMap((home) => list(home).filter((e) => e.isDirectory()).map((e) => e.name)));
  return [...names].map((name) => inspect(cwd, name, env)).filter((info) => info && info.exists);
}

function statusOf(info) {
  return `plan "${info.plan || 'no plan.md'}"; QA report "${info.verdict || 'no qa-report.md'}"`;
}

// What the answer says about the work area. Its size is not measured here: a hook has seconds.
function workLine(work) {
  const count = `${work.entries} ${work.entries === 1 ? 'entry' : 'entries'}`;
  const size = 'not measured: du -sh shows the size';
  if (!work.external) return work.entries ? [`Work area: ${work.path}, ${count} (${size}); it goes with the folder.`] : [];
  if (!work.marked) return [`Left alone: ${work.path} (plan.md names it as the work area, but ${work.repo ? 'it holds this checkout' : "it does not carry this task's mark"})`];
  return [`Also removed: ${work.path} (this task's work area, ${count}, ${size})`];
}

function describe(info) {
  if (!info.exists) {
    // The task as it was may be in there: never deleted from here.
    const all = [...info.aside, ...info.left];
    const cut = all.length ? ` A conversion run (/crew:doctor) that did not finish left ${all.join(', ')}: /crew:doctor, typed in the lead's terminal of the task, finishes or undoes that run.` : '';
    return `Nothing to clean up: ${info.dir} does not exist.${cut}`;
  }
  const n = info.records.length;
  return [
    `Folder: ${info.dir}`,
    ...info.files.map((f) => `  ${f.name}  ${human(f.bytes)}`),
    ...workLine(info.area),
    ...info.left.map((p) => `Also removed: ${p} (left by a conversion run (/crew:doctor) that did not finish)`),
    ...info.aside.map((p) => `Left alone: ${p} (a conversion run (/crew:doctor) set the task aside there, and it may be the task itself)`),
    ...(info.twin ? [`Also: ${info.twin} (the same task name in the other place; it is left alone, and listed once the folder above is removed)`] : []),
    `Total: ${human(info.bytes)} in ${info.files.length} file${info.files.length === 1 ? '' : 's'}, plus ${n} role record${n === 1 ? '' : 's'}.`,
    `Status: ${statusOf(info)}.`,
    ...(goal.ideas(info.dir).length ? [`Later list: ${goal.count(goal.ideas(info.dir))} in later.md that this task did not do. They go with the folder: name them to the user.`] : []),
  ].join('\n');
}

function describeTasks(cwd, env) {
  const tasks = tasksOf(cwd, env);
  if (!tasks.length) return 'No crew tasks are stored for this repo.';
  return ['Tasks stored for this repo:', ...tasks.map((t) => `  ${t.task}  ${human(t.bytes)}  ${statusOf(t)}`)].join('\n');
}

function remove(cwd, task, env) {
  const info = inspect(cwd, task, env);
  if (!info || !info.exists) return info;
  // A work area outside the folder goes only with this task's mark; a link never. It goes first, and its mark last: a
  // part that cannot be removed (a module cache is read-only) then still carries the mark, and the task folder is still
  // there, so the next run finds both. Listed whole, not as a hook lists it.
  const work = info.area;
  if (work.external && work.marked && fs.lstatSync(work.path, { throwIfNoEntry: false })?.isDirectory()) {
    const left = [];
    for (const name of fs.readdirSync(work.path)) {
      if (name === area.MARK) continue;
      try {
        fs.rmSync(path.join(work.path, name), { recursive: true, force: true });
      } catch (e) {
        left.push(`${path.join(work.path, name)} (${e.code || e.message})`);
      }
    }
    if (left.length) {
      work.failed = left.join(', ');
      return info;
    }
    fs.rmSync(work.path, { recursive: true, force: true });
    work.removed = true;
  }
  // No page server is left behind a folder that is gone (pages.js).
  require('./pages.js').stopServers(info.dir);
  fs.rmSync(info.dir, { recursive: true, force: true });
  for (const p of info.left) fs.rmSync(p, { recursive: true, force: true });
  for (const id of info.records) fs.rmSync(statePath(id, env), { force: true });
  // The last task takes the folder that held it along: .crew with the ignore file the plugin wrote, or the
  // repo's folder in the old home with its repo.txt. Anything else in there is not the plugin's, and the folder stays.
  const home = path.dirname(info.dir);
  const ours = (e) => e.name === 'repo.txt' || (e.name === '.gitignore' && e.isFile() && fs.readFileSync(path.join(home, e.name), 'utf8') === '*\n');
  if (list(home).every(ours)) fs.rmSync(home, { recursive: true, force: true });
  return info;
}

// The text the hook puts in front of the cleanup skill. It never deletes anything.
function note(cwd, argText, sessionId, env) {
  const arg = String(argText || '').trim();
  if (!arg) {
    return `CREW CLEANUP: no task name was given.\n${describeTasks(cwd, env)}\nDelete nothing. Ask the user which task to clean up; they rerun /crew:cleanup <task>.`;
  }
  const info = inspect(cwd, arg, env);
  if (!info) {
    return `CREW CLEANUP: "${arg.slice(0, 80)}" is not a valid task name (one word of letters, digits, dot, dash, underscore).\n${describeTasks(cwd, env)}\nDelete nothing.`;
  }
  if (!info.exists) return `CREW CLEANUP for task ${arg}\n${describe(info)}\n${describeTasks(cwd, env)}\nDelete nothing.`;
  const lines = [`CREW CLEANUP for task ${arg}`, describe(info)];
  const mine = readState(sessionId, env);
  // Deleting needs the user's confirmation, and only the lead may ask the user.
  if (mine && mine.role !== 'lead') {
    lines.push(
      `This session holds the ${mine.role} role, and only the lead asks the user, so it cannot get the ` +
        `confirmation a delete needs. Delete nothing. Tell the user to run /crew:cleanup ${arg} in the ` +
        `lead's terminal, or in a terminal that holds no role.`
    );
    return lines.join('\n');
  }
  if (mine && mine.dir === info.dir) {
    lines.push(`This session holds the ${mine.role} role on this task. Its role record is removed too.`);
  }
  // The command is handed over ready to run, so no path is built by hand.
  if (/^[A-Za-z0-9 _.,:@+=\/-]+$/.test(cwd) && /^[A-Za-z0-9 _.,:@+=\/-]+$/.test(__filename)) {
    lines.push(
      'Nothing has been deleted yet. After the user confirms, run exactly this, once:',
      `node "${__filename}" --cwd "${cwd}" ${arg} --delete`
    );
  } else {
    lines.push('Nothing has been deleted. The folder path has unusual characters, so no command is offered: tell the user to delete the folder above themselves.');
  }
  return lines.join('\n');
}

module.exports = { inspect, describe, remove, note };

if (require.main === module) {
  const args = process.argv.slice(2);
  const at = args.indexOf('--cwd');
  const cwd = at >= 0 ? args[at + 1] : process.cwd();
  const doDelete = args.includes('--delete');
  const [task] = args.filter((a, i) => !a.startsWith('--') && i !== at + 1);
  if (!task) {
    console.log(describeTasks(cwd, process.env));
  } else {
    const info = doDelete ? remove(cwd, task, process.env) : inspect(cwd, task, process.env);
    if (!info) {
      console.error(`"${task}" is not a valid task name.`);
      process.exitCode = 1;
    } else if (!info.exists) {
      console.log(describe(info));
    } else if (doDelete && info.area.failed) {
      console.error(
        `The work area of task ${task} could not be removed whole: ${info.area.failed}. Nothing else was removed: the task folder and the work area's mark are still there. ` +
          `Run /crew:cleanup ${task} again once what is left can be removed (a read-only folder is made writable first).`
      );
      process.exitCode = 1;
    } else if (doDelete) {
      const n = info.records.length;
      const work = info.area.removed ? `, and its work area ${info.area.path} (not measured)` : '';
      console.log(`Deleted ${info.dir} (${human(info.bytes)}, ${info.files.length} files) and ${n} role record${n === 1 ? '' : 's'}${work}.`);
    } else {
      console.log(describe(info));
    }
  }
}
