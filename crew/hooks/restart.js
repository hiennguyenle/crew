// /crew:restart relaunches a team's lead, so a Claude Code update ("Restart to update") takes effect. The lead pauses
// the team, stops each teammate, then runs:
//   node restart.js <task folder> <lead session id>
// Inside tmux it replaces the lead's own pane, a few seconds later (the lead's last reply first), with a fresh
// `claude '/crew:continue <task>'`: that lead takes the task over, ends the pause and spawns the team again from the
// task files. Outside tmux it prints the two steps for the user. Either way this session gives the lead role up.

const fs = require('node:fs');
const path = require('node:path');
const { spawn, spawnSync } = require('node:child_process');

const sh = (t) => `'${String(t).replace(/'/g, `'\\''`)}'`;
const say = (line) => process.stdout.write(`${line}\n`);

function restart(dir, sessionId, env = process.env) {
  const { statePath, readState } = require('./role-hook.js');
  dir = path.resolve(dir || '');
  const task = path.basename(dir);
  if (!fs.existsSync(dir)) return { failed: `${dir} is no task folder.` };
  if (!require('./pause.js').pausedIn(dir)) return { failed: 'the task is not paused. Type /crew:restart again: it pauses the task first.' };
  const state = readState(sessionId, env);
  if (!state || state.role !== 'lead' || path.resolve(state.dir) !== dir) return { failed: `this session does not lead task ${task}.` };
  const repo = path.dirname(path.dirname(dir));
  const record = statePath(sessionId, env);
  const line = `/crew:continue ${task}`;
  const manual = `CLAUDE_CODE_EXPERIMENTAL_AGENT_TEAMS=1 claude ${sh(line)}`;
  // The claude on PATH now is the updated one; tmux's server may have another PATH, so it gets the full path.
  const claude = spawnSync('sh', ['-c', 'command -v claude'], { encoding: 'utf8', env }).stdout.trim();
  const pane = env.TMUX && env.TMUX_PANE;
  const here = pane && spawnSync('tmux', ['display-message', '-p', '-t', pane, '#{pane_id}'], { encoding: 'utf8', env }).stdout.trim() === pane;
  if (!here || !claude) {
    fs.rmSync(record, { force: true });
    return { manual: `cd ${sh(repo)} && ${manual}`, why: !pane ? 'this lead is not in tmux' : !here ? `tmux does not know pane ${pane}` : 'no claude on PATH' };
  }
  const delay = /^\d{1,3}$/.test(env.CREW_RESTART_DELAY || '') ? env.CREW_RESTART_DELAY : '5';
  // Its own session and process group: it outlives this command and the lead it replaces. As argv: no shell parses the names.
  const child = spawn(
    'sh',
    ['-c', 'sleep "$1"; rm -f "$2"; exec tmux respawn-pane -k -t "$3" -c "$4" env CLAUDE_CODE_EXPERIMENTAL_AGENT_TEAMS=1 "$5" "$6"', 'sh', delay, record, pane, repo, claude, line],
    { detached: true, stdio: 'ignore', env }
  );
  child.unref();
  return { pane, delay, repo, claude };
}

// The note /crew:restart puts in front of the lead: the pause, the stops, then the script as the last call.
function restartNote(sessionId, argText, env) {
  const { readState } = require('./role-hook.js');
  const state = readState(sessionId, env);
  const head = 'CREW RESTART';
  if (!state) return `${head}: this session holds no crew role, so there is nothing to restart. Do nothing. Tell the user to type /crew:restart in the lead's terminal of the task.`;
  if (state.role !== 'lead') return `${head}: this session holds the ${state.role} role on task ${state.task}. Only the lead restarts a task. Do nothing. Tell the user to type /crew:restart in the lead's terminal.`;
  if (state.mode !== 'team') {
    return (
      `${head}: task ${state.task} runs in three terminals, and /crew:restart restarts a team only. Do nothing. Tell the user: ` +
      `in each terminal (lead, engineer, QA) type /exit, then claude --resume <that session's id> (the id is in /status); each one rejoins by itself.`
    );
  }
  const pause = require('./pause.js').pauseNote(sessionId, '', env).replace(/^CREW PAUSE: /, '');
  const repo = path.dirname(path.dirname(state.dir));
  return [
    `${head}: the user relaunches Claude Code for task ${state.task} (an update waits for a restart). First the pause: ${pause}`,
    '',
    `When every teammate has replied "paused" (or after a few minutes, they are held anyway), stop each teammate (TaskStop, its name as task_id). ` +
      `Then, as your last tool call, run once with the Bash tool:`,
    `  cd ${sh(repo)} && node ${sh(__filename)} ${sh(state.dir)} ${sh(sessionId)}`,
    `If it prints RESTARTING: tell the user in one line that this pane restarts in a few seconds with the new version, and do nothing more. ` +
      `If it prints MANUAL: you no longer lead the task; give the user its two steps exactly. If it prints FAILED: tell the user why.`,
  ].join('\n');
}

module.exports = { restart, restartNote };

if (require.main === module) {
  const [dir, sessionId] = process.argv.slice(2);
  const r = restart(dir, sessionId);
  if (r.failed) {
    say(`FAILED: ${r.failed}`);
    process.exit(1);
  }
  if (r.manual) {
    say(`MANUAL: ${r.why}, so the user restarts it: 1) type /exit here; 2) run  ${r.manual}  in a terminal. The new lead goes on from the task files and spawns the team again.`);
  } else {
    say(`RESTARTING: in ${r.delay} s tmux pane ${r.pane} starts ${r.claude} '/crew:continue ${path.basename(path.resolve(dir))}' in ${r.repo}. The new lead goes on from the task files and spawns the team again.`);
  }
}
