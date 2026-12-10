// /crew:teleport moves a paused task from this host to another one over ssh. The lead runs:
//   node teleport.js <host> <task folder> <lead session id> [repo path on the host]
// in order: check the host, commit and push the work on wip/<task>, check that branch out there, copy the
// task folder, start the lead there in tmux; then this host's lead gives its role up. Each step stops at the
// first miss and says how to fix it; the task stays paused here and /crew:continue here goes on.

const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const HOST_RE = /^(?!-)[A-Za-z0-9._@:-]{1,200}$/;
const sh = (t) => `'${String(t).replace(/'/g, `'\\''`)}'`;
const MARK = 'teleported.md';

class Stop extends Error {}
const stop = (why) => {
  throw new Stop(why);
};

function run(cmd, args, opts = {}) {
  const r = spawnSync(cmd, args, { encoding: 'utf8', maxBuffer: 1 << 28, ...opts, env: { ...process.env, GIT_TERMINAL_PROMPT: '0', ...(opts.env || {}) } });
  return { ok: r.status === 0, out: (r.stdout || '').toString().trim(), err: `${(r.stderr || '').toString().trim()}${r.error ? ` ${r.error.message}` : ''}`.trim() };
}

// A command on the host, in a login shell so the user's PATH holds, with the usual install places after it.
function remote(host, script, input) {
  const body = `PATH="$PATH:$HOME/.local/bin:$HOME/.claude/local:/opt/homebrew/bin:/usr/local/bin"; ${script}`;
  return run('ssh', ['-o', 'BatchMode=yes', '-o', 'ConnectTimeout=15', '--', host, `exec "\${SHELL:-/bin/sh}" -lc ${sh(body)}`], input === undefined ? {} : { input });
}

const git = (cwd, ...args) => run('git', ['-C', cwd, ...args]);
const say = (line) => process.stdout.write(`${line}\n`);

function teleport(host, dir, sessionId, wanted, env = process.env) {
  if (!HOST_RE.test(host || '')) stop(`"${String(host).slice(0, 80)}" is no ssh host name (letters, digits, . _ @ : -).`);
  dir = path.resolve(dir || '');
  const task = path.basename(dir);
  const crew = path.dirname(dir);
  if (path.basename(crew) !== '.crew' || !fs.existsSync(path.join(dir, 'plan.md'))) {
    stop(`${dir} is no task folder in a repo's .crew. A task from before 0.22.0 is moved into its repo by /crew:doctor first.`);
  }
  if (!require('./pause.js').pausedIn(dir)) stop('the task is not paused. Type /crew:teleport again: it pauses the task first.');
  const repo = path.dirname(crew);
  const cwd = process.cwd();
  const url = git(cwd, 'remote', 'get-url', 'origin');
  if (!url.ok || !url.out) stop(`the checkout ${cwd} has no remote "origin", so the code cannot travel by git. Add one (git remote add origin <url>) and run this again.`);
  const branch = `wip/${task}`;

  // 1. The host: reachable without a password, with the tools, and crew at this version.
  say(`1/5 Checking ${host} ...`);
  const mine = JSON.parse(fs.readFileSync(path.join(__dirname, '..', '.claude-plugin', 'plugin.json'), 'utf8')).version;
  const where = wanted || repo;
  const name = path.basename(repo);
  const probe = remote(
    host,
    [
      'for c in git node tmux claude tar; do command -v $c >/dev/null 2>&1 || echo "MISSING $c"; done',
      `claude plugin list 2>/dev/null | awk '/crew@/{f=1} f&&/Version:/{print "CREW " $2; exit}'`,
      'echo "HOME $HOME"',
      `for p in ${sh(where)} "$HOME"/${sh(name)}; do if [ -e "$p" ]; then if [ -d "$p/.git" ] || [ -f "$p/.git" ]; then echo "REPO $p|$(git -C "$p" remote get-url origin 2>/dev/null)|$(git -C "$p" status --porcelain 2>/dev/null | head -1)"; else echo "TAKEN $p"; fi; fi; done`,
    ].join('; ')
  );
  if (!probe.ok && !probe.out) {
    stop(
      `ssh ${host} did not work without a password (${probe.err.slice(0, 300) || 'no answer'}). Set up a key login first: ` +
        `ssh-keygen (if you have no key), then ssh-copy-id ${host}, and check that "ssh ${host} true" asks for nothing.`
    );
  }
  const lines = probe.out.split('\n');
  const missing = lines.filter((l) => l.startsWith('MISSING ')).map((l) => l.slice(8));
  if (missing.length) stop(`${host} lacks ${missing.join(', ')}. Install ${missing.length > 1 ? 'them' : 'it'} there and run this again.`);
  const theirs = (lines.find((l) => l.startsWith('CREW ')) || '').slice(5);
  if (theirs !== mine) {
    stop(
      `crew on ${host} is ${theirs || 'not installed'}, here it is ${mine}. On ${host} run: ` +
        `claude plugin marketplace add hiennguyenle/crew (once), then claude plugin marketplace update hien-tools && claude plugin install crew@hien-tools (or update), and run this again.`
    );
  }
  const home = (lines.find((l) => l.startsWith('HOME ')) || '').slice(5);
  const repos = lines.filter((l) => l.startsWith('REPO ')).map((l) => {
    const [p, origin, dirty] = l.slice(5).split('|');
    return { p, origin, dirty };
  });
  const same = (o) => o && o.replace(/\.git$/, '') === url.out.replace(/\.git$/, '');
  let target = repos.find((r) => r.p === where && same(r.origin)) || (!wanted && repos.find((r) => same(r.origin)));
  if (!target) {
    const fresh = wanted || `${home}/${name}`;
    if (lines.includes(`TAKEN ${fresh}`) || repos.some((r) => r.p === fresh)) {
      stop(`${host}:${fresh} is there and is not a checkout of ${url.out}. Give the repo's path on ${host}: /crew:teleport ${host} <path>.`);
    }
    target = { p: fresh, fresh: true };
  }
  if (target.dirty) stop(`the checkout ${host}:${target.p} has uncommitted changes. Commit or stash them there first; nothing was changed.`);
  const there = target.p;
  const exists = remote(host, `[ -e ${sh(`${there}/.crew/${task}`)} ] && echo THERE; tmux has-session -t ${sh(tmuxName(task))} 2>/dev/null && echo TMUX`);
  if (/THERE/.test(exists.out)) stop(`${host}:${there}/.crew/${task} is there already. Remove it on ${host} (rm -r that folder), or keep it and run /crew:continue ${task} there yourself.`);
  if (/TMUX/.test(exists.out)) stop(`a tmux session ${tmuxName(task)} runs on ${host}. Close it there (tmux kill-session -t ${tmuxName(task)}) and run this again.`);

  // 2. The code: everything in this checkout, on its own branch, pushed. Never a commit on the user's branch.
  say(`2/5 Committing the work on ${branch} and pushing it ...`);
  const cur = git(cwd, 'branch', '--show-current').out;
  if (cur !== branch) {
    if (git(cwd, 'rev-parse', '--verify', '--quiet', `refs/heads/${branch}`).ok) {
      stop(`a branch ${branch} is there already. Rename or delete it (git branch -m ${branch} ${branch}-old) and run this again.`);
    }
    const sw = git(cwd, 'switch', '-c', branch);
    if (!sw.ok) stop(`git switch -c ${branch} failed: ${sw.err.slice(0, 300)}`);
  }
  const changed = git(cwd, 'status', '--porcelain').out;
  if (changed) {
    say(`   Committing these files (ignored files such as .env or build output stay here):\n${changed.split('\n').slice(0, 40).map((l) => `     ${l}`).join('\n')}${changed.split('\n').length > 40 ? `\n     and ${changed.split('\n').length - 40} more` : ''}`);
    const add = git(cwd, 'add', '-A');
    const commit = add.ok && git(cwd, 'commit', '-q', '-m', `wip: crew task ${task}, teleported to ${host}`);
    if (!add.ok || !commit.ok) stop(`the commit failed: ${(add.ok ? commit.err : add.err).slice(0, 300)}. You are on ${branch}; fix it and run this again.`);
  } else say('   Nothing uncommitted.');
  const push = git(cwd, 'push', '-q', '-u', 'origin', branch);
  if (!push.ok) stop(`git push origin ${branch} failed: ${push.err.slice(0, 300)}. Fix the access to the remote and run this again.`);

  // 3. The code on the host.
  say(`3/5 ${target.fresh ? `Cloning into ${host}:${there}` : `Using ${host}:${there}`} and checking out ${branch} ...`);
  const co = remote(
    host,
    `${target.fresh ? `git clone -q ${sh(url.out)} ${sh(there)} && ` : ''}git -C ${sh(there)} fetch -q origin ${sh(branch)} && git -C ${sh(there)} switch -q -C ${sh(branch)} ${sh(`origin/${branch}`)}`
  );
  if (!co.ok) stop(`on ${host}, getting ${branch} failed: ${co.err.slice(0, 300)}. If it is the access to the remote, set it up on ${host} and run this again.`);

  // 4. The task folder, with its file times (the close check compares them); never this host's session names or marks.
  say(`4/5 Copying the task folder ...`);
  const pack = spawnSync('tar', ['-C', crew, '-cf', '-', '--exclude', `${task}/idle`, '--exclude', `${task}/sessions.md`, '--exclude', `${task}/${MARK}`, task], { maxBuffer: 1 << 30 });
  if (pack.status !== 0) stop(`packing ${dir} failed: ${String(pack.stderr || pack.error || '').slice(0, 300)}`);
  const unpack = remote(
    host,
    `mkdir -p ${sh(`${there}/.crew`)} && { [ -e ${sh(`${there}/.crew/.gitignore`)} ] || printf '*\\n' > ${sh(`${there}/.crew/.gitignore`)}; } && tar -C ${sh(`${there}/.crew`)} -xf -`,
    pack.stdout
  );
  if (!unpack.ok) stop(`copying the task folder to ${host} failed: ${unpack.err.slice(0, 300)}`);

  // 5. The lead on the host, in tmux: /crew:continue takes the task up there and ends the pause.
  say(`5/5 Starting the lead on ${host} in tmux ...`);
  const tm = tmuxName(task);
  const start = remote(
    host,
    `cd ${sh(there)} && tmux new-session -d -s ${sh(tm)} -x 220 -y 50 ${sh(`CLAUDE_CODE_EXPERIMENTAL_AGENT_TEAMS=1 claude ${sh(`/crew:continue ${task}`)}`)} && sleep 2 && tmux has-session -t ${sh(tm)}`
  );
  if (!start.ok) stop(`starting claude in tmux on ${host} failed: ${start.err.slice(0, 300)}. The code and the task folder are there: open claude in ${there} on ${host} and type /crew:continue ${task}.`);

  // This host lets the task go: a note for /crew:continue here, and the lead's role given up.
  const when = new Date();
  fs.writeFileSync(path.join(dir, MARK), `Teleported to ${host}:${there} ${when.toISOString().slice(0, 10)} ${when.toTimeString().slice(0, 5)}\n\nThe task goes on there. To take it back here instead, remove this file and type /crew:continue ${task}.\n`);
  if (sessionId && /^[A-Za-z0-9-]{1,100}$/.test(sessionId)) {
    try {
      fs.rmSync(require('./role-hook.js').statePath(sessionId, env));
    } catch {}
  }
  return { host, there, tm, branch };
}

