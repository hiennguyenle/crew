// /crew:restart relaunches a team's lead, so a Claude Code update ("Restart to update") takes effect. The lead pauses
// the team, stops each teammate, then runs:
//   node restart.js <task folder> <lead session id>
// A few seconds later (the lead's last reply first) the lead's own terminal runs a fresh `claude '/crew:continue <task>'`,
// with the options the user gave the old one: that lead takes the task over, ends the pause and spawns the team again
// from the task files. In tmux the pane is replaced; in cmux the old claude is ended and the command typed at the shell
// it came from. Elsewhere nothing can type for the user, so it prints the two steps. This session gives the role up.

const fs = require('node:fs');
const path = require('node:path');
const { spawn, spawnSync } = require('node:child_process');

const sh = (t) => `'${String(t).replace(/'/g, `'\\''`)}'`;
const say = (line) => process.stdout.write(`${line}\n`);

// The options a new lead takes over from the old one's command line. Not the prompt, and not what picks a session
// (--resume, --worktree and the like).
const FLAG = /^--(allow-)?dangerously-skip-permissions$|^--(verbose|chrome|no-chrome|ide|strict-mcp-config)$/;
const ONE = /^(-n|--(name|model|effort|permission-mode|fallback-model|teammate-mode|agent|setting-sources|settings|plugin-dir|plugin-url))$/;
const FILE = /^--(settings|plugin-dir)$/;
// More than one word: read only where the words are known one by one.
const WORDS = /^--(append-system-prompt|system-prompt|agents)$/;
const MANY = /^--(add-dir|mcp-config|allowedTools|allowed-tools|disallowedTools|disallowed-tools|tools|betas)$/;
const SESSION = /^(-r|-c|-w|--(resume|continue|session-id|fork-session|from-pr|worktree|tmux))$/;

// argv: the words after "claude". exact: false when they come from ps, which joins them with spaces. Then the first word
// that is no option ends it: what follows may be the text of a prompt, and a prompt must not switch an option on.
function options(argv, exact) {
  const keep = [];
  const left = [];
  const words = argv.flatMap((w) => (/^--[a-zA-Z-]+=/.test(w) ? [w.slice(0, w.indexOf('=')), w.slice(w.indexOf('=') + 1)] : [w]));
  const value = (i) => i < words.length && !words[i].startsWith('-');
  for (let i = 0; i < words.length; i++) {
    const w = words[i];
    if (w === '--') break;
    if (!w.startsWith('-')) {
      if (exact) continue;
      break;
    }
    if (FLAG.test(w)) keep.push(w);
    else if (SESSION.test(w)) i += value(i + 1) ? 1 : 0;
    else if (ONE.test(w) && value(i + 1) && (exact || !FILE.test(w) || fs.existsSync(words[i + 1]))) keep.push(w, words[++i]);
    else if (exact && WORDS.test(w) && i + 1 < words.length) keep.push(w, words[++i]);
    else if (exact && MANY.test(w)) for (keep.push(w); value(i + 1); ) keep.push(words[++i]);
    else left.push(w);
  }
  return { keep, left };
}

// The options of the running lead. cmux's own wrapper adds some to the command line and notes the user's apart.
function optionsOf(pid, env, inCmux) {
  if (inCmux) {
    try {
      const own = JSON.parse(env.CMUX_TUI_AGENT_ARGS);
      if (Array.isArray(own)) return options(own.map(String), true);
    } catch {}
  }
  if (!pid) return { keep: [], left: [] };
  try {
    return options(fs.readFileSync(`/proc/${pid}/cmdline`, 'utf8').split('\0').slice(1, -1), true);
  } catch {}
  return options(spawnSync('ps', ['-ww', '-o', 'args=', '-p', String(pid)], { encoding: 'utf8', timeout: 2000 }).stdout.trim().split(' ').slice(1), false);
}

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
  const { ancestors, sessionProcs } = require('./continue.js');
  const parents = env.CREW_RESTART_PARENTS ? env.CREW_RESTART_PARENTS.split(',').map(Number) : ancestors();
  const lead = Number((sessionProcs(sessionId, env).find((p) => parents.includes(Number(p.pid))) || {}).pid) || 0;
  const { cmuxKind, cmuxCli } = require('./panes.js');
  const cmux = !env.TMUX && cmuxKind(env) === 'remote' ? [...cmuxCli(env), 'terminal', env.CMUX_TUI_TERMINAL_ID] : null;
  const { keep: opts, left } = optionsOf(lead, env, Boolean(cmux));
  // "--": an option that takes several values would take the prompt too.
  const words = opts.length ? [...opts, '--', line] : [line];
  const manual = `${['CLAUDE_CONFIG_DIR', 'CREW_HOME'].filter((k) => env[k]).map((k) => `${k}=${sh(env[k])} `).join('')}CLAUDE_CODE_EXPERIMENTAL_AGENT_TEAMS=1 claude ${words.map((w) => (/^-[a-zA-Z-]*$/.test(w) ? w : sh(w))).join(' ')}`;
  // The claude on PATH now is the updated one; tmux's server may have another PATH, so it gets the full path.
  const claude = spawnSync('sh', ['-c', 'command -v claude'], { encoding: 'utf8', env }).stdout.trim();
  const pane = env.TMUX && env.TMUX_PANE;
  // The pane must be this lead's: its process is one of ours (a TMUX_PANE inherited from elsewhere is not).
  const pid = pane ? Number(spawnSync('tmux', ['display-message', '-p', '-t', pane, '#{pane_pid}'], { encoding: 'utf8', env }).stdout.trim()) : 0;
  const ours = pid > 1 && parents.includes(pid);
  const typed = `cd ${sh(repo)} && ${manual}`;
  // The cmux terminal must be this lead's too, with a shell under the claude: ending the claude leaves a prompt.
  let shell = 0;
  try {
    shell = cmux && lead ? Number(JSON.parse(spawnSync(cmux[0], [...cmux.slice(1), 'process', 'show', '--json'], { encoding: 'utf8', env, timeout: 4000 }).stdout).pid) : 0;
  } catch {}
  const inCmux = shell > 1 && shell !== lead && parents.includes(shell);
  try {
    if ((!ours && !inCmux) || !claude) {
      fs.writeFileSync(record, mark);
      const why = ours || inCmux ? 'no claude on PATH' : pane ? `tmux pane ${pane} does not run this lead` : cmux ? 'cmux does not show this lead at a shell of its terminal' : 'this lead is not in tmux or cmux 2';
      return { manual: typed, why, opts, left };
    }
    fs.writeFileSync(`${record}.next`, mark);
  } catch (e) {
    return { failed: `the role record could not be written (${e.code || e.message}).` };
  }
  const delay = /^\d{1,3}$/.test(env.CREW_RESTART_DELAY || '') ? env.CREW_RESTART_DELAY : '5';
  // Its own session and process group: it outlives this command and the lead it replaces. As argv: no shell parses
  // the names. The mark replaces the record only once the pane is restarting; if tmux fails, this lead keeps its role.
  const child = inCmux ? spawn(
    'sh',
    // The claude gets the time to end by itself; one that stays keeps its role and its terminal.
    ['-c', 'sleep "$1"; p="$2"; r="$3"; t="$4"; shift 4; kill "$p" || exit; i=0; while kill -0 "$p" 2>/dev/null; do i=$((i+1)); [ $i -gt 60 ] && exit; sleep 0.5; done; mv -f "$r.next" "$r"; "$@" wait --until prompt --timeout 10s || sleep 2; "$@" write --text "$t"', 'sh', delay, String(lead), record, `${typed}\n`, ...cmux],
    { detached: true, stdio: 'ignore', env }
  ) : spawn(
    'sh',
    ['-c', 'sleep "$1"; p="$2"; r="$3"; c="$4"; shift 4; tmux respawn-pane -k -t "$p" -c "$c" env "$@" && mv -f "$r.next" "$r"', 'sh', delay, pane, record, repo, ...keep, 'CLAUDE_CODE_EXPERIMENTAL_AGENT_TEAMS=1', claude, ...words],
    { detached: true, stdio: 'ignore', env }
  );
  child.unref();
  return { pane: ours ? `tmux pane ${pane}` : 'this cmux terminal', delay, typed, opts, left };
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
    `If it prints RESTARTING: tell the user in one line that this terminal restarts by itself in a few seconds with the new version, with the options it names, and give the line to type if nothing starts. Then do nothing more. ` +
      `If it prints MANUAL: you no longer lead the task; give the user its two steps exactly. If it prints FAILED: tell the user why.`,
  ].join('\n');
}

module.exports = { restart, restartNote, options };

if (require.main === module) {
  const [dir, sessionId] = process.argv.slice(2);
  const r = restart(dir, sessionId);
  if (r.failed) {
    say(`FAILED: ${r.failed}`);
    process.exit(1);
  }
  const kept = `${r.opts.length ? ` Options kept: ${r.opts.join(' ')}.` : ' Options kept: none found.'}${r.left.length ? ` Not carried over: ${r.left.join(' ')}.` : ''}`;
  if (r.manual) {
    say(`MANUAL: ${r.why}, so the user restarts it: 1) type /exit here; 2) run  ${r.manual}  in a terminal. The new lead goes on from the task files and spawns the team again.${kept}`);
  } else {
    say(`RESTARTING: in ${r.delay} s the lead in ${r.pane} ends and a new one starts there. It goes on from the task files and spawns the team again.${kept} If nothing starts, the user types:  ${r.typed}`);
  }
}
