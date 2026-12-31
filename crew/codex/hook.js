#!/usr/bin/env node
const fs = require('node:fs');
const path = require('node:path');
const { detached, store, read, save, live, within } = require('./store');
const { mateLine, workerInstruction, checklist, dispatchResult, ready, guard, bind, member, seats, address, outstanding, settled } = require('./guards');
const { parseTeamCommand, repoRoot, TASK_RE, adoptOpen, draftLine } = require('../hooks/role-hook');
const { stage } = require('../hooks/continue');
const goal = require('../hooks/goal');
const pause = require('../hooks/pause');
const status = require('../hooks/status');
const handover = require('../hooks/handover');
const { instructions, startQuestion, request, selection } = require('./confirmation');
const ROOT = path.dirname(__dirname);
const quote = (s) => "'" + s.replaceAll("'", "'\\''") + "'";
const commands = [
  'import',
  'pause',
  'continue',
  'cleanup',
  'new-task',
  'status',
  'visualize',
  'standup',
  'estimation',
  'doctor',
  'restart',
  'teleport',
  'migrate',
  'handoff',
  'name',
  'tasks',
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
  const no = goal.startRefusal(s.dir);
  if (no) throw Error(no);
  fs.writeFileSync(plan, text.replace(/^Start: not approved/, 'Start: approved by the user'));
  s.approved = true;
}
const deleteQuestion = (task, dir) => {
  const later = goal.ideas(dir);
  return 'Delete Crew task ' + task + ' and its evidence' + (later.length ? ', with ' + goal.count(later) + ' in later.md' : '') + '?';
};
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
        : 'No spawning. First plan line: Start: not approved. The plan needs a "Goal:" line and "## Done when" items ("The goal", in RULES.md): without them the start is refused. After design approval and writing the plan, ' +
          (mateLine(s.dir) === null ? 'settle the teammates\' model and effort with the user and write the Teammates line, then ' : '') +
          instructions(startQuestion(s.task));
  return [
    'CREW CODEX ACTIVE. You are the lead. Follow ' + path.join(ROOT, 'codex/skills/crew/SKILL.md'),
    'Use request_user_input for every user decision and confirmation. In Default mode use request_user_input_async.',
    stage(s.dir).closed || pause.pausedIn(s.dir) ? '' : workerInstruction(s),
    'Task folder: ' + s.dir,
    'Brief command: node ' + quote(path.join(ROOT, 'hooks/brief.js')) + ' ' + quote(s.dir) + ' <lead, or a name below>',
    'Native names: ' + names,
    'Already assigned: ' + (Object.keys(s.team).filter((key) => s.team[key].id).join(', ') || 'none'),
    first,
    goal.focusLine(s.dir),
    !active && goal.ideas(s.dir).length ? 'later.md came along from the last task (' + goal.count(goal.ideas(s.dir)) + '): take out the ones this task does.' : '',
    draftLine(s.dir),
    adoptOpen(s.dir)
      ? 'A session without Crew did the work so far. Before the first spawn ask the user in the picker whether that session is closed. ' +
        'Tell each worker to read its file before it writes its checklist: engineers before-crew-engineer.md, QA before-crew-qa.md.'
      : '',
    s.unnamed ? 'Confirm the working name before starting. ' + instructions('Name this Crew task ' + s.task + '?') : '',
    step,
  ]
    .filter(Boolean)
    .join('\n');
}
function runPrompt(e, s, db, env, confirmed = false) {
  const prompt = e.prompt.trim();
  let [cmd, arg] = parse(prompt) || [];
  const project = () => db.project(repoRoot(e.cwd));
  if (['migrate', 'handoff'].includes(cmd) && !s && !confirmed && /\s/.test(arg) && !(cmd === 'migrate' && /^\S+\s+closed$/.test(arg))) {
    // "migrate koi please" means the task koi. "migrate the database to v2" is a request for a new one. A handoff opens no task to lead.
    const [name] = arg.split(/\s+/);
    const known = TASK_RE.test(name) && ['.crew', '.crew-codex'].some((store) => fs.existsSync(path.join(repoRoot(e.cwd), store, name)));
    [cmd, arg] = known ? [cmd, name] : cmd === 'handoff' ? [cmd, ''] : ['start', cmd + ' ' + arg];
  }
  let arrived = '';
  // Every Crew task on this machine, of both tools: it only reads, and needs no task in this session (hooks/tasks.js).
  if (cmd === 'tasks') return require('../hooks/tasks').note(e.cwd, env);
  if (cmd === 'doctor')
    return (
      'CREW CODEX doctor: prompt hook active, Node ' +
      process.version +
      ', plugin ' +
      require('../.codex-plugin/plugin.json').version +
      '. ' +
      (loadSkill(db.home) ? 'Brainstorming found.' : 'Brainstorming unavailable.') +
      ' Check hook trust and agents.max_threads before starting. No settings changed.' +
      (s && fs.existsSync(s.dir) ? ' Task ' + s.task + '. ' + require('../hooks/brief.js').sizes(s.dir) : '')
    );
  if (cmd === 'cleanup' && arg && !/^[A-Za-z0-9._-]+(?: confirm)?$/.test(arg)) throw Error('Expected $crew cleanup <task>.');
  if (cmd === 'cleanup' && arg && arg.split(/\s+/)[0] !== s?.task) {
    const [task] = arg.split(/\s+/);
    const dir = project().locate(task);
    if (!dir || !read(path.join(dir, '.owner.json'))?.closed || !stage(dir).closed || !ready({ dir, approved: true }))
      throw Error('Only a released, closed task may be deleted.');
    if (!confirmed) return request(db, dir, '$crew cleanup ' + task, deleteQuestion(task, dir));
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
    next.unnamed = !!request;
    next.skill = loadSkill(db.home);
    next.cwd = e.cwd;
    if (s) {
      save(path.join(s.dir, '.owner.json'), { closed: true, approved: true, token: s.token });
      goal.takeLater(s.dir, next.dir);
    }
    s = next;
  } else if (cmd === 'import') {
    const [task, confirm, ...rest] = arg.split(/\s+/);
    if (s || !task || (confirm && confirm !== 'confirm') || rest.length)
      throw Error('Review the transferred plan in a fresh session, then use $crew import <name>.');
    if (!confirmed) {
      const dir = project().locate(task);
      if (!dir || !read(path.join(dir, '.incoming.json'))) throw Error('No incoming task.');
      return request(db, dir, '$crew import ' + task, 'Import Crew task ' + task + '?');
    }
    s = db.claim(task, false, true);
    s.cwd = e.cwd;
    pause.lift(s.dir);
  } else if (cmd === 'handoff' && !s) {
    const stop = 'CREW HANDOFF STEPS. The user hands this session\'s work over to a Crew team, which starts later from files you write now, here or in Claude Code. You take no Crew role. ' +
      'Finish the edit in hand. Start nothing new. Revert nothing. Commit nothing. ';
    if (!arg) return stop + 'The task needs a name first. Suggest two or three short ones made from this work (letters, digits, dot, dash, underscore) and tell the user to type $crew handoff <name>, the name alone. Write nothing yet.';
    const [name, adopt] = arg.split(' ');
    const store = handover.named('codex', e.cwd, name);
    if (handover.draftBy(store) && !handover.drafts(store, e.session_id)) {
      if (!confirmed || !adopt)
        return request(db, store, '$crew handoff ' + name + ' adopt', 'Finish the hand-over of Crew task ' + name + ' here, after checking that the session that began it is closed and that its files are yours?');
      handover.adoptDraft('codex', store, e.session_id, env);
      confirmed = false;
    }
    arg = TASK_RE.test(name) ? path.basename(store) : name;
    const dir = handover.drafts(store, e.session_id) ? store : handover.openDraft('codex', arg, e.cwd, e.session_id, env);
    let why = handover.unfinished(dir).join('; ');
    if (confirmed && !why) {
      handover.closeDraft('codex', dir, e.cwd, env);
      db.handOff(dir, e.cwd);
      return (
        'HANDED OVER. Task ' + arg + ' waits in ' + dir + '. Tell the user to exit this session, so that two sessions never change the same code. To go on, they type: ' +
        handover.after('codex', dir, e.cwd) + '. Do nothing more on this work.'
      );
    }
    return (
      stop + (confirmed ? 'Not handed over yet: ' + why + '. Correct that, then ask again. ' : '') + handover.toWrite(dir) +
      '\nUse apply_patch. Only when all four are written, ask. If something the next team needs is not known, ask the user first, in a picker of its own. If the user types anything before the picker is answered, the question is void: tell them to type $crew handoff ' + arg +
      ' again. On Hold nothing is handed over. ' + request(db, dir, '$crew handoff ' + arg, 'Hand this work over as Crew task ' + arg + '?', true)
    );
  } else if (cmd === 'migrate' && !s) {
    const [task, closed] = arg.split(/\s+/);
    const o = handover.offer('codex', task, e.cwd, env);
    if (o.text) return 'CREW MIGRATE REPORT. Report this and stop. ' + o.text;
    // A handover undone while the picker was open is asked about again, as what it is now.
    if (!confirmed || (!o.ready && !closed))
      return request(
        db,
        o.dir,
        '$crew migrate ' + task + (o.ready ? '' : ' closed'),
        'Take over Crew task ' +
          task +
          ' from Claude Code' +
          (o.approved ? ' with its approved start' : '') +
          (o.ready ? '?' : ', after checking that its Claude terminals (lead, engineer, QA) are closed and its plan is yours?'),
      );
    let target;
    try {
      target = handover.move(o.dir, env);
    } catch (error) {
      return 'CREW STOP: Task ' + task + ' did not come over. ' + error.message + ' Report this. If $crew continue lists it now, it is taken up with $crew continue ' + task + '.';
    }
    s = db.claim(task, false);
    s.cwd = e.cwd;
    pause.lift(s.dir);
    arrived = handover.ARRIVED(o, target);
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
  let extra = arrived;
  delete s.transfer;
  if (cmd === 'name') {
    if (!s.unnamed || !TASK_RE.test(arg)) throw Error('Expected a valid name for an unnamed task.');
    if (!confirmed) return request(db, s.dir, prompt, 'Name this Crew task ' + arg + '?');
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
    const board = status.status(s.dir, { members: Object.values(s.team).filter((w) => w.id).map((w) => ({ name: w.name, isActive: w.active })) });
    extra = status.board({ ...board, goal: goal.progress(s.dir, board.rows).split('\n') }) + '\n' + require('../hooks/report').page({ dir: s.dir, mode: 'codex' }, null, env);
  } else if (cmd === 'visualize') {
    extra = require('../hooks/office').body({ dir: s.dir, task: s.task, mode: 'codex' }, env);
  } else if (cmd === 'standup' || cmd === 'estimation') {
    extra =
      'Request ' +
      cmd +
      ' from each current worker. ' +
      (cmd === 'estimation'
        ? 'Collect estimates per "Estimation" in rules/standup.md (beside RULES.md) and use $crew estimation report once all are ready.'
        : 'Summarize completed, pending and blocked work.');
    if (cmd === 'estimation' && arg === 'report')
      extra = require('../hooks/estimate').combine(s.dir, null, {}, new Date(), Object.values(s.team));
  } else if (cmd === 'cleanup') {
    if (!confirmed) return request(db, s.dir, '$crew cleanup ' + s.task, deleteQuestion(s.task, s.dir));
    if (!stage(s.dir).closed || !settled(s, e.transcript_path) || !ready(s)) throw Error('Only a closed, settled task may be deleted.');
    fs.rmSync(s.dir, { recursive: true });
    save(db.file, detached(s, ''));
    return 'Deleted only ' + s.dir;
  } else if ((cmd === 'migrate' && !arrived) || cmd === 'handoff') {
    // The same for both: the lead writes down what the next one needs and lets the task go. Either tool may take it up.
    const to = cmd === 'migrate' ? 'Hand Crew task ' + s.task + ' to Claude Code' : 'Hand over Crew task ' + s.task;
    if (arg && arg !== s.task && arg !== 'abandon') throw Error('This lead already has ' + s.task + '. Use $crew ' + cmd + ' to hand it over.');
    if (!fs.existsSync(path.join(s.dir, 'plan.md'))) {
      // The next lead goes through this draft with the user: neither the cut discussion nor a pause keeps it from being written.
      pause.lift(s.dir);
      s.brainstormed = true;
      db.update(s);
      return (
        'CREW ' + cmd.toUpperCase() + ' STEPS. No plan.md yet, and the next lead starts from it. Write ' + path.join(s.dir, 'plan.md') + ' now with apply_patch, as far as this conversation got: first line "Start: not approved", ' +
        'then the goal, the requirements, the decisions of the user, and one line "TODO: ..." for each open point. Approve nothing. Then tell the user to type $crew ' + cmd + ' again.'
      );
    }
    const why = handover.blocked(s.dir, env);
    if (why) throw Error('Task ' + s.task + ' cannot be handed over: ' + why);
    const missing = outstanding(s, e.transcript_path);
    const abandon = missing.length && arg === 'abandon';
    if (!confirmed) {
      if (!pause.pausedIn(s.dir)) pause.mark(s.dir);
      return (
        'CREW ' + cmd.toUpperCase() + ' STEPS. The user ' +
        (cmd === 'migrate' ? 'moves task ' + s.task + ' to Claude Code' : 'hands task ' + s.task + ' over to a new team, which takes it up later from the files, here or in Claude Code') +
        '. The task is paused. First send PAUSE to current workers, asking each for where it stopped and what the one who takes its place needs and the files do not say ' +
        '(how it builds, runs and tests, decisions and why, what failed, unfinished edits), and collect their replies. A reply from before that question does not count. Then write ' +
        path.join(s.dir, handover.NOTE) +
        ' with apply_patch, new, in a patch of its own: ' +
        handover.WHAT +
        '. Add a section for each worker with what its reply said. Only then ask. If the user types anything before the picker is answered, the question is void: tell them to type $crew ' + cmd + ' again. ' +
        'On Hold the task stays paused here, and $crew continue ends the pause. ' +
        request(
          db,
          s.dir,
          '$crew ' + cmd + (abandon ? ' abandon' : ''),
          to + (abandon ? ' and abandon replies from ' + missing.join(', ') + ' after verifying work stopped?' : '?'),
        )
      );
    }
    if (!pause.pausedIn(s.dir) || !handover.written(s.dir))
      // Said, not thrown: after a picker an error reaches the user only, and it is the lead that must write the file.
      return 'CREW ' + cmd.toUpperCase() + ' STEPS. Not handed over yet. Write ' + path.join(s.dir, handover.NOTE) + ' after the pause, then tell the user to type $crew ' + cmd + ' again.';
    if (missing.length && !abandon)
      return request(
        db,
        s.dir,
        '$crew ' + cmd + ' abandon',
        to + ' and abandon replies from ' + missing.join(', ') + ' after verifying work stopped?',
      );
    handover.letGo('codex', s.dir, s.cwd || e.cwd);
    save(path.join(s.dir, '.owner.json'), {
      released: true,
      host: require('node:os').hostname(),
      approved: s.approved,
      brainstormed: s.brainstormed,
      unnamed: s.unnamed,
    });
    save(db.file, detached({ ...s, cwd: s.cwd || e.cwd }));
    return 'HANDED OVER. This session no longer leads ' + s.task + '. To go on, the user types: ' + handover.after('codex', s.dir, s.cwd || e.cwd) + '.';
  } else if (cmd === 'restart' || cmd === 'teleport') {
    if (cmd === 'restart' && arg && arg !== s.task + ' confirm') throw Error('Expected $crew restart.');
    const missing = outstanding(s, e.transcript_path);
    if (missing.length && cmd !== 'restart')
      throw Error(
        'Outstanding workers: ' +
          missing.join(', ') +
          '. Verify all work has stopped, then use $crew restart to review outstanding replies.',
      );
    if (cmd === 'restart' && !confirmed)
      return request(
        db,
        s.dir,
        '$crew restart',
        missing.length
          ? 'Release ' + s.task + ' and abandon replies from ' + missing.join(', ') + ' after verifying work stopped?'
          : 'Release Crew task ' + s.task + ' for restart?',
      );
    if (cmd === 'restart') {
      pause.mark(s.dir);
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
        ? 'In a fresh session start a new task or delete the evidence with $crew cleanup ' + s.task + '.'
        : 'Exit this process. Restart Codex in this checkout and type $crew continue ' + s.task;
      return 'Task released. ' + (missing.length ? 'Abandoned replies from ' + missing.join(', ') + '. ' : '') + next;
    }
    if (cmd === 'teleport') {
      const [host, dest, confirm, ...rest] = arg.split(/\s+/);
      if (
        !require('../hooks/teleport').HOST_RE.test(host) ||
        !dest?.startsWith('/') ||
        (confirm && confirm !== 'confirm') ||
        rest.length ||
        !s.approved ||
        stage(s.dir).closed
      )
        throw Error('Use $crew teleport <host> <absolute-path> on an approved open task.');
      if (!confirmed)
        return request(
          db,
          s.dir,
          '$crew teleport ' + host + ' ' + dest,
          'Send Crew task ' + s.task + ' and its evidence to ' + host + ':' + dest + '?',
        );
      pause.mark(s.dir);
      s.transfer = { host, dest };
      extra = 'Run only this confirmed handoff command: node ' + quote(path.join(__dirname, 'transfer.js')) + ' ' + quote(e.session_id);
    }
  } else if (!cmd && /^approve start$/i.test(prompt) && !s.approved) {
    const no = goal.startRefusal(s.dir);
    if (no) throw Error(no);
    if (!confirmed) return request(db, s.dir, prompt, startQuestion(s.task));
    approved(s);
  }
  db.update(s);
  return note(s) + '\n' + extra;
}
// For a session whose task went to Claude Code, or is gone: said once and on resume, and against a crew spawn or a patch in its folder.
function leftNote(e, db) {
  const rec = read(db.file);
  const dir = rec?.detached && rec.dir;
  if (!dir || handover.drafts(dir, e.session_id)) return '';
  const input = e.tool_input || {};
  const files = [...String(input.command || '').matchAll(/^\*\*\* (?:Add File|Update File|Delete File|Move to): (.+)$/gm)];
  const stray =
    (e.tool_name === 'apply_patch' && files.some(([, f]) => within(dir, path.resolve(fs.realpathSync.native(e.cwd), f.trim())))) ||
    (/spawn_agent$/.test(e.tool_name || '') && /^(engineer_(alex|ben|cara|dan|emma)|qa_(quinn|tess))(_\d+)?$/.test(input.task_name || ''));
  const task = path.basename(dir);
  const back = fs.existsSync(dir) ? '$crew continue ' + task : fs.existsSync(path.join(path.dirname(path.dirname(dir)), '.crew', task)) ? '$crew migrate ' + task : '';
  const tell = back && (e.hook_event_name === 'SessionStart' || (e.hook_event_name === 'UserPromptSubmit' && !rec.told));
  if (!tell && !(e.hook_event_name === 'PreToolUse' && stray)) return '';
  if (tell) save(db.file, { ...rec, told: true });
  return (
    'CREW: task ' + task + ' left this session. You have no role on it any more. Spawn no Crew workers for it and write nothing in ' + dir +
    (back ? '. If the user wants it back here: ' + back + '.' : '. Its folder is gone.')
  );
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
    if (!fs.existsSync(db.file) && !fs.existsSync(db.file + '.question') && !(kind === 'UserPromptSubmit' && parse(e.prompt))) return;
    return db.locked(() => {
      const file = db.file + '.question';
      const leadPrompt = kind === 'UserPromptSubmit' && !e.agent_id;
      const reply = leadPrompt && e.prompt.startsWith('<send_user_message_question_reply>');
      if (leadPrompt && !reply) fs.rmSync(file, { force: true });
      const pending = read(file);
      const native =
        (reply && pending?.queued) ||
        (!e.agent_id &&
          ['request_user_input', 'request_user_input_async'].includes(e.tool_name) &&
          (kind === 'PreToolUse' || kind === 'PostToolUse'));
      const cancel = /^\$(?:crew:)?crew teleport cancel(?: |$)/.test(native ? pending?.prompt || '' : leadPrompt ? e.prompt.trim() : '');
      const s = db.load(cancel);
      let confirmed;
      if (native) {
        confirmed = selection(e, s, db, pending);
        if (!confirmed) return;
        if (!cancel) return context(runPrompt({ ...e, prompt: confirmed }, s, db, env, true));
      }
      if (cancel) {
        if (!s?.transfer) throw Error('No pending transfer.');
        const file = path.join(s.dir, 'teleported.md');
        const text = fs.readFileSync(file, 'utf8');
        const pid = /^Pending (\d+) /m.exec(text);
        if (!pid && !text.endsWith('\nUnconfirmed\n')) throw Error('Completed transfer. Continue at the destination.');
        if (pid && live(Number(pid[1]))) throw Error('Transfer still running.');
        const [, arg] = parse(confirmed || e.prompt);
        if (arg !== 'cancel' && arg !== 'cancel ' + s.task + ' confirm') throw Error('Wrong task.');
        if (!confirmed)
          return context(
            request(
              db,
              s.dir,
              '$crew teleport cancel',
              'Cancel transfer of ' +
                s.task +
                ' after verifying no receiver or copy exists at ' +
                s.transfer.host +
                ':' +
                s.transfer.dest +
                '?',
            ),
          );
        fs.unlinkSync(file);
        delete s.transfer;
        db.update(s);
        return context('Transfer cancelled. Source paused. Use $crew continue or retry teleport.');
      }
      const free = !s && !e.agent_id && !(kind === 'UserPromptSubmit' && parse(e.prompt)) && leftNote(e, db);
      const left = free && (kind === 'PreToolUse' ? deny(free) : context(free));
      if (e.detachedTask && !(kind === 'UserPromptSubmit' && parse(e.prompt)))
        return { systemMessage: 'Crew task ' + e.detachedTask + ' disappeared. Session detached.', ...left };
      if (left) return left;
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
