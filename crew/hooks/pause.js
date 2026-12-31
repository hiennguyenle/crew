// /crew:pause and its end. The lead's terminal types /crew:pause: paused.md goes into the task folder,
// and the lead sends every engineer and QA the pause notice ("Pause" in the rules). While the file is
// there the hook holds everyone: the lead spawns nobody and sends only pause and carry-on notices; an
// engineer or QA runs no shell command and edits nothing outside the task folder and no workspace code inside it.
// Jobs already running finish. /crew:continue in that lead's terminal removes the file and sends carry on; /crew:continue in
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
    // A teammate can write the file: only a date and time are shown.
    return (/^Paused (\d{4}-\d\d-\d\d \d\d:\d\d)/.exec(fs.readFileSync(path.join(dir, FILE), 'utf8')) || [])[1] || '';
  } catch {
    return '';
  }
};

// What a teammate that will not come back writes down: a hand-over (handover.js) asks for it.
const NEXT =
  '"## For the next session": what the one who takes your place needs and your files do not say (how you build, run and ' +
  'test, decisions and why, what you tried that failed, files with unfinished edits; no password, token or key)';
// A busy teammate runs into the pause before it reads the lead's notice, so the pause itself says what to write.
const standupLine = (dir) => {
  let text = '';
  try {
    text = fs.readFileSync(path.join(dir, FILE), 'utf8');
  } catch {}
  // The form and the rest of the pause are in a part of the rules that is read at this moment, not at the role's start.
  const rules = `(the pause rules: ${require('./role-hook.js').rulesFile('pause')})`;
  return text.includes(NEXT) ? `Write your standup file, or bring it up to date ${rules}. The task is handed over, so end it with ${NEXT}. Then` : `Write your standup file if you have not ${rules},`;
};

// A new file renamed over the name: a link there (it may have come with a clone) is replaced, never written through.
function mark(dir, now = new Date(), handover = false) {
  const when = (handover && since(dir)) || `${now.toISOString().slice(0, 10)} ${now.toTimeString().slice(0, 5)}`;
  const tmp = path.join(dir, `.paused-${process.pid}-${Date.now()}`);
  fs.writeFileSync(tmp, `Paused ${when} by the user\n\nEvery engineer and QA stops where it is and waits. /crew:continue in the lead's terminal ends the pause.\n${handover ? `\nThe task is handed over. Every engineer and QA ends its standup file with ${NEXT}.\n` : ''}`, { flag: 'wx' });
  try {
    fs.renameSync(tmp, path.join(dir, FILE));
  } catch (e) {
    fs.rmSync(tmp, { force: true });
    throw e;
  }
  return when;
}

// A task handed over to the other tool (handover.js) is one that waits, paused: whoever goes on with it takes the mark off.
const lift = (dir) => [FILE, '.handover.json'].forEach((f) => fs.rmSync(path.join(dir, f), { force: true }));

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
  const listed = ['engineer', 'qa'].map((role) => ({ role, name: role, entry: roster && roster.entries[role] })).filter((r) => r.entry);
  const ok = listed.filter((r) => SESSION_NAME.test(hook.addressOf(r.entry))).map((r) => ({ name: r.name, role: r.role, to: hook.addressOf(r.entry) }));
  ok.skipped = listed.length - ok.length;
  return ok;
}
const SESSION_NAME = /^[A-Za-z0-9._:-]{1,100}( \[[A-Za-z0-9._-]{1,40}\])?$/;
const skippedLine = (who) =>
  who.skipped ? `${who.skipped} role(s) in sessions.md have a line that is no plain session name, so they get no notice: the plugin still holds them; tell the user.` : '';

const standupFile = (state, name) => path.join(state.dir, `standup-${require('./role-hook.js').fileKey(name)}.md`);

function notice(state, r, ask) {
  return [`[crew] task=${state.task} from=lead to=${r.role}`, `file: ${standupFile(state, r.name)}`, ask];
}

// The form in words, on one line: a notice asks for it at a moment when the role may not have read the rules that show it.
const STANDUP_FORM =
  '(a "# Standup: <role> on <task>" line, a "Time: <date and time>" line, then the headings "## Done", "## In progress", ' +
  '"## Pending" and "## Waiting on", with "none" under an empty one)';
const PAUSE_ASK =
  'ask: pause: finish the edit in hand and start no new step; let a job that already runs finish; tick what is done in your ' +
  `checklist; write this file in the standup form ${STANDUP_FORM}, saying under "In progress" exactly where you stopped; reply with one ` +
  'notice "ask: paused: <one line>"; then wait';
