const fs = require('node:fs');
const path = require('node:path');
const { openItems, patchRefusal } = require('../hooks/goal');
const { staffed, nameRole, fileKey, laidOff, mateChoice, mateLine } = require('../hooks/role-hook');
const { stage, uncleaned, verdict, read, areaOwed, markRefusal, finishRefusal, closeRefusal } = require('../hooks/continue');
const { area, MARK, checkout } = require('../hooks/area');
const { pausedIn } = require('../hooks/pause');
const { within } = require('./store');

// The defaults hold where plan.md's "Teammates:" line chooses nothing (mateChoice). Codex itself refuses a model or effort it does not have.
const CODEX = {
  known: (model) => /^[\w.:/-]*[\d-][\w.:/-]*$/.test(model) && !/^(engineer|qa|opus|sonnet|haiku|fable|claude)\b/.test(model),
  efforts: ['minimal', 'low', 'medium', 'high', 'xhigh', 'max', 'ultra'],
};
const workerSettings = (s, name) => {
  const { bad, model = 'gpt-6.2-sol', effort = 'low' } = mateChoice(s.dir, name, CODEX);
  return bad === undefined ? { model, reasoning_effort: effort } : { bad };
};
function workerInstruction(s, names = seats(s)) {
  if (!names.length) return '';
  const all = names.map((name) => ({ name, ...workerSettings(s, name) }));
  const bad = all.find((w) => w.bad !== undefined);
  if (bad)
    return (
      'The line "Teammates: ' + bad.bad + '" in plan.md cannot be used in Codex. Before any spawn ask the user once which Codex model and effort the teammates use, and write it as ' +
      '"Teammates: <model> <effort>", "Teammates: engineer <model> <effort>, qa <model> <effort>" or "Teammates: default".'
    );
  const set = (w) => 'model "' + w.model + '" and reasoning_effort "' + w.reasoning_effort + '"';
  if (all.length > 1 && new Set(all.map(set)).size === 1) return 'Set ' + set(all[0]) + ' for every Crew teammate.';
  return 'Set ' + all.map((w) => set(w) + ' for ' + w.name).join(', ') + '.';
}
// A worker keeps what it was spawned with. One from before 1.2.0 has no record of it.
const verified = (w) => Boolean(w.model && w.reasoning_effort);
const restartTeam = 'Unverified teammate settings. Stop the old workers and use $crew restart before assigning more work.';

const seats = (s) =>
  staffed(s.dir).filter((name) => /^(engineer-(alex|ben|cara|dan|emma)|qa-(quinn|tess))$/.test(name) && !laidOff(s.dir).includes(name));
