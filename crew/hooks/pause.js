// /crew:pause and its end. The lead's terminal types /crew:pause: paused.md goes into the task folder,
// and the lead sends every engineer and QA the pause notice ("Pause" in the rules). While the file is
// there the hook holds everyone: the lead spawns nobody and sends only pause and carry-on notices; an
// engineer or QA runs no shell command and edits nothing outside the task folder. Jobs already running
// finish. /crew:continue in that lead's terminal removes the file and sends carry on; /crew:continue in
// another session, which takes the task over, removes it too.

const fs = require('node:fs');
const path = require('node:path');

const FILE = 'paused.md';
const pausedIn = (dir) => {
  try {
    return Boolean(dir) && fs.lstatSync(path.join(dir, FILE)).isFile();
  } catch {
    return false;
  }
};

// When it was paused: the file's first line, "Paused <date, time> by the user".
const since = (dir) => {
  try {
    return fs.readFileSync(path.join(dir, FILE), 'utf8').split('\n')[0].replace(/^Paused\s*/, '').replace(/\s*by the user$/, '');
  } catch {
    return '';
  }
};

// A new file renamed over the name: a link there (it may have come with a clone) is replaced, never written through.
function mark(dir, now = new Date()) {
  const when = `${now.toISOString().slice(0, 10)} ${now.toTimeString().slice(0, 5)}`;
  const tmp = path.join(dir, `.paused-${process.pid}-${Date.now()}`);
  fs.writeFileSync(tmp, `Paused ${when} by the user\n\nEvery engineer and QA stops where it is and waits. /crew:continue in the lead's terminal ends the pause.\n`, { flag: 'wx' });
  try {
    fs.renameSync(tmp, path.join(dir, FILE));
  } catch (e) {
    fs.rmSync(tmp, { force: true });
    throw e;
  }
  return when;
}

const lift = (dir) => fs.rmSync(path.join(dir, FILE), { force: true });

// Whom the lead sends a notice to, and at which address: the team's members, or sessions.md in three terminals.
function recipients(state, sessionId, env) {
  const hook = require('./role-hook.js');
  if (state.mode === 'team') {
    return hook
      .teamMembers(sessionId, env)
      .filter((name) => typeof name === 'string' && hook.nameRole(name))
      .map((name) => ({ name, role: hook.nameRole(name), to: name }));
  }
  const roster = hook.rosterOf(state.dir);
  return ['engineer', 'qa']
    .map((role) => ({ role, name: role, entry: roster && roster.entries[role] }))
    .filter((r) => r.entry && /^[A-Za-z0-9._:-]{1,100}( \[[A-Za-z0-9._-]{1,40}\])?$/.test(hook.addressOf(r.entry)))
    .map((r) => ({ name: r.name, role: r.role, to: hook.addressOf(r.entry) }));
}

const standupFile = (state, name) => path.join(state.dir, `standup-${require('./role-hook.js').fileKey(name)}.md`);

function notice(state, r, ask) {
  return [`[crew] task=${state.task} from=lead to=${r.role}`, `file: ${standupFile(state, r.name)}`, ask];
}

const PAUSE_ASK =
  'ask: pause: finish the edit in hand and start no new step; let a job that already runs finish; tick what is done in your ' +
  'checklist; write this file in the standup form, saying under "In progress" exactly where you stopped; reply with one ' +
  'notice "ask: paused: <one line>"; then wait';
const CARRY_ASK = 'ask: carry on: the pause is over; read this file and your checklist again, and carry on where you stopped';

// The note in front of /crew:pause.
function pauseNote(sessionId, argText, env, now = new Date()) {
  const { readState } = require('./role-hook.js');
  const state = readState(sessionId, env);
  const head = 'CREW PAUSE';
  if (!state) return `${head}: this session holds no crew role, so there is nothing to pause. Pause nothing. Tell the user to type /crew:pause in the lead's terminal of the task.`;
  if (state.role !== 'lead') return `${head}: this session holds the ${state.role} role on task ${state.task}. Only the lead pauses a task. Do nothing. Tell the user to type /crew:pause in the lead's terminal.`;
  const arg = String(argText || '').trim();
  if (arg && arg !== state.task) return `${head}: this session leads task ${state.task} and pauses only that one. Do nothing. Tell the user to type /crew:pause in the lead's terminal of the task they mean.`;
  if (!fs.existsSync(state.dir)) return `${head}: the folder of task ${state.task} is gone (${state.dir}). Do nothing. Tell the user.`;
  const was = pausedIn(state.dir);
  const when = was ? since(state.dir) : mark(state.dir, now);
  const who = recipients(state, sessionId, env);
  const lines = [
    `${head}: task ${state.task} is paused${was ? ' already' : ''}, since ${when} (${path.join(state.dir, FILE)}). Until /crew:continue in this terminal, ` +
      `the plugin refuses your spawns and every notice but pause and carry on, and the engineers' and QA's shell commands and edits outside the task folder. ` +
      `Start no step, write no plan change and approve nothing; answer the user and read files only.`,
  ];
  if (!who.length) lines.push('Nobody is on the team now, so there is nobody to tell. Tell the user the task is paused, in one line.');
  else {
    lines.push('Send each of these one notice, unchanged (a teammate that already replied "paused" gets none):');
    for (const r of who) lines.push(`${r.name}: address "${r.to}".`, ...notice(state, r, PAUSE_ASK));
    lines.push(
      'Then wait for each one\'s "paused" reply, and tell the user who is paused and, from each reply, where it stopped. A teammate that does not reply ' +
        'within a few minutes is still held by the plugin: say so. Send nothing more.'
    );
  }
  return lines.join('\n');
}

