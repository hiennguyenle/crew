// The line at exit (2.2.0). When a session ends, Claude Code shows nothing of a hook but its error stream with exit
// code 2, and gives all exit hooks 1.5 s together. A lead whose task is not finished sees how to bring the crew back:
// Claude Code's own line names the session, not /crew:continue. Everyone else leaves in silence, and nothing that goes
// wrong here may hold up or mark the exit: any error ends in exit code 0 with no output.
const fs = require('node:fs');

function exitLine(input, env) {
  // /clear and a switch to another session end this one too; the terminal stays.
  if (!input || ['clear', 'resume'].includes(input.reason)) return '';
  // A teammate: inside the lead's terminal, or in a pane of its own.
  if (input.agent_id || /^crew:/.test(String(input.agent_type || ''))) return '';
  const { readState, statePath } = require('./role-hook.js');
  const state = readState(input.session_id, env);
  // A lead that let its task go (migrate, hand-over, restart, a copy that took it) holds no lead record.
  if (!state || state.role !== 'lead' || state.mode !== 'team') return '';
  // /crew:restart ends this lead and starts it again by itself.
  if (fs.existsSync(`${statePath(input.session_id, env)}.next`)) return '';
  if (!state.dir || !fs.existsSync(state.dir)) return '';
  const st = require('./continue.js').stage(state.dir);
  if (st.closed || st.teleported) return '';
  return `Crew task ${state.task} is not finished. To bring the crew back: claude --resume ${input.session_id}, then type /crew:continue`;
}

module.exports = { exitLine };

if (require.main === module) {
  let raw = '';
  process.stdin.setEncoding('utf8');
  process.stdin.on('data', (chunk) => (raw += chunk));
  process.stdin.on('end', () => {
    let line = '';
    try {
      line = exitLine(JSON.parse(raw), process.env);
    } catch {}
    if (!line) return;
    // Claude Code prints its own label first ("SessionEnd hook [...] failed:"): the line break gives the line a row of its own.
    process.stderr.write(`\n${line}\n`);
    process.exitCode = 2;
  });
}
