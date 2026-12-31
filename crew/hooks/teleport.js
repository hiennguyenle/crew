// /crew:teleport moves a paused task from this host to another one over ssh. The lead runs:
//   node teleport.js <host> <task folder> <lead session id> [repo path on the host] [--yes]
// in order: check the host, commit and push the work on wip/<task>, check that branch out there, copy the
// task folder, start the lead there in tmux; then this host lets the task go. Each step stops at the first
// miss and says how to fix it; the task stays paused here, and running it again goes on from where it stopped.

const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const HOST_RE = /^(?!-)[A-Za-z0-9._@:-]{1,200}$/;
const sh = (t) => `'${String(t).replace(/'/g, `'\\''`)}'`;
const MARK = 'teleported.md';
const COPIED = '.teleport-ok'; // written last on the host: the copy there is whole

class Stop extends Error {}
const stop = (why) => {
  throw new Stop(why);
};

function run(cmd, args, opts = {}) {
  const r = spawnSync(cmd, args, { encoding: 'utf8', maxBuffer: 1 << 28, ...opts, env: { ...process.env, GIT_TERMINAL_PROMPT: '0', ...(opts.env || {}) } });
  return {
    ok: r.status === 0,
    status: r.status,
    out: (r.stdout || '').toString().trim(),
    err: `${(r.stderr || '').toString().trim()}${r.error ? ` ${r.error.message}` : ''}`.trim(),
  };
}

// A POSIX sh on the host whatever its login shell (fish and csh parse no POSIX), with the login shell's PATH
// first and the usual install places after it. The whole script is one single-quoted word, which every shell keeps.
function remote(host, script, input) {
  const body =
    // shortcut: csh/tcsh refuse -lc, so their users get the ssh PATH only; the MISSING message says where to add one.
    `L=$("\${SHELL:-/bin/sh}" -lc 'printf %s "$PATH"' </dev/null 2>/dev/null); ` +
    `PATH="\${L:+$L:}$PATH:$HOME/.local/bin:$HOME/.claude/local:/opt/homebrew/bin:/usr/local/bin"; export PATH; ${script}`;
  return run('ssh', ['-o', 'BatchMode=yes', '-o', 'ConnectTimeout=15', '--', host, `sh -c ${sh(body)}`], input === undefined ? {} : { input });
}

const git = (cwd, ...args) => run('git', ['-C', cwd, ...args]);
const say = (line) => process.stdout.write(`${line}\n`);
// One remote, however it is written: https://github.com/o/r.git, git@github.com:o/r, ssh://git@github.com/o/r/.
const sameRemote = (a, b) => {
  const norm = (u) =>
    String(u || '')
      .trim()
      .replace(/^[a-z+]+:\/\//i, '')
      .replace(/^[^@/]+@/, '')
      .replace(/^([^/:]+):(?!\d+\/)/, '$1/')
      .replace(/\/+$/, '')
      .replace(/\.git$/, '')
      .toLowerCase();
  return Boolean(a && b) && norm(a) === norm(b);
};
const commonDir = (cwd) => {
  const r = git(cwd, 'rev-parse', '--path-format=absolute', '--git-common-dir');
  try {
    return r.ok ? fs.realpathSync(r.out) : '';
  } catch {
    return '';
  }
};

function teleport(host, dir, sessionId, wanted, { yes = false, cwd = process.cwd(), env = process.env } = {}) {
  if (!HOST_RE.test(host || '')) stop(`"${String(host).slice(0, 80)}" is no ssh host name (letters, digits, . _ @ : -).`);
  if (wanted && !/^\/[^\n\t]{1,400}$/.test(wanted)) stop(`"${wanted.slice(0, 80)}" is no absolute path.`);
  dir = path.resolve(dir || '');
  const task = path.basename(dir);
  const crew = path.dirname(dir);
  if (path.basename(crew) !== '.crew' || !fs.existsSync(path.join(dir, 'plan.md'))) {
    stop(`${dir} is no task folder in a repo's .crew. A task from before 0.22.0 is moved into its repo by /crew:doctor first.`);
  }
  if (!require('./pause.js').pausedIn(dir)) stop('the task is not paused. Type /crew:teleport again: it pauses the task first.');
  const repo = path.dirname(crew);
  if (!commonDir(repo)) stop(`${repo} is no git checkout: the task's files are where crew kept them before 0.22.0. Type /crew:doctor in the lead's terminal to move them into the repo first.`);
  // The code that travels is the checkout this command runs in: it must be the task's repo (a worktree of it is fine).
  if (commonDir(cwd) !== commonDir(repo)) stop(`this runs in ${cwd}, which is not a checkout of ${repo}, the repo of the task. Run it from ${repo}.`);
  const url = git(cwd, 'remote', 'get-url', 'origin');
  if (!url.ok || !url.out) stop(`the checkout ${cwd} has no remote "origin", so the code cannot travel by git. Add one (git remote add origin <url>) and run this again.`);
  const branch = `wip/${task}`;
  const tm = tmuxName(task);

  // 1. The host: reachable without a password, with the tools, crew at this version, and where the repo goes.
  say(`1/5 Checking ${host} ...`);
  const mine = JSON.parse(fs.readFileSync(path.join(__dirname, '..', '.claude-plugin', 'plugin.json'), 'utf8')).version;
  const name = path.basename(repo);
  const probe = remote(
    host,
    [
      'for c in git node tmux claude tar; do command -v $c >/dev/null 2>&1 || echo "MISSING $c"; done',
      `claude plugin list 2>/dev/null | awk '/crew@/{f=1} f&&/Version:/{print "CREW " $2; exit}'`,
      'echo "HOME $HOME"',
      `for p in ${sh(wanted || repo)} "$HOME"/${sh(name)}; do if [ -e "$p" ]; then if git -C "$p" rev-parse --git-dir >/dev/null 2>&1; then ` +
        `printf 'REPO %s\\t%s\\t%s\\n' "$p" "$(git -C "$p" remote get-url origin 2>/dev/null)" "$(git -C "$p" status --porcelain 2>/dev/null | head -1)"; else echo "TAKEN $p"; fi; fi; done`,
      'echo PROBED',
    ].join('; ')
  );
  if (probe.status === 255 || !/PROBED/.test(probe.out)) {
    stop(
      probe.status === 255
        ? `ssh ${host} did not log in without a password (${probe.err.slice(0, 300) || 'no answer'}). Set up a key login: ssh-keygen (if you have ` +
            `no key), then ssh-copy-id ${host}, and check that "ssh ${host} true" asks for nothing.`
        : `${host} logged in but ran nothing (${probe.err.slice(0, 300) || 'no output'}). Check that "ssh ${host} sh -c 'echo ok'" prints ok.`
    );
  }
  const lines = probe.out.split('\n');
  const missing = lines.filter((l) => l.startsWith('MISSING ')).map((l) => l.slice(8));
  if (missing.length) {
    stop(
      `${host} lacks ${missing.join(', ')} on the PATH of a login shell. Install ${missing.length > 1 ? 'them' : 'it'} there; one installed ` +
        `through nvm or set up only in .zshrc/.bashrc must be on the PATH in ~/.zprofile or ~/.profile too. Then run this again.`
    );
  }
  const theirs = (lines.find((l) => l.startsWith('CREW ')) || '').slice(5);
  if (theirs !== mine) {
    stop(
      `crew on ${host} is ${theirs || 'not installed'}, here it is ${mine}. On ${host} run: ` +
        `claude plugin marketplace add hiennguyenle/crew (once), then claude plugin marketplace update hien-tools && claude plugin install crew@hien-tools (or update), and run this again.`
    );
  }
  const home = (lines.find((l) => l.startsWith('HOME ')) || '').slice(5);
  const repos = lines
    .filter((l) => l.startsWith('REPO '))
    .map((l) => {
      const [p, origin, dirty] = l.slice(5).split('\t');
      return { p, origin, dirty };
    });
  // A path the user gave is taken when it is a checkout: the fetch below proves it is the right one.
  let target = wanted ? repos.find((r) => r.p === wanted) : repos.find((r) => r.p === repo && sameRemote(r.origin, url.out)) || repos.find((r) => sameRemote(r.origin, url.out));
  if (!target) {
    const fresh = wanted || `${home}/${name}`;
    if (lines.includes(`TAKEN ${fresh}`) || repos.some((r) => r.p === fresh)) {
      stop(`${host}:${fresh} is there and is not a checkout of ${url.out}. Give the repo's path on ${host}: /crew:teleport ${host} <path>.`);
    }
    target = { p: fresh, fresh: true };
  }
  if (target.dirty) stop(`the checkout ${host}:${target.p} has uncommitted changes. Commit or stash them there first; nothing was changed.`);
  const there = target.p;
  const state = remote(
    host,
    `[ -e ${sh(`${there}/.crew/${task}`)} ] && echo THERE; [ -e ${sh(`${there}/.crew/${task}/${COPIED}`)} ] && [ ! -e ${sh(`${there}/.crew/${task}/${MARK}`)} ] && echo WHOLE; ` +
      `tmux has-session -t ${sh(`=${tm}`)} 2>/dev/null && echo TMUX; ` +
      `git ${target.fresh ? '' : `-C ${sh(there)} `}ls-remote ${target.fresh ? sh(url.out) : 'origin'} HEAD >/dev/null 2>&1 || echo NOREMOTE; echo CHECKED`
  );
  if (!/CHECKED/.test(state.out)) stop(`the second look at ${host} got no answer (${state.err.slice(0, 200)}). Nothing was changed; run this again.`);
  if (/TMUX/.test(state.out)) stop(`a tmux session ${tm} runs on ${host}. If the task already runs there, attach with ssh -t ${host} tmux attach -t ${tm}; else close it there (tmux kill-session -t ${tm}) and run this again.`);
  const copied = /WHOLE/.test(state.out);
  if (/THERE/.test(state.out) && !copied) stop(`${host}:${there}/.crew/${task} is there already. Remove it on ${host} (rm -r that folder), or keep it and run /crew:continue ${task} there yourself.`);
  if (/NOREMOTE/.test(state.out)) stop(`${host} cannot read ${target.fresh ? url.out : `the remote of ${there}`} (git ls-remote failed). Give ${host} access to it (an ssh key or a credential there) and run this again; nothing was changed.`);

  // 2. The code: everything in this checkout, on its own branch, pushed. Never a commit on the user's branch;
  // never an untracked file the user has not seen.
  const was = git(cwd, 'branch', '--show-current').out;
  const changed = git(cwd, 'status', '--porcelain', '--untracked-files=all').out;
  const untracked = changed.split('\n').filter((l) => l.startsWith('?? '));
  if (untracked.length && !yes) {
    stop(
      `these untracked files would be committed and pushed to ${url.out}:\n${untracked.slice(0, 40).map((l) => `     ${l.slice(3)}`).join('\n')}` +
        `${untracked.length > 40 ? `\n     and ${untracked.length - 40} more` : ''}\n   Ask the user whether they may go to the remote. On a yes, run the same command again with --yes at the end; ` +
        `on a no, they move or ignore those files first. Nothing was changed.`
    );
  }
  say(`2/5 Committing the work on ${branch} and pushing it ...`);
  if (was !== branch) {
    if (git(cwd, 'rev-parse', '--verify', '--quiet', `refs/heads/${branch}`).ok) {
      // Left by an earlier run that stopped: go on with it when it is where this checkout stands.
      if (git(cwd, 'rev-parse', 'HEAD').out !== git(cwd, 'rev-parse', branch).out) {
        stop(`a branch ${branch} is there already and is not where ${was || 'this checkout'} is. Rename or delete it (git branch -m ${branch} ${branch}-old) and run this again.`);
      }
      const sw = git(cwd, 'switch', '-q', branch);
      if (!sw.ok) stop(`git switch ${branch} failed: ${sw.err.slice(0, 300)}`);
    } else {
      const sw = git(cwd, 'switch', '-q', '-c', branch);
      if (!sw.ok) stop(`git switch -c ${branch} failed: ${sw.err.slice(0, 300)}`);
    }
  }
  if (changed) {
    say(`   Committing these files (ignored files such as .env or build output stay here):\n${changed.split('\n').slice(0, 40).map((l) => `     ${l}`).join('\n')}${changed.split('\n').length > 40 ? `\n     and ${changed.split('\n').length - 40} more` : ''}`);
    const add = git(cwd, 'add', '-A');
    const commit = add.ok && git(cwd, 'commit', '-q', '-m', `wip: crew task ${task}, teleported to ${host}`);
    if (!add.ok || !commit.ok) stop(`the commit failed: ${(add.ok ? commit.err : add.err).slice(0, 300)}. You are on ${branch} now (it was ${was || 'a detached HEAD'}); fix it and run this again.`);
  } else say('   Nothing uncommitted.');
  const push = git(cwd, 'push', '-q', '-u', 'origin', branch);
  if (!push.ok) stop(`git push origin ${branch} failed: ${push.err.slice(0, 300)}. You are on ${branch} now (it was ${was || 'a detached HEAD'}); fix the access and run this again.`);

  // 3. The code on the host. A local wip branch there only moves forward: its own commits are never dropped.
  say(`3/5 ${target.fresh ? `Cloning into ${host}:${there}` : `Using ${host}:${there}`} and checking out ${branch} ...`);
  const g = `git -C ${sh(there)}`;
  const co = remote(
    host,
    `${target.fresh ? `git clone -q ${sh(url.out)} ${sh(there)} && ` : ''}${g} fetch -q origin ${sh(`+refs/heads/${branch}:refs/remotes/origin/${branch}`)} && ` +
      `if ${g} rev-parse --verify --quiet ${sh(`refs/heads/${branch}`)} >/dev/null; then ${g} switch -q ${sh(branch)} && ${g} merge -q --ff-only ${sh(`origin/${branch}`)}; ` +
      `else ${g} switch -q -c ${sh(branch)} ${sh(`origin/${branch}`)}; fi`
  );
  if (!co.ok) stop(`on ${host}, getting ${branch} into ${there} failed: ${co.err.slice(0, 300)}. Fix it there and run this again.`);

  // 4. The task folder, with its file times (the close check compares them); never this host's session names or marks.
  if (copied) say('4/5 The task folder is there already, whole.');
  else {
    say('4/5 Copying the task folder ...');
    const pack = spawnSync('tar', ['-C', crew, '-cf', '-', '--exclude', `${task}/idle`, '--exclude', `${task}/sessions.md`, '--exclude', `${task}/${MARK}`, '--exclude', `${task}/${COPIED}`, '--exclude', `${task}/tmp`, task], {
      maxBuffer: 1 << 30,
      env: { ...process.env, COPYFILE_DISABLE: '1' },
    });
    if (pack.status !== 0) stop(`packing ${dir} failed: ${String(pack.stderr || pack.error || '').slice(0, 300)}`);
    const into = `${there}/.crew`;
    const unpack = remote(
      host,
      `mkdir -p ${sh(into)} && { [ -e ${sh(`${into}/.gitignore`)} ] || printf '*\\n' > ${sh(`${into}/.gitignore`)}; } && ` +
        `if tar -C ${sh(into)} -xf - 2>/dev/null; then touch ${sh(`${into}/${task}/${COPIED}`)}; else rm -rf ${sh(`${into}/${task}`)}; exit 1; fi`,
      pack.stdout
    );
    if (!unpack.ok) stop(`copying the task folder to ${host} failed (${unpack.err.slice(0, 300) || 'tar'}); the partial copy there was removed. Run this again.`);
  }
  // The work area (area.js) is left out of the copy: workspaces and builds, which can be many times the rest.
  const work = require('./area.js').area(dir).path;
  if (fs.existsSync(work)) say(`    The work area stays on this host (${work}): builds do not move between hosts. /crew:cleanup ${task} here removes it with the task folder.`);

  // This host lets the task go before the lead starts there: two crews must never run it.
  const when = new Date();
  fs.writeFileSync(
    path.join(dir, MARK),
    `Teleported to ${host}:${there} ${when.toISOString().slice(0, 10)} ${when.toTimeString().slice(0, 5)}\n\nThe task goes on there. To take it back here instead, stop it there, remove this file and type /crew:continue ${task}.\n`
  );

  // 5. The lead on the host, in tmux: /crew:continue takes the task up there.
  say(`5/5 Starting the lead on ${host} in tmux ...`);
  const start = remote(
    host,
    // claude by its full path, as argv: no shell of tmux's parses it (fish and csh would), and no PATH of an older tmux server matters.
    `C=$(command -v claude) && tmux new-session -d -s ${sh(tm)} -c ${sh(there)} -x 220 -y 50 env CLAUDE_CODE_EXPERIMENTAL_AGENT_TEAMS=1 "$C" ${sh(`/crew:continue ${task}`)} && ` +
      `sleep 2 && tmux has-session -t ${sh(`=${tm}`)} && rm -f ${sh(`${there}/.crew/${task}/${COPIED}`)}`
  );
  if (!start.ok) {
    stop(
      `starting claude in tmux on ${host} failed: ${start.err.slice(0, 300)}. The code and the task folder are there, and this host has let the task go: ` +
        `run this again, or open claude in ${there} on ${host} and type /crew:continue ${task}.`
    );
  }
  // shortcut: a teammate in its own pane here is held by the pause only while this lead's record is there; the lead stops it right after.
  if (sessionId && /^[A-Za-z0-9-]{1,100}$/.test(sessionId)) {
    try {
      fs.rmSync(require('./role-hook.js').statePath(sessionId, env));
    } catch {}
  }
  return { host, there, tm, branch, was };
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
  // From the repo of the task: the Bash tool keeps the last cd, which may be another checkout.
  const repo = path.dirname(path.dirname(state.dir));
  const script = (h) => `cd ${sh(repo)} && node ${sh(__filename)} ${sh(h)} ${sh(state.dir)} ${sh(sessionId)}${where && okPath ? ` ${sh(where)}` : ''}`;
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
      `${state.mode === 'team' ? 'stop each teammate (TaskStop, its name as task_id), ' : "tell the user to close the engineer's and QA's terminals here, "}` +
      `and give the user the attach line it printed and the two things to answer there: the folder-trust prompt (a fresh clone) and whether the plan is theirs. ` +
      `If it starts with FAILED and lists untracked files: ask the user with AskUserQuestion whether those files may be committed and pushed; on a yes run the same command with --yes at the end. ` +
      `If it starts with FAILED otherwise: tell the user why and the fix it gives. Running the command again after the fix goes on where it stopped.`,
  ]
    .filter(Boolean)
    .join('\n');
}

module.exports = { remote, sh, teleport, teleportNote, tmuxName, sameRemote, HOST_RE, MARK };

if (require.main === module) {
  const args = process.argv.slice(2);
  const yes = args.includes('--yes');
  const [host, dir, sessionId, wanted] = args.filter((a) => a !== '--yes');
  try {
    const done = teleport(host, dir, sessionId, wanted, { yes });
    say(
      `TELEPORTED: task ${path.basename(path.resolve(dir))} runs on ${done.host} now, in ${done.there} on branch ${done.branch}` +
        `${done.was && done.was !== done.branch ? ` (this checkout was on ${done.was}; it stays on ${done.branch})` : ''}. Attach with:  ssh -t ${done.host} tmux attach -t ${done.tm}`
    );
  } catch (e) {
    say(`FAILED: ${e instanceof Stop ? e.message : `unexpected error: ${e.message}`} The task stays paused here.`);
    process.exit(1);
  }
}
