// Shows the engineer and QA of a team whose lead did not start inside tmux. With
// teammateMode "tmux" Claude Code then runs them in a tmux server of their own,
// claude-swarm-<pid of the lead>, which no terminal shows. After a spawn this opens a
// cmux split attached to that server, or hands the lead the command for the user. It
// types nothing into the lead's own terminal and changes nothing in the team.

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFileSync } = require('node:child_process');

const run = (cmd, args) => execFileSync(cmd, args, { encoding: 'utf8', timeout: 4000, stdio: ['ignore', 'pipe', 'ignore'] });
const pause = (ms) => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);

// 'remote': a terminal of `cmux ssh` (the lead runs on the far machine). 'local': a cmux tab.
function cmuxKind(env) {
  if (env.CMUX_TUI_TERMINAL_ID && env.CMUX_TUI_SOCKET) return 'remote';
  if (env.CMUX_SURFACE_ID && env.CMUX_WORKSPACE_ID) return 'local';
  return null;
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
function open(kind, socket, env, exec) {
  const attach = `exec tmux -L ${socket} attach`;
  if (kind === 'local') {
    exec(env.CMUX_BUNDLED_CLI_PATH || 'cmux', ['new-split', 'right', '--workspace', env.CMUX_WORKSPACE_ID, '--surface', env.CMUX_SURFACE_ID, '--command', attach, '--focus', 'false']);
    return;
  }
  const cmux = (...args) => exec('cmux-tui', ['--socket', env.CMUX_TUI_SOCKET, ...args, '--json']);
  const field = (json, key) => {
    const got = JSON.parse(json);
    const id = (got.value || got)[key];
    if (typeof id !== 'string' || !/^[a-z]+_[0-9a-f]+$/.test(id)) throw new Error(`no ${key}`);
    return id;
  };
  const pane = field(cmux('tab', field(cmux('terminal', env.CMUX_TUI_TERMINAL_ID, 'show'), 'tab_id'), 'show'), 'pane_id');
  const term = field(cmux('pane', pane, 'split', '--right'), 'terminal_id');
  cmux('terminal', term, 'write', '--text', `${attach}\n`);
  cmux('pane', pane, 'focus');
}

// Called after the team lead spawned a teammate. Returns the text for the lead, or ''.
function show(env, deps = {}) {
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
  if (kind) {
    try {
      open(kind, found.socket, env, exec);
      return (
        `PANES: a split to the right of this pane now shows the engineer and QA at work (a view of their tmux ` +
        `session). Tell the user in one line. Closing the split does not stop them, and this opens it again ` +
        `from any terminal on this machine: ${byHand}`
      );
    } catch {}
  }
  return (
    `PANES: the engineer and QA run in a tmux session of their own, which no terminal shows yet. Tell the ` +
    `user now, in one line, the command that shows them, typed in another terminal on this machine: ${byHand}`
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

module.exports = { show, showBoard, cmuxKind };