const address = (s, name) => name.replace('-', '_') + (s.generation ? '_' + s.generation : '');
const short = (target) => String(target || '').replace(/^\/root\//, '');
const member = (s, id) => Object.values(s.team).find((m) => id && m.id === id);
function metadata(file) {
  const fd = fs.openSync(file, 'r');
  try {
    const buffer = Buffer.alloc(2 * 1024 * 1024);
    const n = fs.readSync(fd, buffer);
    return JSON.parse(buffer.toString('utf8', 0, n).split('\n')[0]).payload;
  } finally {
    fs.closeSync(fd);
  }
}
function bind(s, e) {
  const data = metadata(e.transcript_path);
  const entry = s.team[short(data.agent_path)];
  if (!entry || data.id !== e.agent_id || data.parent_thread_id !== e.session_id || (entry.id && entry.id !== e.agent_id)) return;
  entry.id = e.agent_id;
  entry.active = true;
}
function paths(command, cwd) {
  const lines = String(command || '')
    .trim()
    .split(/\r?\n/);
  if (lines.shift() !== '*** Begin Patch' || lines.pop() !== '*** End Patch') throw Error('Unknown patch format');
  const files = [];
  for (const line of lines) {
    if (!line.trimStart().startsWith('***')) continue;
    const match = /^\*\*\* (?:Add File|Update File|Delete File|Move to): (.+)$/.exec(line);
    if (line === '*** End of File') continue;
    if (!match || match[1].trim() !== match[1] || match[1].split('/').includes('..')) throw Error('Ambiguous patch path');
    const file = path.resolve(fs.realpathSync.native(cwd), match[1]);
    for (let p = file; p !== path.dirname(p); p = path.dirname(p)) {
      if (fs.lstatSync(p, { throwIfNoEntry: false })?.isSymbolicLink()) throw Error('Symlink in patch path');
    }
    files.push(file);
  }
  if (!files.length) throw Error('Empty patch');
  return files;
}
function checklist(name) {
  const key = fileKey(name);
  return (nameRole(name) === 'qa' ? 'test' : 'impl') + '-checklist' + (key === name ? '-' + key : '') + '.md';
}
function dispatchResult(s, e) {
  const input = e.tool_input || {};
  let result = e.tool_response;
  if (typeof result === 'string') {
    try {
      result = JSON.parse(result);
    } catch {
      return;
    }
  }
  if (!result?.error && result?.success !== false) return;
  if (/spawn_agent$|^Agent$/.test(e.tool_name)) {
    const w = s.team[input.task_name];
    if (w && !w.id && w.call === e.tool_use_id) delete s.team[input.task_name];
  } else if (/followup_task$/.test(e.tool_name)) {
    const w = s.team[short(input.target)] || member(s, input.target);
    if (w?.active && w.call === e.tool_use_id) {
      w.active = false;
      w.pending--;
    }
  }
}
function ready(s) {
  const st = stage(s.dir);
  return (
    st.approved &&
    s.approved &&
    st.passed &&
    (!seats(s).includes('qa-tess') ||
      (verdict(read(s.dir, checklist('qa-tess')) || '') === 'approved' &&
        /^## Tests written\s*$/m.test(read(s.dir, checklist('qa-tess'))))) &&
    !st.busy.length &&
    !uncleaned(s.dir).length &&
    st.engineers.every((w) => !w.owns || w.list?.verdict === 'approved') &&
    verdict(read(s.dir, 'test-checklist.md') || '') === 'approved'
  );
}
// The lines a patch gives a mark file, or undefined when it writes none: the mark's first line must be the task folder.
function markText(patch) {
  const lines = patch.split(/\r?\n/);
  const at = lines.findIndex((l) => /^\*\*\* (Add|Update) File: /.test(l) && path.basename(l.trim()) === MARK);
  if (at < 0) return undefined;
  const end = lines.findIndex((l, i) => i > at && l.startsWith('*** '));
  return lines.slice(at + 1, end < 0 ? undefined : end).filter((l) => l.startsWith('+')).map((l) => l.slice(1)).join('\n');
}
function checkFile(s, m, file, command) {
  const inTask = within(s.dir, file),
    base = path.basename(file);
  // The work area: tmp/ in the task, or a marked folder outside it, which is then the task's own too. The lead writes
  // only its own part and the mark: a worker's part holds its workspace.
  if (!m) {
    const no = markRefusal(s.dir, file, markText(command));
    if (no !== null) return no || undefined;
  }
  const work = area(s.dir);
  // A workspace's code (a git checkout in the task folder or in its marked work area outside) is product code and waits
  // for the worker's approved checklist. Decided here and ended here: the rules below for the task's own records go by
  // a file's name at any depth (plan.md, a dot file, cleanup-*), and a workspace's file is no record of the task.
  const root = !m ? '' : inTask ? s.dir : work.external && work.marked && path.isAbsolute(work.path) && within(work.path, file) ? work.path : '';
  if (root && checkout(root, file)) {
    if (path.relative(root, file).split(path.sep).includes('.git')) return 'Separate task or repository records.';
    if (verdict(read(s.dir, checklist(m.name)) || '') !== 'approved') return 'Checklist review required.';
    return;
  }
  // The task's own files are no part of a work area outside it: a refused line that names a folder around the task
  // folder would otherwise keep the lead from taking that line out of its plan.
  if (path.isAbsolute(work.path) && within(work.path, file) && !(work.external && inTask)) {
    const mark = file === path.join(work.path, MARK);
    if (!work.marked) return areaOwed(s.dir);
    if (m && mark && work.external) return 'Only the lead writes the mark of the work area.';
    if (!m && !mark && !within(path.join(work.path, 'lead'), file)) return 'The lead writes only its own part of the work area (lead/) and the mark.';
    if (work.external) return;
  }
  if (!m && !inTask) return 'The lead can only edit its own task.';
  if (inTask) {
    if (['teleported.md', 'paused.md'].includes(base) || base.startsWith('.') || file === s.dir) return 'Internal task record.';
    if (base.startsWith('cleanup-')) {
      if (m && base !== 'cleanup-' + fileKey(m.name) + '.md') return 'Only the assigned worker writes its cleanup.';
      if (!m) {
        const name = seats(s).find((n) => base === 'cleanup-' + fileKey(n) + '.md');
        const lines = command.trim().split(/\r?\n/);
        const header = /^\+Cleaned: \d{4}-\d{2}-\d{2} \d{2}:\d{2} by the lead: not cleaned, ([a-z-]+) is gone$/.exec(lines[2]);
        if (
          !s.resumed ||
          !name ||
          !stage(s.dir).passed ||
          Object.values(s.team).some((w) => w.name === name) ||
          !lines[1].startsWith('*** Add File: ') ||
          lines.slice(2, -1).some((line) => !line.startsWith('+')) ||
          header?.[1] !== name ||
          fs.existsSync(file)
        )
          return 'Only record a missing worker after recovery, using the Cleaned header in rules/cleanup.md.';
      }
    }
    if (m && /^(impl|test)-checklist/.test(base)) {
      if (base !== checklist(m.name)) return 'Edit only your assigned checklist.';
    }
    if (base === 'qa-report.md' && m?.name !== 'qa-quinn') return 'Only qa-quinn writes the report.';
    if (path.dirname(file) === s.dir) {
      // A "done" or a pass waits for the role's part of the work area. The patch's own lines stand first, so a new
      // "Verdict: pass" is read as the report's first line.
      const before = read(s.dir, base);
      const added = command.split('\n').filter((l) => l.startsWith('+')).map((l) => l.slice(1));
      const no = finishRefusal(s.dir, base, before, `${added.join('\n')}\n${before || ''}`);
      if (no) return no;
    }
    if (m && ['plan.md', 'paused.md', 'done.md', 'teleported.md'].includes(base)) return 'Lead only.';
    if (!m && base === 'plan.md' && s.skill && !s.brainstormed) return 'Load the full brainstorming skill first.';
    if (!m && file === path.join(s.dir, 'plan.md')) {
      const no = patchRefusal(s.dir, command);
      if (no) return no;
    }
    if (!m && base === 'done.md') {
      const open = openItems(s.dir);
      if (open) return open;
      // After the pass the refusal says who owes what: a clean-up file, then what no "Keep:" line covers, then the measured line.
      if (stage(s.dir).passed) {
        const owe = uncleaned(s.dir);
        if (owe.length) return `Cleanup owed: ${owe.join(', ')}. Each cleans its part of the work area and writes its cleanup file, "Cleaned: ..." first, with every entry it keeps under "## Kept".`;
        const added = command.split('\n').filter((l) => l.startsWith('+')).map((l) => l.slice(1));
        const no = closeRefusal(s.dir, added.join('\n'));
        if (no) return no;
      }
      if (!ready(s)) return 'Finish implementation, QA and cleanup first.';
    }
    return;
  }
  if (!within(s.repo, file) && !within(s.cwd, file)) return 'Outside this checkout.';
  if (file.split(path.sep).some((p) => ['.crew', '.crew-codex', '.git'].includes(p))) return 'Separate task or repository records.';
  if (verdict(read(s.dir, checklist(m.name)) || '') !== 'approved') return 'Checklist review required.';
}
function guard(s, e) {
  const input = e.tool_input || {},
    tool = e.tool_name || '';
  const m = e.agent_id && member(s, e.agent_id);
  if (e.agent_id && (!m || !seats(s).includes(m.name))) return 'Unknown or retired worker.';
  if (m && !verified(m)) return restartTeam;
  if (m && /request_user_input|askuserquestion|send_message|followup_task|spawn_agent|interrupt_agent|^Agent$/i.test(tool))
    return 'Only the lead coordinates workers or asks the user. Return your result to the lead.';
  const paused = pausedIn(s.dir);
  if (stage(s.dir).closed && (m || /apply_patch|spawn_agent|send_message|followup_task|^Agent$/.test(tool)))
    return 'Task closed. Use $crew new-task <name> for changes.';
  // The one file a paused lead writes: what it hands over with the task ($crew migrate).
  if (paused && tool === 'apply_patch' && (m || paths(input.command, e.cwd).some((f) => f !== path.join(s.dir, 'handover.md')))) return 'Task paused.';
  if (m && (paused || !s.approved || !stage(s.dir).approved) && /Bash|exec_command|write_stdin|apply_patch|mcp__/.test(tool))
    return 'Task paused or not approved.';
  if (/spawn_agent$|^Agent$/.test(tool)) {
    const key = input.task_name,
      name = seats(s).find((n) => address(s, n) === key);
    // Only a worker that started holds its seat. Codex reports nothing back when it refuses a spawn (an unknown model), and refuses a real duplicate itself.
    if (!name || s.team[key]?.id) return 'Unknown or duplicate seat. Use the exact assigned native name.';
    if (!s.approved || !stage(s.dir).approved || paused || stage(s.dir).closed || e.permission_mode === 'plan')
      return 'Approval required and task must be active.';
    if (input.fork_turns !== 'none') return 'Use fork_turns none.';
    const wanted = workerSettings(s, name);
    if (wanted.bad !== undefined || input.model !== wanted.model || input.reasoning_effort !== wanted.reasoning_effort) return workerInstruction(s, [name]);
    s.team[key] = { name, ...wanted, active: true, pending: 1, call: e.tool_use_id };
  }
  if (/send_message$|followup_task$|interrupt_agent$/.test(tool)) {
    const key = short(input.target);
    const worker = Object.hasOwn(s.team, key) ? s.team[key] : member(s, input.target);
    if (!worker?.id || !seats(s).includes(worker.name)) return 'Wrong team or retired worker.';
    if (!verified(worker) && !tool.endsWith('interrupt_agent')) return restartTeam;
    if (paused && !tool.endsWith('interrupt_agent') && !/^PAUSE\b/i.test(input.message || '')) return 'Only a PAUSE notice is allowed.';
    if (tool.endsWith('followup_task')) {
      if (worker.active) return 'Worker still running. Wait for the reply.';
      worker.active = true;
      worker.pending++;
      worker.call = e.tool_use_id;
    }
    if (tool.endsWith('send_message') && !worker.active) return 'Use followup_task for idle workers.';
  }
  if (tool === 'apply_patch') {
    if (m && /^[+-]Verdict: (approved|rejected)\s*$/m.test(input.command)) return 'Only the lead reviews checklists.';
    for (const file of paths(input.command, e.cwd)) {
      const why = checkFile(s, m, file, input.command);
      if (why) return why;
    }
  }
  if (m) m.activity = tool;
}
function outstanding(s, transcript) {
  const workers = Object.entries(s.team);
  if (!workers.length) return [];
  if (!transcript || !fs.existsSync(transcript)) return workers.map(([, w]) => w.name);
  const counts = new Map();
  for (const line of fs.readFileSync(transcript, 'utf8').split('\n')) {
    if (!line) continue;
    let row;
    try {
      row = JSON.parse(line);
    } catch {
      continue;
    }
    const p = row?.payload;
    if (
      row?.type === 'response_item' &&
      p?.type === 'agent_message' &&
      p.recipient === '/root' &&
      p.content?.[0]?.text?.startsWith('Message Type: FINAL_ANSWER\n')
    )
      counts.set(p.author, (counts.get(p.author) || 0) + 1);
  }
  return workers.filter(([key, w]) => !w.id || w.active || counts.get('/root/' + key) !== w.pending).map(([, w]) => w.name);
}
function settled(s, transcript) {
  return outstanding(s, transcript).length === 0;
}
module.exports = { mateLine, workerInstruction, checklist, dispatchResult, ready, guard, bind, member, seats, address, outstanding, settled };
