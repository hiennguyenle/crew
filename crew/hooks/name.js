// A task opened from a request (/crew <words>) runs under a working name until the user confirms one. The lead asks
// for the name when the plan is ready, before the start, and runs:
//   node name.js <task folder> <lead session id> <name>
// It renames the task folder and the lead's record, and prints the new folder and spawn requests. Nobody else is on
// the task yet: the plugin refuses every spawn while the name is not confirmed.

const fs = require('node:fs');
const path = require('node:path');

function rename(dir, sessionId, name, env = process.env) {
  const { statePath, readState, taskDir, TASK_RE, COMMANDS, REMOVED } = require('./role-hook.js');
  dir = path.resolve(dir || '');
  const state = readState(sessionId, env);
  if (!state || state.role !== 'lead' || state.mode !== 'team' || path.resolve(state.dir) !== dir) return { failed: `this session does not lead the task in ${dir}.` };
  if (!state.unnamed) return { failed: `the name of task ${state.task} is confirmed already. A task keeps its name.` };
  name = String(name || '').trim();
  if (!TASK_RE.test(name)) return { failed: `"${name}" is no task name: letters, digits, dot, dash and underscore only, at most 64, and no spaces. Ask the user for another.` };
  if (COMMANDS.includes(name) || REMOVED.includes(name)) return { failed: `"${name}" is the name of a crew command. Ask the user for another.` };
  const to = path.join(path.dirname(dir), name);
  const file = statePath(sessionId, env);
  const raw = JSON.parse(fs.readFileSync(file, 'utf8'));
  const { unnamed, ...kept } = raw;
  if (name !== state.task) {
    // Neither next to this folder nor in the other place a task of this repo can live.
    if (fs.existsSync(to) || fs.existsSync(taskDir(state.cwd || path.dirname(path.dirname(dir)), name, env))) {
      return { failed: `a task named ${name} exists already. Ask the user for another name.` };
    }
    try {
      fs.renameSync(dir, to);
    } catch (e) {
      return { failed: `the folder could not be renamed (${e.code || e.message}). The task keeps its working name for now.` };
    }
    // A dashboard started under the working name reads the old folder: the next /crew:status starts a new one.
    fs.rmSync(path.join(to, 'idle', 'report.json'), { force: true });
  }
  try {
    fs.writeFileSync(file, JSON.stringify({ ...kept, task: name, dir: name === state.task ? state.dir : to, retitle: true }));
  } catch (e) {
    if (name !== state.task) fs.renameSync(to, dir);
    return { failed: `the lead's record could not be written (${e.code || e.message}). Nothing was renamed.` };
  }
  return { task: name, dir: name === state.task ? state.dir : to, was: state.task };
}

module.exports = { rename };

if (require.main === module) {
  const [dir, sessionId, name] = process.argv.slice(2);
  let r;
  try {
    r = rename(dir, sessionId, name);
  } catch (e) {
    r = { failed: e.message };
  }
  if (r.failed) {
    process.stdout.write(`FAILED: ${r.failed}\n`);
    process.exit(1);
  }
  const { folderNote, teamBlock, readState } = require('./role-hook.js');
  process.stdout.write(
    `NAMED: the task is ${r.task}${r.was === r.task ? ' (the working name, confirmed)' : `, no longer ${r.was}`}. From now on its name and folder are these, wherever an ` +
      `earlier note, plan.md or your own notes say otherwise; correct the name where plan.md gives it. Tell the user in one line, then ask for the start. ` +
      `The session takes the title ${r.task}-lead with the user's next message.\n` +
      `${folderNote(r.dir, sessionId, true)}\n${teamBlock(readState(sessionId, process.env))}\n`
  );
}
