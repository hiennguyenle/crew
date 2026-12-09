#!/usr/bin/env node
// A three-terminal lead inside tmux opens, watches and nudges the engineer's and QA's sessions in panes
// next to its own. It never answers a permission prompt or a dialog for another session: that is the user's.
//   node seat.js open --session <lead id> --role engineer|qa [--resume <session id>]
//   node seat.js peek --session <lead id> --role engineer|qa
//   node seat.js type --session <lead id> --role engineer|qa --text <one line>

const fs = require('node:fs');
const { execFileSync } = require('node:child_process');
const { readState, idleFile } = require('./role-hook.js');

const SEATS = ['engineer', 'qa'];
const MAX = 300;
// What Claude Code shows when it waits for the user: a permission prompt, a numbered choice, a yes/no.
const DIALOG = /Do you want to|Would you like to|\(y\/n\)|\[y\/N\]|^\s*❯\s*\d+\.|^\s*\d+\.\s+Yes\b|Esc to cancel|Enter to confirm/im;

// Text that reads as an answer to a choice is never typed, whatever the pane shows.
const CHOICE = /^\s*(\d+|y|n|yes|no)\b/i;
const ESC = /\x1b\[[0-9;?]*[A-Za-z]/g;
// Claude Code's input line: ">" (or "❯") inside the box, with what is typed after it.
// After the prompt sign Claude Code draws a no-break space (2.1.340), older ones a plain space.
const INPUT = /^\s*[│|]?\s*[>❯](?:[ \u00a0](.*?))?\s*[│|]?\s*$/;

const tmux = (args) => execFileSync('tmux', args, { encoding: 'utf8', timeout: 4000, stdio: ['ignore', 'pipe', 'pipe'] });

function args(argv) {
  const got = { cmd: argv[0] };
  for (let i = 1; i < argv.length; i += 2) got[String(argv[i]).replace(/^--/, '')] = argv[i + 1];
  return got;
}

function alive(pane) {
  try {
    return tmux(['display-message', '-p', '-t', pane, '#{pane_id}']).trim() === pane;
  } catch {
    return false;
  }
}

const socketOf = (env) => String(env.TMUX || '').split(',')[0];
// Who a pane is: its server, its tmux session and its process. Pane ids restart at %0 on every server.
const identity = (pane, env) => {
  const [session, pid] = tmux(['display-message', '-p', '-t', pane, '#{session_id} #{pane_pid}']).trim().split(' ');
  return { socket: socketOf(env), session, pid };
};

// The role's pane, only if it is still the very pane that was opened, in the lead's own tmux session.
function paneOf(dir, role, env) {
  try {
    const got = JSON.parse(fs.readFileSync(`${dir}/idle/seat-${role}.json`, 'utf8'));
    if (typeof got.pane !== 'string' || !/^%\d+$/.test(got.pane) || !alive(got.pane)) return null;
    const now = identity(got.pane, env);
    const lead = identity(env.TMUX_PANE, env);
    const same = now.socket === got.socket && now.session === got.session && now.pid === String(got.pid) && now.session === lead.session;
    return same ? got.pane : null;
  } catch {
    return null;
  }
}

// The last 15 lines with text: a tall pane leaves blank lines under Claude Code's screen.
const tail = (raw) => raw.replace(ESC, '').replace(/\s+$/, '').split('\n').slice(-15).join('\n');

// The input line at the bottom of the pane, without what Claude Code shows dimmed (a placeholder), or null.
function inputLine(raw) {
  const lines = raw.replace(/\s+$/, '').split('\n').slice(-15);
  for (let i = lines.length - 1; i >= 0; i--) {
    const plain = lines[i].replace(/\x1b\[2m[\s\S]*?\x1b\[(?:0|22)?m/g, '').replace(ESC, '');
    const m = INPUT.exec(plain);
    if (m) return (m[1] || '').trim();
  }
  return null;
}

// Returns { ok, text }: what to print, and whether it worked.
function seat(a, env) {
  const no = (text) => ({ ok: false, text: `CREW SEAT: ${text}` });
  const state = readState(a.session, env);
  if (!state || state.role !== 'lead') return no('this session holds no lead role on a crew task. Nothing was done.');
  if (state.mode === 'team') return no('on a team the teammates have their panes already: this is for a lead in three terminals. Nothing was done.');
  if (!env.TMUX || !env.TMUX_PANE) return no('this session is not inside tmux. For panes the user quits, runs tmux new -As crew, and inside it claude --resume <this session id>. Nothing was done.');
  if (!SEATS.includes(a.role)) return no('a pane is opened for the engineer or qa only. Nothing was done.');
  if (typeof state.cwd !== 'string' || !state.cwd) return no('the role record has no folder to start in. Nothing was done.');
  const pane = paneOf(state.dir, a.role, env);

  if (a.cmd === 'open') {
    if (pane) return no(`the ${a.role}'s pane ${pane} is still open. Nothing was done.`);
    if (a.resume !== undefined && !/^[0-9A-Za-z][0-9A-Za-z._-]{0,99}$/.test(a.resume)) return no(`"${String(a.resume).slice(0, 60)}" is not a session id. Nothing was done.`);
    const argv = ['claude', ...(a.resume ? ['--resume', a.resume] : [])];
    const id = tmux(['split-window', '-d', '-h', '-t', env.TMUX_PANE, '-c', state.cwd, '-P', '-F', '#{pane_id}', ...argv]).trim();
    Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 500);
    if (!alive(id)) return no(`the pane closed at once: claude did not start there (is it on the PATH tmux gives a new pane?). Tell the user.`);
    fs.writeFileSync(idleFile(state.dir, `seat-${a.role}.json`), JSON.stringify({ pane: id, ...identity(id, env), resume: a.resume || null }));
    return { ok: true, text: `CREW SEAT: the ${a.role} opened in pane ${id}${a.resume ? `, resuming session ${a.resume}` : ''}. Next: type its role command there, /crew:${a.role} ${state.task}.` };
  }
  if (!pane) return no(`the ${a.role} has no pane open. Open it first. Nothing was done.`);
  const raw = () => tmux(['capture-pane', '-p', '-e', '-J', '-t', pane, '-S', '-40']);
  const screen = () => raw().replace(ESC, '').replace(/\s+$/, '').split('\n').slice(-40).join('\n');
  if (a.cmd === 'peek') return { ok: true, text: `CREW SEAT: the last lines of the ${a.role}'s pane ${pane}:\n${screen()}` };
  if (a.cmd === 'type') {
    const text = typeof a.text === 'string' ? a.text : '';
    if (!text.trim() || text.length > MAX || /[\x00-\x1f\x7f]/.test(text)) {
      return no(`only one line of 1 to ${MAX} plain characters is typed. Nothing was done.`);
    }
    if (CHOICE.test(text)) return no(`"${text.slice(0, 20)}" reads as an answer to a choice, and a choice in a pane is the user's. Nothing was typed.`);
    const asks = `the ${a.role}'s pane asks the user something (a permission prompt or a dialog), or shows no empty input line: tell the user to look at pane ${pane}.`;
    // Typed only into an empty input line with no dialog on screen; Enter only once the line holds exactly the text.
    const before = raw();
    if (DIALOG.test(tail(before)) || inputLine(before) !== '') return no(`${asks} Nothing was typed.`);
    tmux(['send-keys', '-t', pane, '-l', '--', text]);
    Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 150);
    const after = raw();
    if (DIALOG.test(tail(after)) || inputLine(after) !== text.trim()) {
      return no(`${asks} The text may stand in its input line, not sent: tell the user.`);
    }
    tmux(['send-keys', '-t', pane, 'Enter']);
    return { ok: true, text: `CREW SEAT: typed into the ${a.role}'s pane ${pane}: ${text}` };
  }
  return no('the command is open, peek or type. Nothing was done.');
}

module.exports = { seat, DIALOG, inputLine, tail };

if (require.main === module) {
  let out;
  try {
    out = seat(args(process.argv.slice(2)), process.env);
  } catch (e) {
    out = { ok: false, text: `CREW SEAT: tmux failed (${String(e.stderr || e.message).trim().split('\n')[0]}). Nothing more was done.` };
  }
  process.stdout.write(`${out.text}\n`);
  process.exitCode = out.ok ? 0 : 1;
}
