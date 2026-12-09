#!/usr/bin/env node
// For a session outside a running team (/crew:onboard <task>): the name the team's lead goes by in the session list,
// from Claude Code's own record of the running session, so a /rename is followed. The CLI checks a session id the
// user gives (/usage, Status tab, in the lead's terminal) and prints that lead's name.
//   node onboard.js --dir <task folder> --session <session id>

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const alive = (pid) => {
  try {
    process.kill(pid, 0);
    return true;
  } catch (e) {
    return e.code === 'EPERM';
  }
};

// The running records of Claude Code: <config>/sessions/<pid>.json whose process is alive.
function runningRecords(env) {
  const dir = path.join(env.CLAUDE_CONFIG_DIR || path.join(os.homedir(), '.claude'), 'sessions');
  let files = [];
  try {
    files = fs.readdirSync(dir).filter((f) => f.endsWith('.json'));
  } catch {}
  const found = [];
  for (const f of files) {
    try {
      const s = JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8'));
      if (s && typeof s.sessionId === 'string' && /^[1-9]\d*$/.test(String(s.pid)) && alive(Number(s.pid))) found.push(s);
    } catch {}
  }
  return found;
}

// The lead's name if it tells that session apart from every other running one, else null.
function leadName(leadId, env) {
  const all = runningRecords(env);
  const mine = all.find((s) => s.sessionId === leadId);
  const name = mine && typeof mine.name === 'string' && /^[\w.:-]{1,100}$/.test(mine.name) ? mine.name : null;
  if (!name) return null;
  return all.filter((s) => s.name === name && s.sessionId !== leadId).length ? null : name;
}

// Checks that `sessionId` leads the task in `dir` as a running team lead. Returns { ok, text }.
function check(dir, sessionId, env) {
  const { readState } = require('./role-hook.js');
  const no = (text) => ({ ok: false, text: `CREW ONBOARD: ${text}` });
  if (typeof sessionId !== 'string' || !/^[0-9A-Za-z][0-9A-Za-z_-]{7,127}$/.test(sessionId)) {
    return no('that is not a session id. Ask the user again for the lead\'s session id: /usage, Status tab, in the lead\'s terminal.');
  }
  const state = readState(sessionId, env);
  const real = (p) => {
    try {
      return fs.realpathSync(p);
    } catch {
      return p;
    }
  };
  if (!state || state.role !== 'lead' || state.mode !== 'team' || real(state.dir) !== real(String(dir || ''))) {
    return no(`session ${sessionId} does not lead this task as a team. Tell the user, and ask again for the session id of this task's lead.`);
  }
  if (!runningRecords(env).some((s) => s.sessionId === sessionId)) {
    return no(`session ${sessionId} leads this task but is not running. Tell the user to open it (claude --resume ${sessionId}), then run this again.`);
  }
  const mine = runningRecords(env).find((s) => s.sessionId === sessionId);
  const name = typeof mine.name === 'string' && /^[\w.:-]{1,100}$/.test(mine.name) ? mine.name : null;
  if (!name) {
    return {
      ok: true,
      text: `CREW ONBOARD: session ${sessionId} leads task ${state.task}, and it has no name to send to. Send no message: tell the user to type /crew:onboard ${state.task} in that lead's terminal; the handover file is all it needs.`,
    };
  }
  // A name another running session shares addresses neither for sure: the handover file is all the lead needs.
  if (runningRecords(env).some((s) => s.name === name && s.sessionId !== sessionId)) {
    return {
      ok: true,
      text: `CREW ONBOARD: session ${sessionId} leads task ${state.task}, but another running session has its name, "${name}", so a message could reach the wrong one. Send no message: tell the user to type /crew:onboard ${state.task} in the terminal where they read that session id; the handover file is all the lead needs.`,
    };
  }
  return {
    ok: true,
    text: `CREW ONBOARD: session ${sessionId} leads task ${state.task}. Its name is "${name}": send the onboard request to the session the list shows under that name, by its name and short id, and carry on with your steps.`,
  };
}

module.exports = { leadName, check, runningRecords };

if (require.main === module) {
  const a = {};
  const argv = process.argv.slice(2);
  for (let i = 0; i < argv.length; i += 2) a[String(argv[i]).replace(/^--/, '')] = argv[i + 1];
  const out = check(a.dir, a.session, process.env);
  process.stdout.write(`${out.text}\n`);
  process.exitCode = out.ok ? 0 : 1;
}
