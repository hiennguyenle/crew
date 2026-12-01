#!/usr/bin/env node
// Records which workflow role a session holds (UserPromptSubmit) and puts the role
// text back after resume and compaction (SessionStart). Must never block a prompt:
// any failure prints nothing and exits 0.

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

function onPrompt(input, env) {
  const cmd = parseRoleCommand(input.prompt);
  if (!cmd) return '';
  if (!cmd.task) return output('UserPromptSubmit', NO_TASK);
  const file = statePath(input.session_id, env);
  if (!file) return '';
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, JSON.stringify({ role: cmd.role, task: cmd.task, cwd: safeCwd(input.cwd) }));
  return '';
}

function onSessionStart(input, env) {
  if (!RESTORE_SOURCES.includes(input.source)) return '';
  const file = statePath(input.session_id, env);
  if (!file) return '';
  const state = JSON.parse(fs.readFileSync(file, 'utf8'));
  if (!state || typeof state !== 'object') return '';
  const { role, task } = state;
  // The state file is re-validated: its role becomes part of a path below.
  if (!ROLES.includes(role) || typeof task !== 'string' || !TASK_RE.test(task)) return '';
  const cwd = safeCwd(state.cwd);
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

function handle(input, env) {
  try {
    if (input.hook_event_name === 'UserPromptSubmit') return onPrompt(input, env);
    if (input.hook_event_name === 'SessionStart') return onSessionStart(input, env);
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
