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

function paneOf(dir, role) {
  try {
    const { pane } = JSON.parse(fs.readFileSync(`${dir}/idle/seat-${role}.json`, 'utf8'));
    return typeof pane === 'string' && /^%\d+$/.test(pane) && alive(pane) ? pane : null;
  } catch {
    return null;
  }
}

// Returns { ok, text }: what to print, and whether it worked.
function seat(a, env) {
  const no = (text) => ({ ok: false, text: `CREW SEAT: ${text}` });
  const state = readState(a.session, env);
  if (!state || state.role !== 'lead') return no('this session holds no lead role on a crew task. Nothing was done.');
  if (state.mode === 'team') return no('on a team the teammates have their panes already: this is for a lead in three terminals. Nothing was done.');
  if (!env.TMUX) return no('this session is not inside tmux. For panes the user quits, runs tmux new -As crew, and inside it claude --resume <this session id>. Nothing was done.');
  if (!SEATS.includes(a.role)) return no('a pane is opened for the engineer or qa only. Nothing was done.');
  const pane = paneOf(state.dir, a.role);

  if (a.cmd === 'open') {
    if (pane) return no(`the ${a.role}'s pane ${pane} is still open. Nothing was done.`);
    if (a.resume !== undefined && !/^[0-9A-Za-z][0-9A-Za-z._-]{0,99}$/.test(a.resume)) return no(`"${String(a.resume).slice(0, 60)}" is not a session id. Nothing was done.`);
    const where = env.TMUX_PANE ? ['-t', env.TMUX_PANE] : [];
    const argv = ['claude', ...(a.resume ? ['--resume', a.resume] : [])];
    const id = tmux(['split-window', '-d', '-h', ...where, '-c', state.cwd, '-P', '-F', '#{pane_id}', ...argv]).trim();
    fs.writeFileSync(idleFile(state.dir, `seat-${a.role}.json`), JSON.stringify({ pane: id, resume: a.resume || null }));
    return { ok: true, text: `CREW SEAT: the ${a.role} opened in pane ${id}${a.resume ? `, resuming session ${a.resume}` : ''}. Next: type its role command there, /crew:${a.role} ${state.task}.` };
  }
  if (!pane) return no(`the ${a.role} has no pane open. Open it first. Nothing was done.`);
  const screen = () => tmux(['capture-pane', '-p', '-J', '-t', pane, '-S', '-40']).replace(/\s+$/, '');
  if (a.cmd === 'peek') return { ok: true, text: `CREW SEAT: the last lines of the ${a.role}'s pane ${pane}:\n${screen()}` };
  if (a.cmd === 'type') {
    const text = typeof a.text === 'string' ? a.text : '';
    if (!text.trim() || text.length > MAX || /[\x00-\x1f\x7f]/.test(text)) {
      return no(`only one line of 1 to ${MAX} plain characters is typed. Nothing was done.`);
    }
    const last = screen().split('\n').slice(-15).join('\n');
    if (DIALOG.test(last)) {
      return no(`the ${a.role}'s pane asks the user something (a permission prompt or a dialog): tell the user to answer it in pane ${pane}. Nothing was typed.`);
    }
    tmux(['send-keys', '-t', pane, '-l', text]);
    tmux(['send-keys', '-t', pane, 'Enter']);
    return { ok: true, text: `CREW SEAT: typed into the ${a.role}'s pane ${pane}: ${text}` };
  }
  return no('the command is open, peek or type. Nothing was done.');
}

module.exports = { seat, DIALOG };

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