// The note in front of /crew:continue, typed in the terminal of the lead that holds a paused task.
function resumeNote(state, sessionId, env) {
  lift(state.dir);
  const who = recipients(state, sessionId, env);
  const lines = [`CREW CONTINUE: the pause of task ${state.task} is over (${path.join(state.dir, FILE)} removed). Nothing is spawned or taken over: this session keeps leading.`];
  if (!who.length) lines.push('Nobody is on the team now. Read the task folder and carry on from where it stands; spawn whoever it needs.');
  else {
    lines.push('Send each of these one notice, unchanged:');
    for (const r of who) lines.push(`${r.name}: address "${r.to}".`, ...notice(state, r, CARRY_ASK));
    lines.push('Then tell the user in one line that the task goes on, and carry on with your own next step.');
  }
  return lines.join('\n');
}

// PreToolUse while a task is paused: a deny, or '' to let the call through.
function guard(input, env) {
  const hook = require('./role-hook.js');
  const tool = input.tool_name;
  const call = input.tool_input || {};
  const state = hook.readState(input.session_id, env);
  const mate = hook.teamRoleOf(input, state);
  let dir = state && state.dir;
  let role = mate || (state && state.role);
  if (!role) return '';
  // A teammate in its own pane has no record: the paused task of its repo is its task.
  // shortcut: two teams on one repo, one of them paused, hold the other's pane teammates too; record the team's task per pane if that bites.
  if (mate && !input.agent_id) {
    const cwd = hook.safeCwd(input.cwd) || process.cwd();
    dir = null;
    for (const home of hook.taskHomes(cwd, env)) {
      for (const task of hook.listDir(home)) if (pausedIn(path.join(home, task))) dir = dir || path.join(home, task);
    }
  }
  if (!pausedIn(dir)) return '';
  const task = path.basename(dir);
  const held = `Task ${task} is paused (${path.join(dir, FILE)}) until the user types /crew:continue in the lead's terminal.`;
  if (role === 'lead' && !mate) {
    if (tool === 'Agent' && (hook.nameRole(call.name) || /^crew:(engineer|qa)$/.test(String(call.subagent_type || '')))) {
      return hook.denyWith(`${held} Spawn nobody now. Tell the user that /crew:continue ends the pause.`);
    }
    if (tool === 'SendMessage') {
      const message = typeof call.message === 'string' ? call.message.trimStart() : '';
      const ask = (/^ask:[ \t]*(.*)$/m.exec(message) || [])[1] || '';
      const toMate = Boolean(hook.nameRole(call.to)) || message.startsWith('[crew]');
      if (toMate && !(message.startsWith('[crew]') && /^(pause|carry on)\b/.test(ask))) {
        return hook.denyWith(`${held} The lead sends only the pause and carry-on notices now. Send nothing else to the team; tell the user what you wanted to send.`);
      }
    }
    return '';
  }
  if (tool === 'Bash') return hook.denyWith(`${held} Run nothing now: a job that already runs goes on by itself. Write your standup file if you have not, reply "paused" to the lead, and wait for its carry-on notice.`);
  if (hook.WRITE_TOOL_NAMES.includes(tool)) {
    const raw = call.file_path || call.notebook_path;
    const file = typeof raw === 'string' && raw ? hook.realPath(path.resolve(hook.safeCwd(input.cwd) || process.cwd(), raw)) : '';
    const own = hook.realPath(dir);
    if (!(file === own || file.startsWith(own + path.sep))) {
      return hook.denyWith(`${held} Edit nothing but the task files now (your standup file, your checklist's ticks). Wait for the lead's carry-on notice.`);
    }
  }
  return '';
}

module.exports = { FILE, pausedIn, since, mark, lift, pauseNote, resumeNote, guard };
