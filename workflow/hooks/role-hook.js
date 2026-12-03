#!/usr/bin/env node
// Workflow role hook. Three jobs, all keyed on the session id:
//   UserPromptSubmit  records which role and task a session holds (one role, one task),
//                     names the session <task>-<role>, and creates the task folder
//                     outside the repo: ~/.workflow/<repo>/<task>/
//   SessionStart      puts the role text back after resume and compaction
//   PreToolUse        blocks a workflow notice addressed outside the sender's own task
// It also answers /workflow:cleanup with a note built by cleanup.js.
// Must never get in the way by accident: any unexpected failure prints nothing and exits 0.

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');
const { execFileSync } = require('node:child_process');

const ROLES = ['principal-engineer', 'engineer', 'qa'];
const TASK_RE = /^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/;
const SESSION_RE = /^[A-Za-z0-9_-]{1,128}$/;
// /clear is absent on purpose: it starts a new session id, so the stored role cannot be matched.
const RESTORE_SOURCES = ['resume', 'compact'];
const NO_TASK =
  'No valid task name was given. Do not take the role. Ask the user to rerun the command as ' +
  '/workflow:<role> <task>, where the task name uses only letters, digits, dot, dash and underscore.';

function parseRoleCommand(prompt) {
  const m = /^\/workflow:([a-z-]+)(?=\s|$)([\s\S]*)$/.exec(String(prompt));
  if (!m || !ROLES.includes(m[1])) return null;
  // The whole remainder must be one task name: the skill receives all of it as its argument.
  const rest = m[2].trim();
  return { role: m[1], task: TASK_RE.test(rest) ? rest : null };
}

// A cwd is echoed into the restored text, so it must be one bounded line.
function safeCwd(cwd) {
  return typeof cwd === 'string' && cwd.length <= 1024 && !/[\x00-\x1f\x7f]/.test(cwd) ? cwd : '';
}

function statePath(sessionId, env) {
  if (typeof sessionId !== 'string' || !SESSION_RE.test(sessionId)) return null;
  const dir = env.CLAUDE_CONFIG_DIR || path.join(os.homedir(), '.claude');
  return path.join(dir, 'workflow-roles', `${sessionId}.json`);
}

// Where every task's files live. WORKFLOW_HOME overrides the default, mainly for tests.
function workflowHome(env) {
  return env.WORKFLOW_HOME || path.join(os.homedir(), '.workflow');
}

// The repo a folder belongs to. For a linked worktree this is the main checkout, so
// sessions in different worktrees of one repo share the same task folder.
function repoRoot(cwd) {
  const git = (...args) =>
    execFileSync('git', ['-C', cwd, 'rev-parse', ...args], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], timeout: 2000 }).trim();
  try {
    const common = git('--path-format=absolute', '--git-common-dir');
    if (path.basename(common) === '.git') return path.dirname(common);
  } catch {}
  try {
    return git('--show-toplevel');
  } catch {}
  try {
    return fs.realpathSync(cwd);
  } catch {
    return cwd;
  }
}

// ~/.workflow/<repo folder name>-<6 hex of its path>/<task>
function taskDir(cwd, task, env, repo = repoRoot(cwd)) {
  const name = path.basename(repo).replace(/[^A-Za-z0-9._-]/g, '_') || 'repo';
  const key = `${name}-${crypto.createHash('sha1').update(repo).digest('hex').slice(0, 6)}`;
  return path.join(workflowHome(env), key, task);
}

function readText(...parts) {
  try {
    return fs.readFileSync(path.join(__dirname, '..', ...parts), 'utf8');
  } catch {
    return '';
  }
}

function output(event, context) {
  return JSON.stringify({ hookSpecificOutput: { hookEventName: event, additionalContext: context } });
}

