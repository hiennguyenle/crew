#!/usr/bin/env node
// /crew:doctor: checks what team mode (/crew <task>) needs on this machine, and with
// --fix adds the two settings it can add to the user's settings.json. The check changes
// nothing. The fix touches only the two keys below, never prints any other part of the file,
// and keeps a copy of the file as it was.
//
// usage: node doctor.js [--fix]

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFileSync } = require('node:child_process');

const FLAG = 'CLAUDE_CODE_EXPERIMENTAL_AGENT_TEAMS';
const BY_HAND = `{ "env": { "${FLAG}": "1" }, "teammateMode": "auto" }`;
const RESTART =
  'Close this session and start Claude Code again: a session that was already running sees the new ' +
  'setting but still cannot make a team.';

// CREW_DOCTOR_SETTINGS overrides the file, mainly for tests (as CREW_HOME does for task folders).
function settingsFile(env) {
  return env.CREW_DOCTOR_SETTINGS || path.join(env.CLAUDE_CONFIG_DIR || path.join(os.homedir(), '.claude'), 'settings.json');
}

// { file, json } with json null when the file exists and is not a JSON object. No file: {}.
function readSettings(env) {
  const file = settingsFile(env);
  let text;
  try {
    text = fs.readFileSync(file, 'utf8');
  } catch {
    return { file, json: {}, exists: false };
  }
  try {
    const json = JSON.parse(text);
    return { file, json: json && typeof json === 'object' && !Array.isArray(json) ? json : null, exists: true };
  } catch {
    return { file, json: null, exists: true };
  }
}

function onPath(tool, env) {
  return String(env.PATH || '')
    .split(path.delimiter)
    .filter(Boolean)
    .some((dir) => {
      try {
        fs.accessSync(path.join(dir, tool), fs.constants.X_OK);
        return true;
      } catch {
        return false;
      }
    });
}

function claudeVersion(env) {
  if (!onPath('claude', env)) return null;
  try {
    const out = execFileSync('claude', ['--version'], { env, encoding: 'utf8', timeout: 1500, stdio: ['ignore', 'pipe', 'ignore'] });
    return (/\d+\.\d+\.\d+/.exec(out) || [null])[0];
  } catch {
    return null;
  }
}

function inspect(env) {
  const { file, json, exists } = readSettings(env);
  const fileEnv = json && json.env && typeof json.env === 'object' ? json.env : {};
  return {
    file,
    exists,
    bad: json === null,
    flagHere: env[FLAG] === '1',
    flagInFile: fileEnv[FLAG] === '1',
    // Another value of this one key, shortened; no other content of the file leaves this function.
    flagOther: fileEnv[FLAG] !== undefined && fileEnv[FLAG] !== '1' ? JSON.stringify(String(fileEnv[FLAG]).slice(0, 20)) : null,
    mode: json && typeof json.teammateMode === 'string' ? json.teammateMode : null,
    inTmux: Boolean(env.TMUX),
    iterm: env.TERM_PROGRAM === 'iTerm.app',
    cmux: Boolean(require('./panes.js').cmuxKind(env)),
    tmux: onPath('tmux', env),
    it2: onPath('it2', env),
    git: onPath('git', env),
    version: claudeVersion(env),
  };
}

// The mode the fix sets when none is set. In cmux "tmux" lets the plugin show the teammates in a split.
const wanted = (info) => (info.cmux && info.tmux ? 'tmux' : 'auto');

// What the fix would add. Empty when the file is fine or cannot be read as JSON.
function missing(info) {
  if (info.bad) return [];
  const todo = [];
  if (!info.flagHere && !info.flagInFile) todo.push('flag');
  if (info.mode === null) todo.push('mode');
  return todo;
}

