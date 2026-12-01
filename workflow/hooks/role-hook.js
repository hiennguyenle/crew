#!/usr/bin/env node
// Workflow role hook. Three jobs, all keyed on the session id:
//   UserPromptSubmit  records which role and task a session holds (one role, one task)
//                     and names the session <task>-<role>
//   SessionStart      puts the role text back after resume and compaction
//   PreToolUse        blocks a workflow notice addressed outside the sender's own task
// Must never get in the way by accident: any unexpected failure prints nothing and exits 0.

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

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
  return { role, task, cwd: safeCwd(state.cwd) };
}

function onPrompt(input, env) {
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
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, JSON.stringify({ role: cmd.role, task: cmd.task, cwd: safeCwd(input.cwd) }));
  // Names the session <task>-<role>, as /rename would: `claude --resume <task>-<role>` finds it later.
  return JSON.stringify({
    hookSpecificOutput: { hookEventName: 'UserPromptSubmit', sessionTitle: `${cmd.task}-${cmd.role}` },
  });
}

function onSessionStart(input, env) {
  if (!RESTORE_SOURCES.includes(input.source)) return '';
  const state = readState(input.session_id, env);
  if (!state) return '';
  const { role, task, cwd } = state;
  const skill = readText('skills', role, 'SKILL.md')
    .replace(/^---\n[\s\S]*?\n---\n/, '')
    .replaceAll('$ARGUMENTS', task);
  // The rules are pointed at, not inlined: injected hook text is capped at 10,000 characters.
  const header =
    `WORKFLOW ROLE ACTIVE. This session holds the ${role} role on task ${task}` +
    `${cwd ? ` (started in ${cwd})` : ''}. The role text follows. Before acting, read the ` +
    `workflow rules at ${path.join(__dirname, '..', 'RULES.md')}, re-read the task folder ` +
    `docs/workflow/${task}/ at the repo top level, and check that your line in sessions.md ` +
    `still names this session (name and short id); rewrite it if not.`;
  return output('SessionStart', [header, skill.trim()].filter(Boolean).join('\n\n'));
}

const NOTICE_FORM = '[workflow] task=<task> from=<role> to=<role>';

function deny(reason) {
  return JSON.stringify({
    hookSpecificOutput: { hookEventName: 'PreToolUse', permissionDecision: 'deny', permissionDecisionReason: reason },
  });
}

// The task's sessions.md, found by walking up from the session's folder to the repo top level.
function readRoster(task, startDirs) {
  for (const start of startDirs) {
    if (typeof start !== 'string' || !path.isAbsolute(start)) continue;
    for (let dir = start; ; dir = path.dirname(dir)) {
      const roster = rosterIn(path.join(dir, 'docs', 'workflow', task));
      if (roster) return roster;
      if (dir === path.dirname(dir)) break;
    }
  }
  return null;
}

function splitEntry(entry) {
  const m = /^(.*?)\s*\[([^\]\s]+)\]\s*$/.exec(entry);
  return m ? { name: m[1], id: m[2] } : { name: entry.trim(), id: null };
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

// Every other task's roster this machine knows about: the other tasks in this repo,
// and the task of every session that has taken a role (their repos may differ).
function otherRosters(own, env) {
  const found = new Map();
  const add = (roster) => {
    if (roster && roster.file !== (own && own.file) && !found.has(roster.file)) found.set(roster.file, roster);
  };
  try {
    if (own) {
      const root = path.dirname(path.dirname(own.file));
      for (const name of fs.readdirSync(root)) add(rosterIn(path.join(root, name)));
    }
  } catch {}
  try {
    const dir = path.dirname(statePath('x', env));
    for (const name of fs.readdirSync(dir).slice(0, 500)) {
      const other = readState(name.replace(/\.json$/, ''), env);
      if (other && other.cwd) add(readRoster(other.task, [other.cwd]));
    }
  } catch {}
  return [...found.values()];
}

// Whose session is `to`, if it belongs to another task.
function foreignOwner(to, own, env) {
  const target = to.trim();
  const hit = (entry) => {
    const { name, id } = splitEntry(entry);
    return id ? target.includes(`[${id}]`) || target === name : target === name;
  };
  // Addressed by short id to this task's own roster: never foreign.
  if (own && Object.values(own.entries).some((e) => splitEntry(e).id && target.includes(`[${splitEntry(e).id}]`))) return null;
  for (const roster of otherRosters(own, env)) {
    for (const [role, entry] of Object.entries(roster.entries)) {
      if (hit(entry)) return { role, task: roster.task, entry };
    }
  }
  return null;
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
  const roster = readRoster(state.task, [input.cwd, state.cwd]);
  if (!isNotice) {
    // A plain message: anywhere except a session that belongs to another task.
    const foreign = typeof to === 'string' ? foreignOwner(to, roster, env) : null;
    return foreign
      ? deny(
          `${mine}. ${foreign.entry} is the ${foreign.role} of task ${foreign.task}. Tasks do not message ` +
            `each other. Send only to the sessions in docs/workflow/${state.task}/sessions.md, or tell the user.`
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
    return deny(`No docs/workflow/${state.task}/sessions.md was found above this folder. Do the Joining steps first.`);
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
      `The ${target} of task ${state.task} is ${entry}, from ${roster.file}. Address the notice to exactly ` +
        `that, name and short id. If it cannot be reached, tell the user to reopen it; never send to a session of another task.`
    );
  }
  const file = /^file:[ \t]*(.+)$/m.exec(message);
  if (file && !file[1].includes(`docs/workflow/${state.task}/`)) {
    return deny(`A notice for task ${state.task} points at a file inside docs/workflow/${state.task}/, not ${file[1].trim()}.`);
  }
  return '';
}

function handle(input, env) {
  try {
    if (input.hook_event_name === 'UserPromptSubmit') return onPrompt(input, env);
    if (input.hook_event_name === 'SessionStart') return onSessionStart(input, env);
    if (input.hook_event_name === 'PreToolUse') return onSendMessage(input, env);
  } catch {
    // fall through: a broken hook must stay silent
  }
  return '';
}

module.exports = { ROLES, parseRoleCommand, statePath, handle };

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
