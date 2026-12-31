// Shows the engineer and QA of a team whose lead did not start inside tmux. With
// teammateMode "tmux" Claude Code then runs them in a tmux server of their own,
// claude-swarm-<pid of the lead>, which no terminal shows. After a spawn this opens a
// cmux split attached to that server, or hands the lead the command for the user. It
// types nothing into the lead's own terminal and changes nothing in the team.

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFileSync } = require('node:child_process');

const run = (cmd, args) => execFileSync(cmd, args, { encoding: 'utf8', timeout: 4000, stdio: ['ignore', 'pipe', 'pipe'] });
const pause = (ms) => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);

// 'remote': a terminal of `cmux ssh` (the lead runs on the far machine). 'local': a cmux tab.
function cmuxKind(env) {
  if (env.CMUX_TUI_TERMINAL_ID && env.CMUX_TUI_SOCKET) return 'remote';
  if (env.CMUX_SURFACE_ID && env.CMUX_WORKSPACE_ID) return 'local';
  return null;
}

// cmux 2's program with its socket. On a machine reached over ssh it is in ~/.local/bin, which the lead's PATH may
// not have. cmux names it.
function cmuxCli(env) {
  const own = path.join(env.HOME || os.homedir(), '.local', 'bin', 'cmux-tui');
  return [env.CMUX_TUI_CLI || (fs.existsSync(own) ? own : 'cmux-tui'), '--socket', env.CMUX_TUI_SOCKET];
}

// The lead is an ancestor of the hook's process, and its teammates' server carries its pid.
function swarm(exec, pid) {
  for (let i = 0; i < 6 && pid > 1; i++) {
    const socket = `claude-swarm-${pid}`;
    try {
      return { socket, shown: exec('tmux', ['-L', socket, 'list-clients']).trim() !== '' };
    } catch {}
    try {
      pid = Number(exec('ps', ['-o', 'ppid=', '-p', String(pid)]).trim());
    } catch {
      return null;
    }
  }
  return null;
}

// One split to the right of the lead's pane, running the attach; the focus stays with the lead.
// Returns the name it gave the split's tab ('' for none): without one, cmux titles the tab with the attach command.
function open(kind, socket, env, exec, task) {
  // The split's own shell may have another PATH than the lead.
  const found = String(env.PATH || '').split(path.delimiter).map((d) => path.join(d, 'tmux')).find((f) => path.isAbsolute(f) && fs.existsSync(f));
  const attach = `exec ${found ? `'${found.replace(/'/g, `'\\''`)}'` : 'tmux'} -L ${socket} attach`;
  if (kind === 'local') {
    exec(env.CMUX_BUNDLED_CLI_PATH || 'cmux', ['new-split', 'right', '--workspace', env.CMUX_WORKSPACE_ID, '--surface', env.CMUX_SURFACE_ID, '--command', attach, '--focus', 'false']);
    return '';
  }
  const [cli, ...at] = cmuxCli(env);
  const cmux = (...args) => exec(cli, [...at, ...args, '--json']);
  const field = (json, key) => {
    const got = JSON.parse(json);
    const id = (got.value || got)[key];
    if (typeof id !== 'string' || !/^[a-z]+_[0-9a-f]+$/.test(id)) throw new Error(`no ${key}`);
    return id;
  };
  const pane = field(cmux('tab', field(cmux('terminal', env.CMUX_TUI_TERMINAL_ID, 'show'), 'tab_id'), 'show'), 'pane_id');
  const made = cmux('pane', pane, 'split', '--right');
  cmux('terminal', field(made, 'terminal_id'), 'write', '--text', `${attach}\n`);
  // A cmux that cannot name a tab keeps its split.
  let name = '';
  try {
    if (task) {
      const tab = JSON.parse(made).value?.tab_id ? field(made, 'tab_id') : field(cmux('terminal', field(made, 'terminal_id'), 'show'), 'tab_id');
      cmux('tab', tab, 'rename', `${task} team`);
      name = `${task} team`;
    }
  } catch {}
  // cmux 2 leaves the focus where the user is; giving it to the lead would pull them out of another workspace.
  try {
    if (JSON.parse(cmux('pane', field(made, 'pane_id'), 'show')).focused) cmux('pane', pane, 'focus');
  } catch {}
  return name;
}

// Called after the team lead spawned a teammate. Returns the text for the lead, or ''. task: the task's name, for the tab.
function show(env, deps = {}, task = '') {
  if (env.TMUX) return '';
  const { exec = run, pid = process.ppid, wait = pause, tmp = os.tmpdir() } = deps;
  // The server comes up with the first teammate; give it a moment.
  let found = swarm(exec, pid);
  for (let i = 0; i < 3 && !found; i++) {
    wait(700);
    found = swarm(exec, pid);
  }
  // No server: the teammates run inside the lead's terminal. Clients: somebody is watching already.
  if (!found || found.shown) return '';
  // Both spawns come seconds apart, before the first view shows up as a client.
  const marker = path.join(tmp, `crew-panes-${found.socket}`);
  try {
    if (Date.now() - fs.statSync(marker).mtimeMs < 60_000) return '';
  } catch {}
  fs.writeFileSync(marker, '');
  const byHand = `tmux -L ${found.socket} attach`;
  const kind = cmuxKind(env);
  let why = '';
  if (kind) {
    try {
      const tab = open(kind, found.socket, env, exec, task);
      return (
        `PANES: a split to the right of this pane${tab ? `, in a tab named "${tab}",` : ''} now shows the engineer and QA at work (a view of their tmux ` +
        `session). Tell the user in one line. Closing the split does not stop them, and this opens it again ` +
        `from any terminal on this machine: ${byHand}`
      );
    } catch (e) {
      why = ` The split next to this pane failed; tell the user that too: ${String(e.stderr || e.message).replace(/\s+/g, ' ').trim().slice(0, 200)}`;
    }
  }
  return (
    `PANES: the engineer and QA run in a tmux session of their own, which no terminal shows yet. Tell the ` +
    `user now, in one line, the command that shows them, typed in another terminal on this machine: ${byHand}${why}`
  );
}

// After a spawn: which tmux server holds the teammates is written into the task folder, where the
// dashboard and the status-bar line read their panes. No board pane is opened any more (0.39.0): the
// first time, the lead is told to give the user the dashboard's command.
function showBoard(env, dir, sessionId, deps = {}) {
  if (!fs.existsSync(dir)) return '';
  const { exec = run, pid = process.ppid } = deps;
  const found = env.TMUX ? null : swarm(exec, pid);
  const where = env.TMUX && env.TMUX_PANE ? ['-S', env.TMUX.split(',')[0]] : found ? ['-L', found.socket] : [];
  // idleFile: the idle folder is made here, and never written through a link that came with the repo.
  const file = require('./role-hook.js').idleFile(dir, `.tmux-${sessionId}`);
  let before = null;
  try {
    before = fs.readFileSync(file, 'utf8');
  } catch {}
  if (before !== JSON.stringify(where)) fs.writeFileSync(file, JSON.stringify(where));
  return before === null
    ? `BOARD: the task's live dashboard (a kanban of its parts and changes, and who is working on what) opens in ` +
        `the browser. Tell the user now, in one line: /crew:status in this terminal gives its link.`
    : '';
}

module.exports = { show, showBoard, cmuxKind, cmuxCli };