const tmuxName = (task) => `crew-${task.replace(/[^A-Za-z0-9_-]/g, '-')}`;

// The note /crew:teleport puts in front of the lead: the pause first, then the script.
function teleportNote(sessionId, argText, env) {
  const { readState } = require('./role-hook.js');
  const state = readState(sessionId, env);
  const head = 'CREW TELEPORT';
  if (!state) return `${head}: this session holds no crew role, so there is nothing to teleport. Do nothing. Tell the user to type /crew:teleport in the lead's terminal of the task.`;
  if (state.role !== 'lead') return `${head}: this session holds the ${state.role} role on task ${state.task}. Only the lead teleports a task. Do nothing. Tell the user to type /crew:teleport in the lead's terminal.`;
  const [host = '', where = ''] = String(argText || '').trim().split(/\s+/);
  const pause = require('./pause.js').pauseNote(sessionId, '', env).replace(/^CREW PAUSE: /, '');
  const okHost = HOST_RE.test(host);
  const okPath = !where || /^\/[^\s'"`$\\]{1,400}$/.test(where);
  const script = (h) => `node ${sh(__filename)} ${sh(h)} ${sh(state.dir)} ${sh(sessionId)}${where && okPath ? ` ${sh(where)}` : ''}`;
  return [
    `${head}: the user moves task ${state.task} to another host over ssh. First the pause: ${pause}`,
    '',
    okHost
      ? `The host is ${host}.`
      : `No ssh host was given${host ? ` that is valid ("${host.slice(0, 60)}")` : ''}. Ask the user with AskUserQuestion for the ssh host name (as in ~/.ssh/config, or user@host), offering what they may have typed.`,
    !okPath ? `The path "${where.slice(0, 80)}" is no absolute path on the host; ignore it and use the default.` : '',
    `When every teammate has replied "paused" (or after a few minutes, they are held anyway), run once, with the Bash tool and a timeout of 10 minutes:`,
    `  ${script(okHost ? host : '<host>')}`,
    okHost ? '' : 'with the host the user gave in place of <host>, shell-quoted.',
    `Show the user what it prints. If its last line starts with TELEPORTED: this session no longer holds the task; ` +
      `${state.mode === 'team' ? 'stop each teammate (TaskStop, its name as task_id), ' : 'tell the user to close the engineer\'s and QA\'s terminals here, '}` +
      `and give the user the attach line it printed and the two things to answer there: the folder-trust prompt (a fresh clone) and whether the plan is theirs. ` +
      `If it starts with FAILED: tell the user why and the fix it gives; the task stays paused here, and /crew:continue here goes on with it.`,
  ]
    .filter(Boolean)
    .join('\n');
}

module.exports = { teleport, teleportNote, tmuxName, HOST_RE, MARK };

if (require.main === module) {
  const [host, dir, sessionId, wanted] = process.argv.slice(2);
  try {
    const done = teleport(host, dir, sessionId, wanted);
    say(`TELEPORTED: task ${path.basename(path.resolve(dir))} runs on ${done.host} now, in ${done.there} on branch ${done.branch}. Attach with:  ssh -t ${done.host} tmux attach -t ${done.tm}`);
  } catch (e) {
    say(`FAILED: ${e instanceof Stop ? e.message : `unexpected error: ${e.message}`} The task stays paused here; what is done above is kept, and running this again goes on.`);
    process.exit(1);
  }
}
