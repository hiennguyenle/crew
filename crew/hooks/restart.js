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
  if (state.mode !== 'team') return { failed: 'the task runs in three terminals; /crew:restart restarts a team only.' };
  // Where the lead runs: its own checkout (a worktree stays a worktree), which also finds a task kept in the old home.
  const repo = state.cwd && fs.existsSync(state.cwd) ? state.cwd : path.dirname(path.dirname(dir));
  const record = statePath(sessionId, env);
  // The record stays as a mark that is no lead: no lead is running, and the folder stays vouched for, so the new
  // lead's /crew:continue asks nothing and ends the pause.
  const mark = JSON.stringify({ role: 'restarted', task, cwd: state.cwd, dir: state.dir, made: true });
  const line = `/crew:continue ${task}`;
  // The new claude gets the tmux server's environment: what points at this user's crew files goes with it.
  const keep = ['CLAUDE_CONFIG_DIR', 'CREW_HOME'].filter((k) => env[k]).map((k) => `${k}=${env[k]}`);
  // An assignment's name stays unquoted, or the shell takes the word for a command.
  const manual = `${['CLAUDE_CONFIG_DIR', 'CREW_HOME'].filter((k) => env[k]).map((k) => `${k}=${sh(env[k])} `).join('')}CLAUDE_CODE_EXPERIMENTAL_AGENT_TEAMS=1 claude ${sh(line)}`;
  // The claude on PATH now is the updated one; tmux's server may have another PATH, so it gets the full path.
  const claude = spawnSync('sh', ['-c', 'command -v claude'], { encoding: 'utf8', env }).stdout.trim();
  const pane = env.TMUX && env.TMUX_PANE;
  // The pane must be this lead's: its process is one of ours (a TMUX_PANE inherited from elsewhere is not).
  const pid = pane ? Number(spawnSync('tmux', ['display-message', '-p', '-t', pane, '#{pane_pid}'], { encoding: 'utf8', env }).stdout.trim()) : 0;
  const ours = pid > 1 && (env.CREW_RESTART_PANE_PID === String(pid) || require('./continue.js').ancestors().includes(pid));
  try {
    if (!ours || !claude) {
      fs.writeFileSync(record, mark);
      return { manual: `cd ${sh(repo)} && ${manual}`, why: !pane ? 'this lead is not in tmux' : !ours ? `tmux pane ${pane} does not run this lead` : 'no claude on PATH' };
    }
    fs.writeFileSync(`${record}.next`, mark);
  } catch (e) {
    return { failed: `the role record could not be written (${e.code || e.message}).` };
  }
  const delay = /^\d{1,3}$/.test(env.CREW_RESTART_DELAY || '') ? env.CREW_RESTART_DELAY : '5';
  // Its own session and process group: it outlives this command and the lead it replaces. As argv: no shell parses
  // the names. The mark replaces the record only once the pane is restarting; if tmux fails, this lead keeps its role.
  const child = spawn(
    'sh',
    ['-c', 'sleep "$1"; p="$2"; r="$3"; c="$4"; shift 4; tmux respawn-pane -k -t "$p" -c "$c" env "$@" && mv -f "$r.next" "$r"', 'sh', delay, pane, record, repo, ...keep, 'CLAUDE_CODE_EXPERIMENTAL_AGENT_TEAMS=1', claude, line],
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