// One line on where the teammates will appear, judged by the mode that is set (or that the fix sets).
function terminalLine(info) {
  const mode = info.mode || wanted(info);
  const itermHelp = 'Panes open if the Python API is on (iTerm2 > Settings > General > Magic > Enable Python API); that cannot be checked from here.';
  if (mode === 'iterm2') {
    return info.iterm && info.it2
      ? `Terminal: iTerm2 with the it2 CLI. ${itermHelp}`
      : 'Terminal: FOR THE USER: teammateMode is "iterm2", and this session is not in iTerm2 with the it2 CLI. Per Claude Code\'s documentation teammates then do not start. Run claude in iTerm2 with it2 set up, or change the key to "auto".';
  }
  if (mode === 'tmux') {
    if (!info.tmux) return 'Terminal: FOR THE USER: teammateMode is "tmux", and tmux is not installed. Install tmux with the system\'s package manager (macOS: brew install tmux), or change the key to "auto".';
    if (!info.inTmux && info.cmux) return 'Terminal: ok. This is cmux: with teammateMode "tmux" the plugin opens a split next to the lead that shows the engineer and QA once they are spawned.';
    return info.inTmux
      ? 'Terminal: ok. This session runs inside tmux, so each role opens in a pane of this window.'
      : 'Terminal: this session is not inside tmux. With teammateMode "tmux" the panes open in a separate tmux session, and Claude Code shows the command to view them. For panes in this window: run tmux first, then claude inside it.';
  }
  if (mode !== 'auto') return null;
  if (info.inTmux) return 'Terminal: ok. This session runs inside tmux, so each role opens in a pane of this window.';
  if (info.cmux && info.tmux) return 'Terminal: FOR THE USER: this is cmux and the session is not inside tmux, so with teammateMode "auto" teammates run inside the lead\'s terminal (Shift+Down shows them). For a split that shows them by itself: change the key to "tmux", or start with claude --teammate-mode tmux.';
  if (info.iterm) {
    return info.it2
      ? `Terminal: iTerm2 with the it2 CLI. ${itermHelp}`
      : 'Terminal: FOR THE USER: iTerm2 without the it2 CLI, so teammates run inside the lead\'s terminal. For panes: install the it2 CLI and enable the Python API (iTerm2 > Settings > General > Magic), or run tmux first and claude inside it.';
  }
  return info.tmux
    ? 'Terminal: FOR THE USER: this session is not inside tmux, so teammates run inside the lead\'s terminal (it works, without panes). For a pane per role: run tmux first, then claude inside it.'
    : 'Terminal: FOR THE USER: tmux is not installed, and this is not iTerm2, so teammates run inside the lead\'s terminal (it works, without panes). For a pane per role: install tmux with the system\'s package manager (macOS: brew install tmux), run tmux, then claude inside it.';
}

function older(version, min) {
  const a = version.split('.').map(Number);
  const b = min.split('.').map(Number);
  for (let i = 0; i < 3; i++) if (a[i] !== b[i]) return a[i] < b[i];
  return false;
}

// The text the hook puts in front of the doctor skill. It never writes anything.
// The machine's checks, one line each, with what to do about them.
function machine(sessionId, env) {
  const info = inspect(env);
  const todo = missing(info);
  const lines = ['CREW DOCTOR: what team mode (/crew <task>) needs on this machine, and for a lead whether its task is in the current layout.', `Settings file: ${info.file}`];

  if (info.bad) {
    lines.push('Settings file: FOR THE USER: it is not valid JSON, so it was not read and nothing can be added to it.');
  }
  if (info.flagHere) {
    lines.push(
      `Agent teams switch (${FLAG}=1): on in this session's environment. The doctor cannot tell whether this session ` +
        `started with it: if it was added while this session was running, start Claude Code again before /crew <task>.` +
        (info.flagInFile || info.bad ? '' : ' It is not in the settings file, so it comes from the shell or a project\'s settings; a session started elsewhere may not have it.')
    );
  } else if (info.flagInFile) {
    lines.push(
      `Agent teams switch (${FLAG}=1): set in the settings file, but not on in this session: it started without it, ` +
        `or a project's settings or the shell switch it off. ${RESTART}`
    );
  } else if (!info.bad) {
    lines.push(
      info.flagOther
        ? `Agent teams switch: TO SET UP: ${FLAG} is ${info.flagOther} in the settings file, so /crew <task> refuses. The fix changes it to "1".`
        : `Agent teams switch: TO SET UP: ${FLAG} is not set, so /crew <task> refuses. The fix adds it to "env" in the settings file.`
    );
  } else {
    lines.push(`Agent teams switch: FOR THE USER: ${FLAG} is not on in this session.`);
  }

  if (info.mode === null && !info.bad) {
    lines.push(
      wanted(info) === 'tmux'
        ? 'Panes: TO SET UP: teammateMode is not set, so teammates run inside the lead\'s own terminal. The fix sets "teammateMode": "tmux": a pane per role inside tmux, and in cmux a split that the plugin opens after the spawn.'
        : 'Panes: TO SET UP: teammateMode is not set, so teammates run inside the lead\'s own terminal. The fix sets "teammateMode": "auto": a pane per role inside tmux or iTerm2, in-process elsewhere.'
    );
  } else if (info.mode !== null && ['auto', 'tmux', 'iterm2'].includes(info.mode)) {
    lines.push(`Panes: teammateMode is "${info.mode}".`);
  } else if (info.mode !== null) {
    lines.push(`Panes: teammateMode is "${info.mode}", chosen in the settings file: teammates run inside the lead's terminal. It is left as it is. For a pane per role the user changes it to "auto".`);
  }
  const terminal = info.bad ? null : terminalLine(info);
  if (terminal) lines.push(terminal);

  lines.push(
    info.version
      ? older(info.version, '2.1.224')
        ? `Claude Code: FOR THE USER: version ${info.version}; the plugin needs 2.1.224 or later (team mode was tested on 2.1.335). Update Claude Code.`
        : `Claude Code: version ${info.version} (team mode was tested on 2.1.335).`
      : 'Claude Code: the version could not be read here (team mode was tested on 2.1.335).'
  );
  lines.push(info.git ? 'git: ok.' : 'git: FOR THE USER: git is not on the PATH. The plugin needs it.');

  if (info.bad) {
    lines.push(`Change nothing. Tell the user to repair the file, or to add this by hand: ${BY_HAND}`);
    return lines;
  }
  if (!todo.length) {
    lines.push('Nothing to set up in the settings file. Change nothing.');
    return lines;
  }
  // Changing settings needs the user's confirmation, and only the lead may ask the user.
  const { readState } = require('./role-hook.js');
  const mine = readState(sessionId, env);
  if (mine && mine.role !== 'lead') {
    lines.push(
      `This session holds the ${mine.role} role, and only the lead asks the user, so it cannot get the ` +
        `confirmation a settings change needs. Change nothing. Tell the user to run /crew:doctor in the ` +
        `lead's terminal, or in a terminal that holds no role.`
    );
    return lines;
  }
  if (/^[A-Za-z0-9 _.,:@+=\/-]+$/.test(__filename)) {
    lines.push(
      'Nothing has been changed yet. After the user confirms, run exactly this, once:',
      `node "${__filename}" --fix`,
      `It adds only what is marked TO SET UP, keeps everything else in the file, and leaves a copy of the file as it was next to it. Afterwards: ${RESTART}`,
      `If the command is refused or fails, do not try another way: tell the user to add this by hand: ${BY_HAND}`
    );
  } else {
    lines.push(`Nothing has been changed. The plugin's path has unusual characters, so no command is offered: tell the user to add this by hand: ${BY_HAND}`);
  }
  return lines;
}

