// The lead's alignment pages. The lead shows them with the page server of the superpowers brainstorming skill, run
// with the task folder as its project folder: a page is an html file in <task folder>/.superpowers/brainstorm/<id>/content/.
// What the plugin holds back is decided by the files alone: a lead writes them with any tool, the shell included.
const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

// The folders of the page server's sessions in a task folder; none where there is nothing to read.
function sessionsIn(dir) {
  const root = path.join(dir, '.superpowers', 'brainstorm');
  try {
    return fs
      .readdirSync(root, { withFileTypes: true })
      .filter((e) => e.isDirectory())
      .map((e) => path.join(root, e.name));
  } catch {
    return [];
  }
}
const changed = (file) => {
  try {
    return fs.statSync(file).mtimeMs;
  } catch {
    return 0;
  }
};

// The page files of a task folder, oldest first.
function pagesIn(dir) {
  const files = sessionsIn(dir).flatMap((session) => {
    try {
      return fs
        .readdirSync(path.join(session, 'content'))
        .filter((f) => f.endsWith('.html'))
        .map((f) => path.join(session, 'content', f));
    } catch {
      return [];
    }
  });
  return files.sort((a, b) => changed(a) - changed(b) || a.localeCompare(b));
}

// Where a task says, in one line, why it has no page.
const noPageFile = (dir) => path.join(dir, 'idle', 'no-page');

// A page was shown for the task, or the task says why there is none. An empty no-page file says nothing.
function shown(dir) {
  if (pagesIn(dir).length) return true;
  try {
    return /\S/.test(fs.readFileSync(noPageFile(dir), 'utf8'));
  } catch {
    return false;
  }
}

// The plugin says for the lead why the task has no page. A page, or a reason that is there already, stays.
function sayWhy(dir, why) {
  if (shown(dir)) return;
  try {
    fs.writeFileSync(require('./role-hook.js').idleFile(dir, 'no-page'), `${why}\n`);
  } catch {}
}
// A lead in plan mode can run nothing and write only its plan file, so it can neither show a page nor say why not.
const markPlanMode = (dir) => sayWhy(dir, 'plan mode: Claude Code lets a lead in plan mode run nothing, so no page could be shown');
// A sentence for a refusal: the one place where a page counts, as superpowers 7.0.2 lays its files out.
const where = (dir) =>
  `A page counts when it is an .html file in ${path.join(dir, '.superpowers', 'brainstorm')}${path.sep}<session>${path.sep}content, where the skill's page server puts it when it is started with --project-dir ${dir}.`;

// A page is still owed for the task: none was shown, no reason is given, and the lead did not say that the skill,
// and with it the page server, is missing in its session.
const owed = (dir) => !shown(dir) && !fs.existsSync(path.join(dir, 'idle', 'no-brainstorming-skill'));

// The command line of a process; '' when there is no such process or it cannot be read.
// shortcut: no ps (Windows) means no stop here, the server's own idle timeout ends it; upgrade if Crew ever runs there
function commandLine(pid) {
  try {
    const out = spawnSync('ps', ['-ww', '-p', String(pid), '-o', 'command='], { encoding: 'utf8', timeout: 2000 });
    return out.status === 0 ? String(out.stdout).trim() : '';
  } catch {
    return '';
  }
}
const runs = (pid) => {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
};

// Stops every page server of a task folder and says how many. Never throws. A process is signalled only after the
// check the skill's own stop script makes: the process of the pid file carries this session's instance id on its
// command line. A pid file whose process is gone or is another program is stale: the files go, nothing is signalled.
// shortcut: one SIGTERM and no wait, a hook must be quick; the skill's script waits two seconds and then kills, add that if a server is ever seen to survive
function stopServers(dir, { commandOf = commandLine } = {}) {
  let stopped = 0;
  for (const session of sessionsIn(dir)) {
    try {
      const file = (name) => path.join(session, 'state', name);
      if (!fs.existsSync(file('server.pid'))) continue;
      const text = (name) => fs.readFileSync(file(name), 'utf8').trim();
      const pid = /^\d{1,10}$/.test(text('server.pid')) ? Number(text('server.pid')) : 0;
      const id = fs.existsSync(file('server-instance-id')) && /^[A-Za-z0-9_-]{32,64}$/.test(text('server-instance-id')) ? text('server-instance-id') : '';
      const candidate = pid > 1 && pid !== process.pid && Boolean(id);
      const command = candidate ? commandOf(pid) : '';
      // It runs and cannot be looked at: not ours to judge. Its files stay for the skill's own stop script.
      if (candidate && !command && runs(pid)) continue;
      const ours = candidate && ` ${command} `.includes(` --brainstorm-server-id=${id} `);
      if (ours) process.kill(pid, 'SIGTERM');
      for (const name of ['server.pid', 'server-instance-id', 'server-info']) fs.rmSync(file(name), { force: true });
      fs.writeFileSync(file('server-stopped'), `${JSON.stringify({ reason: ours ? 'crew' : 'stale_pid', timestamp: Math.floor(Date.now() / 1000) })}\n`);
      if (ours) stopped += 1;
    } catch {}
  }
  return stopped;
}

module.exports = { pagesIn, noPageFile, shown, owed, sayWhy, markPlanMode, where, stopServers };