// A stored state is re-validated on every read: its role becomes part of a path.
function readState(sessionId, env) {
  const file = statePath(sessionId, env);
  if (!file) return null;
  let state;
  try {
    state = JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch {
    return null;
  }
  if (!state || typeof state !== 'object') return null;
  const { role, task } = state;
  if (!ROLES.includes(role) || typeof task !== 'string' || !TASK_RE.test(task)) return null;
  const cwd = safeCwd(state.cwd);
  // The stored folder is trusted only inside the workflow home; otherwise it is worked out again.
  const stored = typeof state.dir === 'string' ? path.resolve(state.dir) : '';
  const dir =
    stored.startsWith(workflowHome(env) + path.sep) && path.basename(stored) === task && safeCwd(stored)
      ? stored
      : taskDir(cwd || process.cwd(), task, env);
  return { role, task, cwd, dir };
}

// sessionId is Claude Code's own id for the session, as the hook receives it. Nothing is made up here.
function folderNote(dir, sessionId) {
  return (
    `Task folder: ${dir}\n` +
    `This folder is outside the repo and already exists. It holds sessions.md, plan.md, both ` +
    `checklists and qa-report.md for this task. Use this exact path wherever the role text and ` +
    `the rules say "the task folder".\n` +
    `Session id: ${sessionId}\n` +
    `This is Claude Code's own id for this session, the one /usage shows on its Status tab. It ` +
    `stays the same after resume and compaction. End your line in sessions.md with exactly: ` +
    `session ${sessionId}`
  );
}

function onPrompt(input, env) {
  // /workflow:cleanup is not a role: it only gets a note saying what exists and how to delete it.
  const clean = /^\/workflow:cleanup(?=\s|$)([\s\S]*)$/.exec(String(input.prompt));
  if (clean) {
    const cwd = safeCwd(input.cwd) || process.cwd();
    return output('UserPromptSubmit', require('./cleanup.js').note(cwd, clean[1], input.session_id, env));
  }
  // /workflow:standup is not a role either: it only gets a note saying whom to ask and with what.
  const stood = /^\/workflow:standup(?=\s|$)([\s\S]*)$/.exec(String(input.prompt));
  if (stood) return output('UserPromptSubmit', standupNote(input.session_id, stood[1], env));
  const cmd = parseRoleCommand(input.prompt);
  if (!cmd) return '';
  if (!cmd.task) return output('UserPromptSubmit', NO_TASK);
  const file = statePath(input.session_id, env);
  if (!file) return '';
  const held = readState(input.session_id, env);
  if (held && (held.role !== cmd.role || held.task !== cmd.task)) {
    // One session, one role, one task: a second role text in the same context would mix tasks.
    return output(
      'UserPromptSubmit',
      `This session already holds the ${held.role} role on task ${held.task}. One session holds ` +
        `one role on one task, so that tasks cannot mix. Do not take the new role and do not act ` +
        `on the role text that was just loaded. Tell the user to open a new terminal for ` +
        `/workflow:${cmd.role} ${cmd.task}, or to run /clear here first and then that command. ` +
        `Until then this session stays ${held.role} on ${held.task}.`
    );
  }
  const cwd = safeCwd(input.cwd);
  const repo = repoRoot(cwd || process.cwd());
  const dir = taskDir(cwd, cmd.task, env, repo);
  fs.mkdirSync(dir, { recursive: true });
  // For the human: which repo this folder of tasks belongs to.
  fs.writeFileSync(path.join(path.dirname(dir), 'repo.txt'), `${repo}\n`);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, JSON.stringify({ role: cmd.role, task: cmd.task, cwd, dir }));
  // sessionTitle names the session <task>-<role>, as /rename would: `claude --resume <task>-<role>` finds it later.
  return JSON.stringify({
    hookSpecificOutput: {
      hookEventName: 'UserPromptSubmit',
      sessionTitle: `${cmd.task}-${cmd.role}`,
      additionalContext: folderNote(dir, input.session_id),
    },
  });
}

function onSessionStart(input, env) {
  if (!RESTORE_SOURCES.includes(input.source)) return '';
  const state = readState(input.session_id, env);
  if (!state) return '';
  const { role, task, cwd, dir } = state;
  const skill = readText('skills', role, 'SKILL.md')
    .replace(/^---\n[\s\S]*?\n---\n/, '')
    .replaceAll('$ARGUMENTS', task);
  // The rules are pointed at, not inlined: injected hook text is capped at 10,000 characters.
  const header =
    `WORKFLOW ROLE ACTIVE. This session holds the ${role} role on task ${task}` +
    `${cwd ? ` (started in ${cwd})` : ''}.\n${folderNote(dir, input.session_id)}\n` +
    `The role text follows. Before acting, read the workflow rules at ` +
    `${path.join(__dirname, '..', 'RULES.md')}, re-read the task folder, and check that your ` +
    `line in sessions.md still names this session (name, short id and session id); rewrite it if not.`;
  return output('SessionStart', [header, skill.trim()].filter(Boolean).join('\n\n'));
}

const NOTICE_FORM = '[workflow] task=<task> from=<role> to=<role>';

function deny(reason) {
  return JSON.stringify({
    hookSpecificOutput: { hookEventName: 'PreToolUse', permissionDecision: 'deny', permissionDecisionReason: reason },
  });
}

// A roster entry is `<session name> [<short id>]`, optionally followed by `session <session id>`.
function splitEntry(entry) {
  const m = /^(.*?)\s*\[([^\]\s]+)\](?:\s+session\s+\S+)?\s*$/.exec(entry);
  return m ? { name: m[1], id: m[2] } : { name: entry.trim(), id: null };
}

