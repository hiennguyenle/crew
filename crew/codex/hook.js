#!/usr/bin/env node
const fs = require('node:fs');
const path = require('node:path');
const { store, read, save, live } = require('./store');
const { checklist, dispatchResult, ready, guard, bind, member, seats, address, outstanding, settled } = require('./guards');
const { parseTeamCommand, repoRoot, TASK_RE } = require('../hooks/role-hook');
const { stage } = require('../hooks/continue');
const pause = require('../hooks/pause');
const status = require('../hooks/status');
const ROOT = path.dirname(__dirname);
const quote = (s) => "'" + s.replaceAll("'", "'\\''") + "'";
const commands = [
  'import',
  'pause',
  'continue',
  'cleanup',
  'new-task',
  'status',
  'standup',
  'estimation',
  'doctor',
  'restart',
  'teleport',
  'name',
];
function parse(prompt) {
  const hit = /^\$(?:crew:)?crew(?=\s|$)\s*([\s\S]*)$/i.exec(prompt.trim());
  if (!hit) return;
  const rest = hit[1].trim(),
    first = rest.split(/\s+/)[0];
  return commands.includes(first) ? [first, rest.slice(first.length).trim()] : ['start', rest];
}
function skill(home) {
  const user = path.join(home, 'skills/brainstorming/SKILL.md');
  if (fs.existsSync(user)) return user;
  const base = path.join(home, 'plugins/cache');
  for (const source of fs.readdirSync(base, { withFileTypes: true, recursive: false })) {
    if (!source.isDirectory()) continue;
    const dir = path.join(base, source.name, 'superpowers');
    if (!fs.existsSync(dir)) continue;
    for (const version of fs.readdirSync(dir).sort((a, b) => b.localeCompare(a, undefined, { numeric: true }))) {
      const file = path.join(dir, version, 'skills/brainstorming/SKILL.md');
      if (fs.existsSync(file)) return file;
    }
  }
}
function loadSkill(home) {
  if (!fs.existsSync(path.join(home, 'plugins/cache')) && !fs.existsSync(path.join(home, 'skills/brainstorming/SKILL.md'))) return;
  return skill(home);
}
function approved(s) {
  const plan = path.join(s.dir, 'plan.md');
  if (!fs.lstatSync(plan, { throwIfNoEntry: false })?.isFile()) throw Error('Write the plan first.');
  if (s.unnamed) throw Error('Confirm the name first with $crew name <name>.');
  if (s.skill && !s.brainstormed) throw Error('Complete brainstorming first.');
  const text = fs.readFileSync(plan, 'utf8');
  if (!/^Start: not approved\r?(\n|$)/.test(text)) throw Error('The first line must be Start: not approved.');
  fs.writeFileSync(plan, text.replace(/^Start: not approved/, 'Start: approved by the user'));
  s.approved = true;
}
function note(s) {
  const active = s.approved && stage(s.dir).approved;
  const names = seats(s)
    .map((n) => n + ' = ' + address(s, n))
    .join(', ');
  const first =
    s.skill && !s.brainstormed
      ? 'Before writing a plan, load and follow brainstorming with this exact shell command alone, without truncation: cat ' +
        quote(s.skill)
      : !s.brainstormed
        ? 'Brainstorming unavailable. Tell the user and clarify requirements directly.'
        : '';
  const step = stage(s.dir).closed
    ? 'Closed. Use $crew new-task <name> for changes.'
    : pause.pausedIn(s.dir)
      ? 'Paused. No work.'
      : active
        ? 'Start approved. Spawn only missing named workers, fork_turns none. Reuse idle workers with followup_task.'
        : 'No spawning. First plan line: Start: not approved. After design approval ask the user to type approve start.';
  return [
    'CREW CODEX ACTIVE. You are the lead. Follow ' + path.join(ROOT, 'codex/skills/crew/SKILL.md'),
    'Task folder: ' + s.dir,
    'Native names: ' + names,
    'Already assigned: ' + (Object.keys(s.team).join(', ') || 'none'),
    first,
    s.unnamed ? 'Ask for $crew name <confirmed-name> before approval.' : '',
    step,
  ]
    .filter(Boolean)
    .join('\n');
}
function runPrompt(e, s, db, env) {
  const prompt = e.prompt.trim();
  const [cmd, arg] = parse(prompt) || [];
  const project = () => db.project(repoRoot(e.cwd));
  if (cmd === 'doctor')
    return (
      'CREW CODEX doctor: prompt hook active, Node ' +
      process.version +
      ', plugin ' +
      require('../.codex-plugin/plugin.json').version +
      '. ' +
      (loadSkill(db.home) ? 'Brainstorming found.' : 'Brainstorming unavailable.') +
      ' Check hook trust and agents.max_threads before starting. No settings changed.'
    );
  if (cmd === 'cleanup' && arg && arg.split(/\s+/)[0] !== s?.task) {
    const [task, confirm, ...rest] = arg.split(/\s+/);
    const dir = project().locate(task);
    if (!dir || !read(path.join(dir, '.owner.json'))?.closed || !stage(dir).closed || !ready({ dir, approved: true }))
      throw Error('Only a released, closed task may be deleted.');
    if (confirm !== 'confirm' || rest.length) return 'Review ' + dir + ' and type $crew cleanup ' + task + ' confirm';
    fs.rmSync(dir, { recursive: true });
    return 'Deleted only ' + dir;
  }
  if (cmd === 'start' || cmd === 'new-task') {
    if (s && cmd === 'start') throw Error('Already leading ' + s.task + '. Use $crew new-task after closure.');
    if (cmd === 'new-task' && (!s || !stage(s.dir).closed || !ready(s) || !settled(s, e.transcript_path)))
      throw Error('Close and collect every outstanding reply first.');
    const { task, request } = parseTeamCommand('/crew ' + arg);
    if (!task) throw Error('Supply a name or request.');
    let name = task;
    if (request) for (let i = 2; project().locate(name); i++) name = task + '-' + i;
    const next = db.claim(name, true);
    next.generation = s ? (s.generation || 0) + 1 : 0;
    next.unnamed = !!request;
    next.skill = loadSkill(db.home);
    next.cwd = e.cwd;
    if (s) save(path.join(s.dir, '.owner.json'), { closed: true, approved: true, token: s.token });
    s = next;
  } else if (cmd === 'import') {
    const [task, confirm, ...rest] = arg.split(/\s+/);
    if (s || confirm !== 'confirm' || rest.length)
      throw Error('Review the transferred plan in a fresh session, then use $crew import <name> confirm.');
    s = db.claim(task, false, true);
    s.cwd = e.cwd;
    pause.lift(s.dir);
  } else if (cmd === 'continue' && !s) {
    if (!arg) return 'Available Codex tasks: ' + project().list().join(', ') + '. Use $crew continue <name>.';
    s = db.claim(arg, false);
    s.cwd = e.cwd;
    if (!stage(s.dir).approved) s.skill = loadSkill(db.home);
  }
  if (!s) {
    if (cmd) throw Error('Start or continue a Codex task first.');
    return;
  }
  let extra = '';
  delete s.transfer;
  if (cmd === 'name') {
    if (!s.unnamed || !TASK_RE.test(arg)) throw Error('Expected a valid name for an unnamed task.');
    if (s.task !== arg) {
      if (db.project(s.repo).locate(arg)) throw Error('Task already exists.');
      const dest = path.join(path.dirname(s.dir), arg);
      fs.renameSync(s.dir, dest);
      s.dir = dest;
      s.task = arg;
    }
    s.unnamed = false;
  } else if (cmd === 'pause') {
    pause.mark(s.dir);
    extra = 'Send PAUSE notices only to current workers. Wait for acknowledgments and report running commands separately.';
  } else if (cmd === 'continue') {
    if (arg && arg !== s.task) throw Error('This lead already has a different task.');
    pause.lift(s.dir);
    extra = 'Read existing files and continue only outstanding work. Notify current workers.';
  } else if (cmd === 'status') {
    const board = status.status(s.dir, { members: Object.values(s.team).map((w) => ({ name: w.name, isActive: w.active })) });
    extra = status.board(board) + '\n' + require('../hooks/report').page({ dir: s.dir, mode: 'codex' }, null, env);
  } else if (cmd === 'standup' || cmd === 'estimation') {
    extra =
      'Request ' +
      cmd +
      ' from each current worker. ' +
      (cmd === 'estimation'
        ? 'Collect estimates per RULES.md and use $crew estimation report once all are ready.'
        : 'Summarize completed, pending and blocked work.');
    if (cmd === 'estimation' && arg === 'report')
      extra = require('../hooks/estimate').combine(s.dir, null, {}, new Date(), Object.values(s.team));
  } else if (cmd === 'cleanup') {
    if (arg !== s.task + ' confirm')
      return 'Request confirmation to delete the closed Codex task folder ' + s.dir + ' with $crew cleanup ' + s.task + ' confirm';
    if (!stage(s.dir).closed || !settled(s, e.transcript_path) || !ready(s)) throw Error('Only a closed, settled task may be deleted.');
    fs.rmSync(s.dir, { recursive: true });
    save(db.file, { detached: true });
    return 'Deleted only ' + s.dir;
  } else if (cmd === 'restart' || cmd === 'teleport') {
    if (cmd === 'restart' && arg && arg !== s.task + ' confirm')
      throw Error('Expected $crew restart or $crew restart ' + s.task + ' confirm.');
    const missing = outstanding(s, e.transcript_path);
    if (missing.length && !(cmd === 'restart' && arg === s.task + ' confirm'))
      throw Error(
        'Outstanding workers: ' +
          missing.join(', ') +
          '. Verify all work has stopped, then type $crew restart ' +
          s.task +
          ' confirm to abandon these replies.',
      );
    pause.mark(s.dir);
    if (cmd === 'restart') {
      // The Codex app server can outlive the terminal. Revoke this session before allowing a fresh lead.
      const closed = stage(s.dir).closed && ready(s);
      save(path.join(s.dir, '.owner.json'), {
        released: true,
        closed,
        host: require('node:os').hostname(),
        approved: s.approved,
        brainstormed: s.brainstormed,
        unnamed: s.unnamed,
      });
      const next = closed
        ? 'In a fresh session start a new task or delete the evidence with $crew cleanup ' + s.task + ' confirm.'
        : 'Exit this process. Restart Codex in this checkout and type $crew continue ' + s.task;
      return 'Task released. ' + (missing.length ? 'Abandoned replies from ' + missing.join(', ') + '. ' : '') + next;
    }
    if (cmd === 'teleport') {
      const [host, dest, confirm, ...rest] = arg.split(/\s+/);
      if (!require('../hooks/teleport').HOST_RE.test(host) || !dest?.startsWith('/') || rest.length || !s.approved || stage(s.dir).closed)
        throw Error('Use $crew teleport <host> <absolute-path> on an approved open task.');
      if (confirm === 'confirm') {
        s.transfer = { host, dest };
        extra = 'Run only this confirmed handoff command: node ' + quote(path.join(__dirname, 'transfer.js')) + ' ' + quote(e.session_id);
      } else
        extra =
          'Review all task Markdown and evidence files before sending them. To send, type $crew teleport ' + host + ' ' + dest + ' confirm';
    }
  } else if (!cmd && /^approve start$/i.test(prompt) && !s.approved) approved(s);
  db.update(s);
  return note(s) + '\n' + extra;
}
function handle(e, env = process.env) {
  const kind = e.hook_event_name;
  const context = (text) => (text ? { hookSpecificOutput: { hookEventName: kind, additionalContext: text } } : undefined);
  const deny = (reason) => ({
    hookSpecificOutput: { hookEventName: 'PreToolUse', permissionDecision: 'deny', permissionDecisionReason: reason },
  });
  try {
    if (!e.session_id && kind !== 'UserPromptSubmit') return;
    const db = store(e, env);
    if (!fs.existsSync(db.file) && !(kind === 'UserPromptSubmit' && parse(e.prompt))) return;
    return db.locked(() => {
      const cancel = kind === 'UserPromptSubmit' && !e.agent_id && /^\$(?:crew:)?crew teleport cancel(?: |$)/.test(e.prompt.trim());
      const s = db.load(cancel);
      if (cancel) {
        if (!s?.transfer) throw Error('No pending transfer.');
        const file = path.join(s.dir, 'teleported.md');
        const text = fs.readFileSync(file, 'utf8');
        const pid = /^Pending (\d+) /m.exec(text);
        if (!pid && !text.endsWith('\nUnconfirmed\n')) throw Error('Completed transfer. Continue at the destination.');
        if (pid && live(Number(pid[1]))) throw Error('Transfer still running.');
        const [, arg] = parse(e.prompt);
        if (arg === 'cancel')
          return context(
            'Verify that no receiver is running and no copy exists at ' +
              s.transfer.host +
              ':' +
              s.transfer.dest +
              ' before typing $crew teleport cancel ' +
              s.task +
              ' confirm',
          );
        if (arg !== 'cancel ' + s.task + ' confirm') throw Error('Wrong task or missing confirmation.');
        fs.unlinkSync(file);
        delete s.transfer;
        db.update(s);
        return context('Transfer cancelled. Source paused. Use $crew continue or retry teleport.');
      }
      if (e.detachedTask && !(kind === 'UserPromptSubmit' && parse(e.prompt)))
        return { systemMessage: 'Crew task ' + e.detachedTask + ' disappeared. Session detached.' };
      if (s && !e.agent_id && !s.closed && stage(s.dir).closed) s.closed = ready(s) && settled(s, e.transcript_path);
      if (kind === 'UserPromptSubmit' && !e.agent_id) return context(runPrompt(e, s, db, env));
      if (!s) return;
      if (kind === 'SessionStart' && !e.agent_id) {
        db.update(s);
        return context(note(s));
      }
      if (kind === 'SubagentStart') {
        bind(s, e);
        db.update(s);
        const worker = member(s, e.agent_id);
        return context(
          worker
            ? 'Crew role ' +
                worker.name +
                '. Task folder ' +
                s.dir +
                '. Read ' +
                path.join(ROOT, 'codex/skills/crew/SKILL.md') +
                '. Return results only to the lead.'
            : 'Unassigned. Stop.',
        );
      }
      if (kind === 'PreToolUse') {
        const reason = guard(s, e);
        if (reason) return deny(reason);
      } else if (kind === 'PostToolUse') {
        dispatchResult(s, e);
        const cmd = e.tool_input?.command;
        const m = member(s, e.agent_id);
        if (e.agent_id && m && e.tool_name === 'apply_patch' && cmd) {
          const name = checklist(m.name);
          const text = require('../hooks/continue').read(s.dir, name) || '';
          const count = (text.match(/^- \[[xX]\]/gm) || []).length;
          if (cmd.includes(name) && count > (m.completed || 0)) {
            const ticks = (m.ticks ||= []);
            ticks.push({ at: Date.now(), n: count - (m.completed || 0) });
          }
          m.completed = count;
        }
        if (
          s.skill &&
          !e.agent_id &&
          e.tool_name === 'Bash' &&
          cmd === 'cat ' + quote(s.skill) &&
          typeof e.tool_response === 'string' &&
          e.tool_response.trim() === fs.readFileSync(s.skill, 'utf8').trim()
        )
          s.brainstormed = true;
      } else if (kind === 'SubagentStop') {
        const m = member(s, e.agent_id);
        if (m) m.active = false;
      } else return;
      db.update(s);
    });
  } catch (error) {
    const msg = 'CREW STOP: ' + error.message;
    if (kind === 'PreToolUse') return deny(msg);
    if (kind === 'UserPromptSubmit' || kind === 'SessionStart') return context(msg);
    return { systemMessage: msg };
  }
}
module.exports = { handle };
if (require.main === module) {
  const output = handle(JSON.parse(fs.readFileSync(0, 'utf8')));
  if (output) console.log(JSON.stringify(output));
}