// /crew:doctor: the machine, then for a lead its task, then whether everything is current.
function note(sessionId, env) {
  const lines = machine(sessionId, env);
  const marked = lines.some((line) => /: (TO SET UP|FOR THE USER):/.test(line));
  const task = require('./role-hook.js').taskPart(sessionId, env);
  if (task) lines.push(...task.lines);
  const left = [marked && 'the machine', task && !task.current && `task ${task.task}`].filter(Boolean);
  lines.push(
    left.length
      ? `NOT PASSED: ${left.join(' and ')} ${left.length > 1 ? 'are' : 'is'} not current yet. When the changes above are made, the user runs /crew:doctor again.`
      : task
        ? `PASSED: this machine and task ${task.task} are current.`
        : 'PASSED: this machine is current.'
  );
  return lines.join('\n');
}

// Adds what is missing to the settings file. Throws when the file cannot be read as JSON or written.
function fix(env) {
  const info = inspect(env);
  if (info.bad) throw new Error(`${info.file} is not valid JSON`);
  const todo = missing(info);
  if (!todo.length) return { file: info.file, changed: [], backup: null };
  const { json } = readSettings(env);
  const changed = [];
  if (todo.includes('flag')) {
    json.env = { ...(json.env && typeof json.env === 'object' ? json.env : {}), [FLAG]: '1' };
    changed.push(`"env": { "${FLAG}": "1" }`);
  }
  if (todo.includes('mode')) {
    json.teammateMode = wanted(info);
    changed.push(`"teammateMode": "${json.teammateMode}"`);
  }
  let backup = null;
  if (info.exists) {
    backup = `${info.file}.before-crew-doctor`;
    fs.copyFileSync(info.file, backup);
  } else {
    fs.mkdirSync(path.dirname(info.file), { recursive: true });
  }
  fs.writeFileSync(info.file, `${JSON.stringify(json, null, 2)}\n`);
  return { file: info.file, changed, backup };
}

module.exports = { inspect, note, fix };

if (require.main === module) {
  if (!process.argv.includes('--fix')) {
    console.log(note('', process.env));
  } else {
    try {
      const done = fix(process.env);
      if (!done.changed.length) {
        console.log(`Nothing to change in ${done.file}.`);
      } else {
        console.log(`Added to ${done.file}: ${done.changed.join(' and ')}.`);
        if (done.backup) console.log(`The file as it was: ${done.backup}`);
        console.log(RESTART);
      }
    } catch (err) {
      console.error(`Nothing was changed: ${err.message}. Do not try another way to write the file. Tell the user to add this by hand: ${BY_HAND}`);
      process.exitCode = 1;
    }
  }
}