// What a message is addressed to: name and short id. The session id is not an address.
function address(entry) {
  const { name, id } = splitEntry(entry);
  return id ? `${name} [${id}]` : name;
}

function rosterIn(taskDir) {
  const file = path.join(taskDir, 'sessions.md');
  if (!fs.existsSync(file)) return null;
  const entries = {};
  for (const line of fs.readFileSync(file, 'utf8').split('\n')) {
    const m = /^(principal-engineer|engineer|qa):\s*(\S.*?)\s*$/.exec(line);
    if (m) entries[m[1]] = m[2];
  }
  return { file, task: path.basename(taskDir), entries };
}

function list(dir) {
  try {
    return fs.readdirSync(dir);
  } catch {
    return [];
  }
}

// Every other task's roster on this machine: all of ~/.workflow/<repo>/<task>/sessions.md.
function otherRosters(ownDir, env) {
  const home = workflowHome(env);
  const found = [];
  for (const repo of list(home)) {
    for (const task of list(path.join(home, repo))) {
      const dir = path.join(home, repo, task);
      const roster = dir === ownDir ? null : rosterIn(dir);
      if (roster) found.push(roster);
    }
  }
  return found;
}

// Whose session is `to`, if it belongs to another task.
function foreignOwner(to, own, ownDir, env) {
  const target = to.trim();
  const hit = (entry) => {
    const { name, id } = splitEntry(entry);
    return id ? target.includes(`[${id}]`) || target === name : target === name;
  };
  // Addressed by short id to this task's own roster: never foreign.
  if (own && Object.values(own.entries).some((e) => splitEntry(e).id && target.includes(`[${splitEntry(e).id}]`))) return null;
  for (const roster of otherRosters(ownDir, env)) {
    for (const [role, entry] of Object.entries(roster.entries)) {
      if (hit(entry)) return { role, task: roster.task, entry: address(entry) };
    }
  }
  return null;
}

// The text the hook puts in front of the standup skill: the other roles of the principal's
// task, each with its address, its standup file and the notice to send, ready-made so
// nothing is built by hand. It changes nothing.
function standupNote(sessionId, argText, env) {
  const state = readState(sessionId, env);
  if (!state) {
    return (
      'WORKFLOW STANDUP: this session holds no workflow role, so it has no task. Send nothing. ' +
      "Tell the user to type /workflow:standup in the principal's terminal of the task."
    );
  }
  if (state.role !== 'principal-engineer') {
    return (
      `WORKFLOW STANDUP: this session holds the ${state.role} role on task ${state.task}. The standup is held by ` +
      `the principal, who collects every role's report and gives the user the summary. Send nothing and write ` +
      `nothing. Tell the user to type /workflow:standup in the principal's terminal.`
    );
  }
  const arg = String(argText || '').trim();
  if (arg && arg !== state.task) {
    return (
      `WORKFLOW STANDUP: this session holds the ${state.role} role on task ${state.task} and holds a standup only ` +
      `for that task. Send nothing. Tell the user to type /workflow:standup in the principal's terminal of the task they mean.`
    );
  }
  const file = (name) => path.join(state.dir, name);
  const roster = rosterIn(state.dir);
  const own = roster && roster.entries[state.role];
  const lines = [
    `WORKFLOW STANDUP for task ${state.task}. This session holds the ${state.role} role.`,
    `Task folder: ${state.dir}`,
    `Your own report: ${file(`standup-${state.role}.md`)}`,
    `Summary: ${file('standup.md')}`,
    own
      ? `Your own line in sessions.md gives your address as "${address(own)}". Reports come back to that address.`
      : `You have no line in sessions.md, so reports cannot reach you: do the Joining steps first.`,
  ];
  for (const role of ROLES.filter((r) => r !== state.role)) {
    const entry = roster && roster.entries[role];
    if (!entry) {
      lines.push(`${role}: not joined (no line in sessions.md). Send it nothing. The user opens it with /workflow:${role} ${state.task}`);
      continue;
    }
    lines.push(
      `${role}: address "${address(entry)}". If the session list shows exactly that, send it this notice, unchanged:`,
      `[workflow] task=${state.task} from=${state.role} to=${role}`,
      `file: ${file(`standup-${role}.md`)}`,
      'ask: standup: write this file, then reply with one standup report notice'
    );
  }
  return lines.join('\n');
}