// Before a hand-over (handover.js) nobody comes back: what only this teammate knows goes into the file too.
const HANDOVER_ASK = PAUSE_ASK.replace('; reply with', `, and ending with ${NEXT}; reply with`);
const CARRY_ASK = 'ask: carry on: the pause is over; read this file and your brief again, and carry on where you stopped';

// The note in front of /crew:pause.
function pauseNote(sessionId, argText, env, now = new Date(), ask = PAUSE_ASK) {
  const { readState } = require('./role-hook.js');
  const state = readState(sessionId, env);
  const head = 'CREW PAUSE';
  if (!state) return `${head}: this session holds no crew role, so there is nothing to pause. Pause nothing. Tell the user to type /crew:pause in the lead's terminal of the task.`;
  if (state.role !== 'lead') return `${head}: this session holds the ${state.role} role on task ${state.task}. Only the lead pauses a task. Do nothing. Tell the user to type /crew:pause in the lead's terminal.`;
  const arg = String(argText || '').trim();
  if (arg && arg !== state.task) return `${head}: this session leads task ${state.task} and pauses only that one. Do nothing. Tell the user to type /crew:pause in the lead's terminal of the task they mean.`;
  if (!fs.existsSync(state.dir)) return `${head}: the folder of task ${state.task} is gone (${state.dir}). Do nothing. Tell the user.`;
  const was = pausedIn(state.dir);
  const handover = ask === HANDOVER_ASK;
  const when = was && !handover ? since(state.dir) : mark(state.dir, now, handover);
  const who = recipients(state, sessionId, env);
  const lines = [
    `${head}: task ${state.task} is paused${was ? ' already' : ''}, since ${when} (${path.join(state.dir, FILE)}). Until /crew:continue in this terminal, ` +
      `the plugin refuses your spawns and every notice but pause and carry on, and the engineers' and QA's shell commands and edits outside the task folder and of a workspace's code inside it. ` +
      `Start no step, write no plan change and approve nothing; answer the user and read files only.`,
  ];
  if (skippedLine(who)) lines.push(skippedLine(who));
  if (!who.length) lines.push('Nobody else can be told now. Tell the user the task is paused, in one line.');
  else {
    lines.push(`Send each of these one notice, unchanged${ask === PAUSE_ASK ? ' (a teammate that already replied "paused" gets none)' : ', also to one that is paused already'}:`);
    for (const r of who) lines.push(`${r.name}: address "${r.to}".`, ...notice(state, r, ask));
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
  // A resumed team lead has no team: the usual /crew:continue spawns who is missing, from their standup files.
  if (state.mode === 'team' && !who.length) return null;
  const lines = [`CREW CONTINUE: the pause of task ${state.task} is over (${path.join(state.dir, FILE)} removed). Nothing is spawned or taken over: this session keeps leading.`];
  if (skippedLine(who)) lines.push(skippedLine(who).replace('the plugin still holds them', 'they are no longer held'));
  if (!who.length) lines.push('Nobody else can be told. Open your brief (idle/brief-lead.md in the task folder) and carry on from where it stands.');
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
  // A teammate in its own pane: its task is the one whose brief it read (mates.js).
  if (mate && !input.agent_id) {
    const { leadOf } = require('./status.js');
    const { running } = require('./continue.js');
    // Only a paused task whose team lead runs now: a paused.md left behind holds nobody.
    const live = (d) => {
      if (!pausedIn(d)) return false;
      const id = leadOf(d, env);
      return Boolean(id && running(id, env));
    };
    const placed = require('./mates.js').who(input, env);
    if (placed && placed.dir) {
      dir = live(placed.dir) ? placed.dir : null;
    } else {
      // Not placed yet (it has not read its brief): the one paused task of its repo is taken as its own.
      // shortcut: until its first read such a teammate is held by another team's pause on the same repo, and by neither of two paused teams; hold it by a record of the spawn if that bites.
      const cwd = hook.safeCwd(input.cwd) || process.cwd();
      const paused = hook.taskHomes(cwd, env).flatMap((home) => hook.listDir(home).map((task) => path.join(home, task))).filter(live);
      dir = paused.length === 1 ? paused[0] : null;
    }
  }
  if (!pausedIn(dir)) return '';
  const task = path.basename(dir);
  const held = `Task ${task} is paused (${path.join(dir, FILE)}) until the user types /crew:continue in the lead's terminal.`;
  if (role === 'lead' && !mate) {
    if (tool === 'Agent' && (hook.nameRole(call.name) || /^crew:(engineer|qa)$/.test(String(call.subagent_type || '')))) {
      return hook.denyWith(`${held} Spawn nobody now. Tell the user that /crew:continue ends the pause.`);
    }
    // A structured message (a shutdown request) is no work: it passes.
    if (tool === 'SendMessage' && typeof call.message === 'string') {
      const message = call.message.trimStart();
      const to = String(call.to || '');
      const roster = hook.rosterOf(dir);
      const listed = roster ? ['engineer', 'qa'].map((r) => roster.entries[r]).filter(Boolean).map((e) => hook.addressOf(e)) : [];
      const toMate = Boolean(hook.nameRole(to)) || to === '*' || listed.some((a) => to === a || to.includes((/\[([^\]]+)\]$/.exec(a) || [])[1] || a)) || message.startsWith('[crew]');
      // Only the asks this note hands out, word for word (and the doctor's pause).
      const ask = (/^ask:[\s\S]*$/m.exec(message) || [''])[0].trim();
      if (toMate && !(message.startsWith('[crew]') && [PAUSE_ASK, HANDOVER_ASK, CARRY_ASK, hook.DOCTOR_PAUSE_ASK].includes(ask))) {
        return hook.denyWith(`${held} The lead sends only the pause and carry-on notices now. Send nothing else to the team; tell the user what you wanted to send.`);
      }
    }
    return '';
  }
  if (tool === 'Bash') return hook.denyWith(`${held} Run nothing now: a job that already runs goes on by itself. ${standupLine(dir)} reply "paused" to the lead, and wait for its carry-on notice.`);
  if (hook.WRITE_TOOL_NAMES.includes(tool)) {
    const raw = call.file_path || call.notebook_path;
    const file = typeof raw === 'string' && raw ? hook.realPath(path.resolve(hook.safeCwd(input.cwd) || process.cwd(), raw)) : '';
    const own = hook.realPath(dir);
    // A workspace in the task folder (a git checkout in the role's part of the work area) holds product code.
    if (!(file === own || file.startsWith(own + path.sep)) || require('./area.js').checkout(own, file)) {
      return hook.denyWith(`${held} Edit nothing but the task files now (your standup file, your checklist's ticks). Wait for the lead's carry-on notice.`);
    }
  }
  return '';
}