// The task name is the key. A session that holds a role may not message a session of
// another task at all, and a workflow notice may only go to the session that its own
// task's sessions.md lists for the role it names.
function onSendMessage(input, env) {
  if (input.tool_name !== 'SendMessage') return '';
  const to = input.tool_input && input.tool_input.to;
  const message = input.tool_input && input.tool_input.message;
  if (typeof message !== 'string') return '';
  const isNotice = message.trimStart().startsWith('[workflow]');

  const state = readState(input.session_id, env);
  if (!state) {
    return isNotice
      ? deny('This session holds no workflow role, so it cannot send a workflow notice. A role is taken with /workflow:<role> <task>.')
      : '';
  }
  const mine = `This session holds the ${state.role} role on task ${state.task}`;
  const roster = rosterIn(state.dir);
  if (!isNotice) {
    // A plain message: anywhere except a session that belongs to another task.
    const foreign = typeof to === 'string' ? foreignOwner(to, roster, state.dir, env) : null;
    return foreign
      ? deny(
          `${mine}. ${foreign.entry} is the ${foreign.role} of task ${foreign.task}. Tasks do not message ` +
            `each other. Send only to the sessions in ${path.join(state.dir, 'sessions.md')}, or tell the user.`
        )
      : '';
  }
  // A notice: the checks below pin it to this task's own roster.
  const head = /^\[workflow\][ \t]+task=(\S+)[ \t]+from=(\S+)[ \t]+to=(\S+)[ \t]*(?:\n|$)/.exec(message.trimStart());
  if (!head) return deny(`A workflow notice starts with the line: ${NOTICE_FORM}`);
  const [, task, from, target] = head;
  if (task !== state.task) {
    return deny(`${mine}. It cannot send a notice for task ${task}. Notices never cross tasks.`);
  }
  if (from !== state.role) return deny(`${mine}. Its notices carry from=${state.role}, not from=${from}.`);
  if (!ROLES.includes(target)) return deny(`to=${target} is not a workflow role. Roles: ${ROLES.join(', ')}.`);

  if (!roster) {
    return deny(`${path.join(state.dir, 'sessions.md')} does not exist yet. Do the Joining steps first.`);
  }
  const entry = roster.entries[target];
  if (!entry) {
    return deny(
      `No ${target} has joined task ${state.task} (${roster.file} has no ${target} line). ` +
        `Tell the user to open that terminal and run /workflow:${target} ${state.task}. Do not send it anywhere else.`
    );
  }
  // The short id is the address: session names are not unique across tasks.
  const { id } = splitEntry(entry);
  const addressed = typeof to === 'string' && (id ? to.includes(`[${id}]`) : to.trim() === entry);
  if (!addressed) {
    return deny(
      `The ${target} of task ${state.task} is ${address(entry)}, from ${roster.file}. Address the notice to exactly ` +
        `that, name and short id. If it cannot be reached, tell the user to reopen it; never send to a session of another task.`
    );
  }
  const file = /^file:[ \t]*(.+)$/m.exec(message);
  if (file && !path.resolve(file[1].trim()).startsWith(state.dir + path.sep)) {
    return deny(`A notice for task ${state.task} points at a file inside ${state.dir}, not ${file[1].trim()}.`);
  }
  return '';
}

// Only the principal asks the user. An engineer or QA session that reaches for the question
// dialog is sent to the principal instead; the principal and sessions without a role are untouched.
function onAskUser(input, env) {
  const state = readState(input.session_id, env);
  if (!state || state.role === 'principal-engineer') return '';
  return deny(
    `This session holds the ${state.role} role on task ${state.task}. Only the principal asks the user. ` +
      `Do not put this question to the user, not in plain text either. If plan.md or the repo decides it, ` +
      `decide and carry on. Otherwise write it in ${path.join(state.dir, `questions-${state.role}.md`)} and ` +
      `send the principal a question notice (Questions, in the workflow rules), then carry on with whatever ` +
      `does not depend on the answer. If the principal cannot be reached, tell the user in one line which ` +
      `terminal to open.`
  );
}

function handle(input, env) {
  try {
    if (input.hook_event_name === 'UserPromptSubmit') return onPrompt(input, env);
    if (input.hook_event_name === 'SessionStart') return onSessionStart(input, env);
    if (input.hook_event_name === 'PreToolUse') {
      return input.tool_name === 'AskUserQuestion' ? onAskUser(input, env) : onSendMessage(input, env);
    }
  } catch {
    // fall through: a broken hook must stay silent
  }
  return '';
}

module.exports = { ROLES, TASK_RE, parseRoleCommand, statePath, workflowHome, taskDir, readState, handle };

if (require.main === module) {
  let raw = '';
  process.stdin.on('data', (d) => (raw += d));
  process.stdin.on('end', () => {
    try {
      process.stdout.write(handle(JSON.parse(raw), process.env));
    } catch {
      // bad input: print nothing
    }
    process.exitCode = 0;
  });
}