// After /crew:continue in another session: the takeover ends the pause once it is final. With an
// ASK FIRST still open the lead lifts it after the user's yes, with the command given.
function takeover(blockText, dir, sessionId = '') {
  if (!pausedIn(dir)) return blockText;
  if (/ASK FIRST/.test(blockText)) {
    const sh = (t) => `'${String(t).replace(/'/g, `'\\''`)}'`;
    return (
      `${blockText}\nPAUSED: this task is paused (${path.join(dir, FILE)}). After the user's yes above, and before any spawn, run ` +
      `node ${sh(__filename)} --lift ${sh(dir)}${sessionId ? ` ${sh(sessionId)}` : ''} once: it ends the pause. On a no, leave it.`
    );
  }
  lift(dir);
  return `${blockText}\nPAUSE ENDED: this task was paused; this takeover ends it. The roles you spawn start from their standup files.`;
}

// In front of a resumed or compacted role session of a paused task.
function sessionLine(role, dir) {
  if (!pausedIn(dir)) return '';
  return role === 'lead'
    ? `\nPAUSED: task ${path.basename(dir)} is paused (${path.join(dir, FILE)}). Spawn nobody, start no step and send no work. The user ends it with /crew:continue in this terminal.`
    : `\nPAUSED: task ${path.basename(dir)} is paused. Do nothing else. ${standupLine(dir)} wait for the lead's carry-on notice.`;
}

module.exports = { STANDUP_FORM, PAUSE_ASK, HANDOVER_ASK, recipients, FILE, pausedIn, since, mark, lift, pauseNote, resumeNote, guard, takeover, sessionLine };

// node pause.js --lift <task folder> [session id]: run by a lead whose takeover the user said yes to.
// The session's record no longer says the question is open.
if (require.main === module) {
  const [flag, dir, sessionId] = process.argv.slice(2);
  if (flag === '--lift' && dir && fs.existsSync(path.join(dir, 'plan.md'))) {
    lift(dir);
    if (sessionId && /^[A-Za-z0-9-]{1,100}$/.test(sessionId)) {
      try {
        const file = require('./role-hook.js').statePath(sessionId, process.env);
        const rec = JSON.parse(fs.readFileSync(file, 'utf8'));
        delete rec.ask;
        fs.writeFileSync(file, JSON.stringify(rec));
      } catch {}
    }
    process.stdout.write(`The pause of task ${path.basename(dir)} is over.\n`);
  } else {
    process.stderr.write('usage: node pause.js --lift <task folder>\n');
    process.exit(1);
  }
}
