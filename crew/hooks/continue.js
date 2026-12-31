// /crew:continue [task]: brings a stored task back as a team. It works out which task is
// meant and what the note says; role-hook.js stores the role. It never creates a task
// folder and never changes a task file. Nothing a task file says is echoed into a note:
// only which gates the files carry.

const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const { execFileSync, spawnSync } = require('node:child_process');
const area = require('./area.js');
const { TASK_RE, SESSION_RE, safeCwd, realPath, mateLine, repoRoot, taskHomes, statePath, readState, teamMembers, nameRole, fileKey, TEAM_NAME, staffed, laidOff, adoptOpen, spawnRequest, draftLine, rulesFile } = require('./role-hook.js');

// An engineer's checklist carries its name; the first engineer's keeps the plain one.
const checklist = (name) => (fileKey(name) === 'engineer' ? 'impl-checklist' : `impl-checklist-${name}`);
const ENGINEER_LINE = /^Engineer:[ \t]*([a-z]+(?:-[a-z0-9]+)?)(?![\w-])/m;
const engineerOf = (section) => {
  const m = ENGINEER_LINE.exec(section);
  return m && nameRole(m[1]) === 'engineer' ? m[1] : TEAM_NAME.engineer;
};
const LIST_MAX = 20;

function read(dir, name) {
  try {
    return fs.readFileSync(path.join(dir, name), 'utf8');
  } catch {
    return null;
  }
}

function names(dir) {
  try {
    return fs.readdirSync(dir, { withFileTypes: true });
  } catch {
    return [];
  }
}

// A checklist's last verdict counts.
const verdict = (text) => {
  const all = text.match(/^Verdict: (approved|rejected)[ \t]*$/gm);
  return all ? all[all.length - 1].trim().slice('Verdict: '.length) : 'not reviewed';
};

// A checklist says the first build is finished.
const built = (text) => text !== null && /^## Implementation done[ \t]*$/m.test(text);

// Where a task stands, read from the gates in its files. A checklist's last verdict counts;
// the QA verdict is the first line of qa-report.md. With several engineers each one that owns
// a part of the plan has a checklist of its own, and a change is looked up in all of them.
// busy: the engineers with open work (a part not done, or an open change).
// A done.md from this day on (1.8.1) closes the task only when no clean-up file is owed. An older close stands as it was.
// shortcut: the day is read from the file's time, so a closed task copied without its file times is read as new and
// asks for its clean-up files; read the date of its "Done:" line instead if that turns up.
const CLEANUP_SINCE = Date.UTC(2026, 11, 24);
// A done.md from this day on (2.3.0) closes the task only when its work area holds nothing that no "Keep:" line covers,
// and says what is on the drive. An older close stands, whatever its work area holds. Read from the file's time, as above.
const STORAGE_SINCE = Date.UTC(2027, 0, 1);
function closedIn(dir) {
  try {
    const done = fs.statSync(path.join(dir, 'done.md'));
    // Any plan change or QA run after it reopens the check (a change marked "QA: not needed" writes no report).
    const latest = Math.max(...['qa-report.md', 'plan.md'].map((f) => fs.statSync(path.join(dir, f)).mtimeMs));
    const text = fs.readFileSync(path.join(dir, 'done.md'), 'utf8');
    const recent = done.mtimeMs >= STORAGE_SINCE;
    return (
      /^Done: /.test(text) &&
      done.mtimeMs >= latest &&
      !require('./goal.js').openItems(dir) &&
      (done.mtimeMs < CLEANUP_SINCE || !uncleaned(dir, { drive: recent }).length) &&
      (!recent || !closeRefusal(dir, text))
    );
  } catch {
    return false;
  }
}

// A folder outside the task folder is the task's work area only with its mark (area.js). The words for a "Work area:"
// line or a folder that is not in order: one text for the plan, the write gates, a "done" and the close.
// A folder with another task's mark is never taken by writing over the mark: seen live, a text that spoke of the mark
// there sent the lead to do exactly that.
const takenText = (dir) =>
  `Take another folder: the line is "Work area: <full path that ends in /${path.basename(dir)}>". Only the user can give this one to the task, by ` +
  `removing its ${area.MARK} themself; a lead never writes over another task's mark (${rulesFile('cleanup')}).`;
const notOwn = (why, how) => `plan.md names a work area that is not this task's own: ${why}. ${how}`;
const areaText = (dir, why) =>
  notOwn(
    why,
    why.startsWith(area.TAKEN)
      ? takenText(dir)
      : `The line is "Work area: <full path that ends in /${path.basename(dir)}>"; ` +
          `the lead makes that folder and writes <that path>/${area.MARK} with the one line ${dir}, before anyone builds there (${rulesFile('cleanup')}).`
  );
// A folder that holds something and is not yet the task's: what was there before the task is not the task's, and a close
// or /crew:cleanup would remove it. The lead never marks such a folder. The words follow takenText, which a lead was seen
// to answer by asking the user; nothing here speaks of emptying the folder or of a command.
const usedWhy = (at) => {
  const names = area.held(at);
  return names.length ? `${at} holds ${names.length} ${names.length === 1 ? 'entry' : 'entries'} already (${some(names)}) and does not carry this task's mark` : '';
};
const usedText = (dir) =>
  `Take a fresh folder: the line is "Work area: <full path that ends in /${path.basename(dir)}>", and the lead writes its ${area.MARK} before anyone builds there. ` +
  `Only the user can give this one to the task, by writing its ${area.MARK} themself (its first line: ${dir}); a lead never marks a folder that holds something ` +
  `already, because what was there before the task is not the task's (${rulesFile('cleanup')}).`;
// The lead and a work area's mark: '' when it may write this file, the refusal when the folder is another task's, and
// null when the file is no mark that could make a folder this task's (the usual rules decide). The mark may come before
// the line in plan.md: a lead makes the folder first as often as it names it first.
// `text` is the mark as the write would leave it, when the caller knows it: any first line but the task folder's path
// would lock the task out of its own folder.
function markRefusal(dir, file, text) {
  if (path.basename(file) !== area.MARK) return null;
  const at = path.dirname(file);
  const why = area.lineRefusal(dir, `Work area: ${at}\n`);
  if (why) return why.startsWith(area.TAKEN) ? `${file} is not this task's to write: ${why}. ${takenText(dir)}` : null;
  let now = null;
  try {
    now = fs.readFileSync(file, 'utf8');
  } catch {}
  // Its own mark (the user gave it the folder, or the lead made it) may be written again.
  const used = area.owns(dir, now) ? '' : usedWhy(at);
  if (used) return `${file} is not the lead's to write: ${used}. ${usedText(dir)}`;
  if (typeof text === 'string' && !area.owns(dir, text)) {
    return `The mark's first line is the task folder's full path, ${dir}, and nothing else: with another line the folder is not this task's.`;
  }
  return '';
}
// Why a plan with this text is refused for its line, or ''.
const areaLineRefusal = (dir, plan) => {
  const why = area.lineRefusal(dir, plan);
  return why ? areaText(dir, why) : '';
};
// Why the task's work area cannot be used as it stands on the drive, or ''.
function areaOwed(dir) {
  const work = area.area(dir);
  if (!work.external || work.marked) return '';
  const line = area.lineRefusal(dir, read(dir, 'plan.md'));
  if (line) return areaText(dir, line);
  const used = usedWhy(work.path);
  return used ? notOwn(used, usedText(dir)) : areaText(dir, `${work.path} does not carry this task's mark yet`);
}
// A work area folder that is not on the drive holds nothing: removed with its mark once it was empty, or on a drive that
// is not mounted. Only the checks that read what is left ask this; a write there still waits for the folder and its mark.
const gone = (dir) => {
  const work = area.area(dir);
  return work.external && path.isAbsolute(work.path) && !fs.existsSync(work.path);
};

// The role that a file of the task reports for: an engineer's checklist, the report of the QA that runs, the checklist
// of a QA that writes no report. null for every other file.
function ownerOf(base) {
  if (base === 'qa-report.md') return TEAM_NAME.qa;
  const [, kind, name] = /^(impl|test)-checklist(?:-([a-z]+(?:-[a-z0-9]+)?))?\.md$/.exec(base) || [];
  if (!kind) return null;
  const role = kind === 'impl' ? 'engineer' : 'qa';
  if (!name) return role === 'engineer' ? TEAM_NAME.engineer : null;
  return nameRole(name) === role && fileKey(name) === name ? name : null;
}
// The folders of a role's part in the work area: named like its files, or by its own name.
const partKeys = (name) => [...new Set([fileKey(name), name])];

// Why a write that leaves this file of the task with `after` is refused, or '': a line that reports work as finished (a
// "done" heading, a pass) waits while the role's part of the work area holds an entry its clean-up record does not
// name (2.3.0). The check goes by the file, so it holds whoever writes it.
function finishRefusal(dir, base, before, after) {
  const owner = ownerOf(base);
  if (!owner || !area.finishes(base, before, after)) return '';
  const owed = gone(dir) ? '' : areaOwed(dir);
  if (owed) return owed;
  const record = `cleanup-${fileKey(owner)}.md`;
  const left = area.unnamed(dir, partKeys(owner), read(dir, record));
  if (!left.length) return '';
  const parts = partKeys(owner).map((key) => path.join(area.area(dir).path, key));
  const part = parts.find((p) => fs.existsSync(p)) || parts[0];
  const what =
    left[0] === area.MORE
      ? `${area.MORE} in ${part}`
      : `${left.length} ${left.length === 1 ? 'entry' : 'entries'} in ${part} that ${record} does not name: ${left.slice(0, 5).join(', ')}${left.length > 5 ? ` (and ${left.length - 5} more)` : ''}`;
  // A line that is there and not in the form reads "does not name" otherwise, and the role looks for a missing line.
  const half = area.halfKept(read(dir, record)).filter((name) => left.includes(name));
  const form = half.length ? ` (${half.length === 1 ? 'a line' : 'lines'} for ${some(half)} ${half.length === 1 ? 'is' : 'are'} there, but not in the form below)` : '';
  return (
    `${owner} has not cleaned up: ${what}${form}. Before this line is written: remove what no open or planned work needs, copy what a report cites to evidence/, ` +
    `and write ${path.join(dir, record)} anew, its "## Kept" with one line an entry: - \`<name>\`: <size>; <why>; until <when> (${rulesFile('cleanup')}). Then write the line again.`
  );
}

// Who still owes its clean-up file (rules/cleanup.md): each engineer and QA that worked on the task and is
// not laid off. A file older than its owner's last work (its checklist; for the QA that runs, the report) is from
// before that work: the task built again since. With `drive` (2.3.0) a role also owes it while its part of the work
// area holds an entry that its file does not name.
function uncleaned(dir, { drive = true } = {}) {
  const off = laidOff(dir);
  const mtime = (f) => fs.statSync(path.join(dir, f)).mtimeMs;
  return staffed(dir).filter((name) => {
    if (off.includes(name)) return false;
    const first = fileKey(name) !== name;
    const work = nameRole(name) === 'qa' ? (first ? 'test-checklist.md' : `test-checklist-${name}.md`) : `${checklist(name)}.md`;
    if (!fs.existsSync(path.join(dir, work))) return false;
    try {
      const file = `cleanup-${fileKey(name)}.md`;
      const last = nameRole(name) === 'qa' && first && fs.existsSync(path.join(dir, 'qa-report.md')) ? 'qa-report.md' : work;
      const record = fs.readFileSync(path.join(dir, file), 'utf8');
      if (!(/^Cleaned: /.test(record) && mtime(file) >= mtime(last))) return true;
      return drive && area.unnamed(dir, partKeys(name), record).length > 0;
    } catch {
      return true;
    }
  });
}

// What the work area holds that no "Keep:" line covers, by who removes it. roles: the roles of the task, not laid
// off, whose part holds some. rest: what is the lead's to remove (its own part, a laid-off role's, an entry in no part).
function closeLeft(dir) {
  const names = staffed(dir);
  const off = laidOff(dir);
  const all = area.uncovered(dir, [...names.flatMap(partKeys), 'lead']);
  const roles = new Set();
  const rest = [];
  for (const p of all) {
    const cut = p.endsWith(`: ${area.MORE}`);
    const [key, inner] = area.under(dir, cut ? p.slice(0, -`: ${area.MORE}`.length) : p);
    const name = (cut || inner !== undefined) && names.find((n) => !off.includes(n) && partKeys(n).includes(key));
    if (name) roles.add(name);
    else rest.push(p);
  }
  return { all, roles: names.filter((n) => roles.has(n)), rest };
}
const some = (list) => `${list.slice(0, 5).join(', ')}${list.length > 5 ? ` (and ${list.length - 5} more)` : ''}`;

// Why a done.md with this text does not close the task for what its work area holds, or '' (2.3.0): an entry that no
// "Keep:" line of plan.md covers, or no line that says what is left on the drive.
// closeGap: what stands in the way, by its kind; closeWhy: the same in a few words, for a done.md that is there.
function closeGap(dir, done) {
  const owed = gone(dir) ? '' : areaOwed(dir);
  if (owed) return { owed };
  const { all } = closeLeft(dir);
  if (all.length) return { all };
  return area.holds(dir, [...staffed(dir).flatMap(partKeys), 'lead']) && !area.measured(done) ? { line: true } : null;
}
function closeWhy(dir) {
  let done;
  try {
    if (fs.statSync(path.join(dir, 'done.md')).mtimeMs < STORAGE_SINCE) return '';
    done = fs.readFileSync(path.join(dir, 'done.md'), 'utf8');
  } catch {
    return '';
  }
  const gap = closeGap(dir, done);
  if (!gap) return '';
  if (gap.owed) return "the work area that plan.md names is not this task's own";
  if (gap.all) return `${gap.all.length} ${gap.all.length === 1 ? 'entry' : 'entries'} of the work area ${gap.all.length === 1 ? 'is' : 'are'} covered by no "Keep:" line of plan.md`;
  return 'it lacks the line "On the drive: <size> in <work area>"';
}
function closeRefusal(dir, done) {
  const gap = closeGap(dir, done);
  if (!gap) return '';
  if (gap.owed) return gap.owed;
  const work = area.area(dir).path;
  const all = gap.all || [];
  if (all.length) {
    return (
      `${all.length} ${all.length === 1 ? 'entry' : 'entries'} of the work area ${work} ${all.length === 1 ? 'is' : 'are'} covered by no "Keep:" line of plan.md: ${some(all)}. ` +
      `A close leaves only what the user wants kept: for each such thing the plan gets a line "Keep: <full path>; <size>; <why>", with the size as measured; everything else is removed first (${rulesFile('cleanup')}).`
    );
  }
  return (
    `done.md lacks the line "On the drive: <size> in ${work}": the work area still holds what the plan keeps. Measure it once (du -sh ${work}, in the background) ` +
    `and write the line with that figure; a sum taken from the records is not a measurement.`
  );
}

// The note for any command that would take up here a task teleported away; '' when it was not.
function teleportedNote(task, dir) {
  if (!dir || read(dir, 'teleported.md') === null) return '';
  const where = (/^Teleported to (.+?) \d{4}-\d\d-\d\d /.exec(read(dir, 'teleported.md').split('\n')[0]) || [])[1] || 'another host';
  return (
    `CREW: task ${task} was teleported to ${where} and goes on there. Take no role, spawn nobody and create nothing. Tell the user: ` +
    `it is attached with ssh -t <host> tmux attach -t ${require('./teleport.js').tmuxName(task)}. To take it back here instead, they stop it ` +
    `there, remove ${path.join(dir, 'teleported.md')} and type the command again.`
  );
}

function stage(dir) {
  const first = (text) => text.split('\n')[0].trim();
  const plan = read(dir, 'plan.md');
  const engineers = staffed(dir).filter((name) => nameRole(name) === 'engineer');
  const lists = Object.fromEntries(engineers.map((name) => [name, read(dir, `${checklist(name)}.md`)]));
  const impl = engineers.map((name) => lists[name]).filter((text) => text !== null).join('\n');
  // Who owns a part. A plan with no parts is one engineer's.
  const parts = [...(plan || '').matchAll(/^## Part (\d+)\b([^\n]*)\n([\s\S]*?)(?=^## |(?![\s\S]))/gm)].map(([, n, title, body]) => {
    const qa = (/^QA:[ \t]*([a-z]+(?:-[a-z0-9]+)?)(?![\w-])/m.exec(body) || [])[1];
    return { n: Number(n), title: title.replace(/^[:\s]+/, '').trim(), engineer: engineerOf(body), qa: nameRole(qa) === 'qa' ? qa : TEAM_NAME.qa };
  });
  const owners = engineers.filter((name) => (parts.length ? parts.some((part) => part.engineer === name) : name === TEAM_NAME.engineer));
  const busy = new Set(owners.filter((name) => !built(lists[name])));
  const tests = read(dir, 'test-checklist.md');
  const qa = read(dir, 'qa-report.md');
  const result = qa === null ? null : (/^Verdict: (pass|fail|blocked)$/.exec(first(qa)) || [])[1];
  const approved = plan !== null && first(plan) === 'Start: approved by the user';
  // Plan changes (## Change <n> in plan.md) keep a task open after the first pass: each needs the
  // engineer's "## Change <n> done" and, unless the plan says "QA: not needed", QA's "Change <n>: pass".
  const open = [];
  const changes = [];
  const off = laidOff(dir);
  for (const [, n] of (plan || '').matchAll(/^## Change (\d+)\b/gm)) {
    const has = (text, re) => text !== null && new RegExp(re, 'm').test(text);
    const section = (new RegExp(`^## Change ${n}\\b[^\\n]*\\n([\\s\\S]*?)(?=^## |(?![\\s\\S]))`, 'm').exec(plan) || [])[1] || '';
    // A review written before 0.20.0 carries the lead's old role name.
    const reviews = [...impl.matchAll(new RegExp(`^## Review \\d+ by (?:lead|principal-engineer) \\(Change ${n}\\)[ \\t]*\\nVerdict: (approved|rejected)`, 'gm'))];
    const done = has(impl, `^## Change ${n} done\\b`);
    // Any heading of the change but its "done" holds its steps: "## Change 20 (engineer-2: …), steps for review" too.
    const heading = `^## Change ${n}\\b(?! done\\b)`;
    // A section with no Engineer: line belongs to the engineer whose checklist took it up.
    // One laid off handed it over: the one still on the team that took it up comes first.
    const takers = engineers.filter((name) => has(lists[name], heading));
    const engineer = ENGINEER_LINE.test(section) ? engineerOf(section) : takers.find((name) => !off.includes(name)) || takers[0] || engineerOf(section);
    if (done && (/^QA: not needed/m.test(section) || has(qa, `^Change ${n}: pass[ \\t]*$`))) continue;
    // Done but not passed by QA can still come back to its engineer as a failed run.
    busy.add(engineer);
    const state = done
      ? 'done, QA not passed'
      : !has(impl, heading)
        ? 'no steps yet'
        : reviews.length
          ? `steps ${reviews[reviews.length - 1][1]}`
          : 'steps not reviewed';
    changes.push({ n: Number(n), engineer, state });
    open.push(`change ${n} open: ${state}`);
  }
  // A failed run goes back to an engineer, and the report does not say which: every part's engineer may have to fix.
  if (result === 'fail') for (const name of owners) busy.add(name);
  // The steps are the boxes before the checklist's first heading; a change's boxes are not counted.
  const boxes = (text, re) => (text.split(/^## /m)[0].match(re) || []).length;
  const passed = result === 'pass' && !open.length;
  const closed = passed && closedIn(dir);
  // /crew:teleport moved it to another host: its first line says where.
  const mark = read(dir, 'teleported.md');
  const teleported = mark === null ? '' : (/^Teleported to (.+?) \d{4}-\d\d-\d\d /.exec(mark.split('\n')[0]) || [])[1] || 'another host';
  return {
    teleported,
    approved,
    passed,
    // The lead's close: done.md, written after the latest QA report (a later run reopens the check).
    closed,
    busy: engineers.filter((name) => busy.has(name)),
    result: result || null,
    parts,
    engineers: engineers.map((name) => ({
      name,
      owns: owners.includes(name),
      list:
        lists[name] === null
          ? null
          : { verdict: verdict(lists[name]), done: built(lists[name]), ticked: boxes(lists[name], /^- \[[xX]\]/gm), boxes: boxes(lists[name], /^- \[[ xX]\]/gm) },
    })),
    changes,
    text: [
      plan === null ? 'no plan.md' : approved ? 'start approved' : 'start not approved',
      ...owners.map((name) =>
        lists[name] === null ? `no ${checklist(name)}.md` : `${checklist(name)} ${verdict(lists[name])}${built(lists[name]) ? ', implementation done' : ''}`
      ),
      tests === null ? 'no test-checklist.md' : `test-checklist ${verdict(tests)}`,
      qa === null ? 'no qa-report.md' : `QA verdict ${result || 'missing'}`,
      ...open,
      ...(passed ? [closed ? 'closed by the lead (done.md)' : `not closed by the lead (${require('./goal.js').openItems(dir) ? '"Done when" items open' : fs.existsSync(path.join(dir, 'done.md')) && uncleaned(dir).length ? `clean-up owed: ${uncleaned(dir).join(', ')}` : closeWhy(dir) ? `done.md is there and does not close it: ${closeWhy(dir)}` : 'no done.md'})`] : []),
      ...(teleported ? [`teleported to ${teleported}`] : []),
    ].join('; '),
  };
}

// Every task stored for the repo of cwd, pending ones first, each group by name.
function tasksOf(cwd, env) {
  const seen = new Set();
  return taskHomes(cwd, env)
    .flatMap((home) =>
      names(home)
        .filter((e) => e.isDirectory() && TASK_RE.test(e.name) && !seen.has(e.name) && seen.add(e.name))
        .map((e) => ({ task: e.name, dir: path.join(home, e.name), ...stage(path.join(home, e.name)) }))
    )
    .sort((a, b) => a.closed - b.closed || a.passed - b.passed || a.task.localeCompare(b.task));
}

function listing(tasks) {
  if (!tasks.length) return 'No crew tasks are stored for this repo.';
  const lines = [];
  const group = (title, items) => {
    if (!items.length) return;
    lines.push(title, ...items.slice(0, LIST_MAX).map((t) => `  ${t.task}: ${t.text}`));
    if (items.length > LIST_MAX) lines.push(`  and ${items.length - LIST_MAX} more`);
  };
  group('Not finished:', tasks.filter((t) => !t.passed && !t.teleported));
  group('Teleported to another host:', tasks.filter((t) => t.teleported));
  group('Passed by QA, not closed by the lead:', tasks.filter((t) => t.passed && !t.closed && !t.teleported));
  group('Done (closed by the lead):', tasks.filter((t) => t.closed && !t.teleported));
  return lines.join('\n');
}

// Other sessions that hold the lead role on this task folder, with the teammates their team file lists.
function otherLeads(dir, sessionId, env) {
  const stateDir = path.dirname(statePath('x', env));
  return names(stateDir)
    .map((e) => e.name.replace(/\.json$/, ''))
    .filter((id) => id !== sessionId)
    .filter((id) => {
      const state = readState(id, env);
      return state && state.dir === dir && state.role === 'lead';
    })
    .map((id) => ({ id, team: teamMembers(id, env).filter((name) => nameRole(name)) }));
}

// Whom the lead spawns now, by the rule block() words out: nobody before the start is approved or after the
// pass; otherwise every name the plan staffs that is not on the team, an engineer beyond the first only with work open.
function toSpawn(dir, sessionId, env) {
  const { approved, passed, busy } = stage(dir);
  if (passed || !approved) return { names: [], why: passed ? 'the task has passed' : 'the start is not approved' };
  const members = teamMembers(sessionId, env);
  const wanted = (name) => nameRole(name) !== 'engineer' || name === TEAM_NAME.engineer || busy.includes(name);
  const off = laidOff(dir);
  return { names: staffed(dir).filter((name) => !members.includes(name) && !off.includes(name) && wanted(name)), why: '' };
}

// The block that follows the team note once the role is taken.
// taken: this session did not hold the task before this command, so a no can give it back.
// The question that guards a task another session leads on record. A record that does not read as running
// may still be a lead at work (a host whose clock was set forward), so /crew:continue and /crew <task> both ask.
function othersAsk(dir, sessionId, env, taken = false) {
  const others = otherLeads(dir, sessionId, env);
  if (!others.length) return '';
  const shown = others.slice(0, 3).map((o) => `${o.id}${o.team.length ? ` (its team lists ${o.team.join(' and ')})` : ''}`);
  return (
    `ASK FIRST: another session holds the lead role on this task: ${shown.join(', ')}` +
    `${others.length > 3 ? ` and ${others.length - 3} more` : ''}. Two crews on one task would write over each other. ` +
    `Before any spawn, ask the user once whether that terminal and its engineer and QA panes are closed, and ` +
    `spawn only after a yes. Tell them the other way too: to get that session's conversation back, close this ` +
    `one, run claude --resume ${others[0].id} and type /crew:continue there.` +
    (taken
      ? ` On a no: run  node "${__filename}" leave ${sessionId}  once, which gives this session's role back, ` +
        `spawn nobody, do nothing more as the lead, and tell the user what the command printed.`
      : '')
  );
}

function block(task, dir, sessionId, env, taken = false) {
  const { approved, passed, closed, text, busy } = stage(dir);
  const owed = passed && !closed ? uncleaned(dir) : [];
  const names = staffed(dir);
  const numbered = names.length > 2;
  const members = teamMembers(sessionId, env);
  const off = laidOff(dir);
  const ask = [othersAsk(dir, sessionId, env, taken)].filter(Boolean);
  if (read(dir, 'sessions.md') !== null) {
    ask.push(
      `ASK FIRST: this task was run in three terminals (it has a sessions.md). One way at a time: before any ` +
        `spawn, ask the user once whether those terminals are closed, and spawn only after a yes. From here on ` +
        `the task runs as a team and sessions.md is not used.`
    );
  }
  return [
    `CREW CONTINUE for task ${task}. This session takes the task up from its files. Nothing in the task folder was changed.`,
    `Where the files stand: ${text}.`,
    ...names.map((name) => {
      // Once the task has passed nobody stays open: each teammate is a Claude Code process of its own.
      // After the pass a teammate stays only for its clean-up (rules/cleanup.md).
      const owes = passed && !closed && owed.includes(name);
      if (members.includes(name)) {
        if (owes) return `${name}: on the team, clean-up not done. Send it the clean up notice (CREW CLOSE gives it); stop it once done.md is written.`;
        return passed ? `${name}: on the team. The task has passed: stop it (TaskStop with task_id "${name}").` : `${name}: on the team. Do not spawn it again.`;
      }
      if (owes) return `${name}: not on the team, clean-up not done. Spawn it for the clean-up only, with its spawn request above, then send it the clean up notice.`;
      if (passed) return `${name}: not on the team.`;
      // Closed on purpose (layoffs.md): only the user brings it back.
      if (off.includes(name)) return `${name}: laid off. Do not spawn it: the user brings it back with the line "${name}: back" in ${path.join(dir, 'layoffs.md')}.`;
      // An engineer beyond the first whose parts and changes are done is not brought back for nothing: it is an Opus session.
      if (nameRole(name) !== 'engineer' || name === TEAM_NAME.engineer || !approved) return `${name}: not on the team.`;
      return busy.includes(name)
        ? `${name}: not on the team, work open. Spawn it.`
        : `${name}: not on the team, all its work done. Do not spawn it until something comes back to it.`;
    }),
    ...ask,
    ...[require('./goal.js').focusLine(dir)].filter(Boolean),
    `Read the rules and your role text, then your brief, ${require('./brief.js').write(dir, 'lead')}, before anything else; never the whole folder. plan.md is kept: ` +
      `keep its first three lines, write no new plan over it, and do not ask again for an approval the files ` +
      `already carry. Tell the user in two or three lines where the task stands.`,
    passed
      ? `The task has passed: spawn nobody but a role marked "clean-up not done" above. If done.md is not in the task folder, check the diff, have those roles clean up, ` +
        `then write it and give the closing report ("Clean up" and "Close", in the rules). What the user asks ` +
        `for from here on goes by "The goal" in the rules: a fix of what the task built is a plan change ("Plan changes"), and only then spawn who it names; ` +
        `anything else is for later.md or the next task (/crew:new-task).`
      : approved
      ? `The start is approved: spawn each role that is not on the team, with its spawn request above, unchanged. ` +
        `A new teammate reads its brief and carries on from there; it has no memory of the earlier session.` +
        (adoptOpen(dir, (readState(sessionId, env) || {}).adopt) ? " First the user's word that the old terminals are closed (ONBOARDED TASK, above)." : '') +
        (numbered
          ? ` Another teammate is spawned as the team note says (its name, also in the prompt line "Name on the team: <name>"); ` +
            `of the other engineers, only those marked "work open".`
          : '')
      : `The start is not approved: spawn nobody, and carry on with the plan and the user as your role text says. ${draftLine(dir)}`.trimEnd() +
        (mateLine(dir) === null ? ` plan.md has no "Teammates:" line, so before the start ask which model and effort the engineers and QA use ("Team mode", in the rules).` : ''),
  ].join('\n');
}

// The age of each process, as `ps` prints it: "<pid> [[dd-]hh:]mm:ss", the same on macOS and Linux and free of the
// time zone. One number that is gone makes ps exit with 1, so its output is read whatever the status.
const AGE_RE = /^\s*(\d+)\s+(?:(\d+)-)?(?:(\d+):)?(\d+):(\d+)\s*$/;
const psAges = (pids) => {
  try {
    return String(spawnSync('ps', ['-o', 'pid=', '-o', 'etime=', '-p', pids.join(',')], { encoding: 'utf8', timeout: 2000, env: { ...process.env, LC_ALL: 'C' } }).stdout || '');
  } catch {
    return '';
  }
};
// A start time on record is evidence only as a time in milliseconds; nothing, zero or a time in seconds is not.
const dated = (r) => Number(r.startedAt) > 1e12;
// Of these records ({pid, startedAt}), the ones whose process runs and is theirs. After the host went down the records
// stay, and a number on file can belong to another program: that one is younger than the record (Claude Code sets
// startedAt anew at a resume, so a session's own process never is). Without evidence, no start time or no answer from
// ps, alive means running: the rule can only turn a "running" into "not running". ps is asked once, and only when
// there is something to decide.
function runningOf(records, deps = {}) {
  const { ps = psAges, now = Date.now, alive: up = alive } = deps;
  const live = records.filter((r) => up(Number(r.pid)));
  const ask = live.filter(dated);
  if (!ask.length) return live;
  const age = new Map();
  for (const line of String(ps(ask.map((r) => Number(r.pid)))).split('\n')) {
    const m = AGE_RE.exec(line);
    if (m) age.set(Number(m[1]), ((Number(m[2] || 0) * 24 + Number(m[3] || 0)) * 60 + Number(m[4])) * 60 + Number(m[5]));
  }
  const at = now();
  return live.filter((r) => !dated(r) || !age.has(Number(r.pid)) || at - age.get(Number(r.pid)) * 1000 <= Number(r.startedAt) + 5000);
}

// Claude Code keeps one file per running session, <config>/sessions/<pid>.json, with its session id.
// Read once for a whole list of sessions: a machine used for months has hundreds of lead records and session files.
function runningIds(env, deps = {}) {
  const dir = path.join(env.CLAUDE_CONFIG_DIR || path.join(os.homedir(), '.claude'), 'sessions');
  const found = [];
  for (const { name } of names(dir).filter((e) => e.name.endsWith('.json'))) {
    try {
      const s = JSON.parse(fs.readFileSync(path.join(dir, name), 'utf8'));
      if (s && /^[1-9]\d*$/.test(String(s.pid))) found.push(s);
    } catch {}
  }
  return new Set(runningOf(found, deps).map((s) => s.sessionId));
}
const running = (sessionId, env, deps = {}) => runningIds(env, deps).has(sessionId);

// Claude Code's records of the processes that run a session, <config>/sessions/<pid>.json (entrypoint "cli" in a
// terminal, "sdk-cli" for claude -p and the SDK; name, the session's title; startedAt). A session opened twice has two.
function sessionProcs(sessionId, env) {
  const dir = path.join(env.CLAUDE_CONFIG_DIR || path.join(os.homedir(), '.claude'), 'sessions');
  let files = [];
  try {
    files = fs.readdirSync(dir).filter((f) => f.endsWith('.json'));
  } catch {}
  const found = [];
  for (const f of files) {
    try {
      const s = JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8'));
      if (s && s.sessionId === sessionId && /^[1-9]\d*$/.test(String(s.pid))) found.push(s);
    } catch {}
  }
  return found;
}
const sessionRecord = (sessionId, env) => sessionProcs(sessionId, env)[0] || null;

// The line at the next start (2.2.0): what a new session in a repo shows the user, without a word to the model, for
// each unfinished task whose lead is gone (the host went down, or its terminal was closed). The lead named is the
// newest record of the task's folder. A task whose newest record is not a team lead's was let go on purpose (migrate,
// restart, a copy took it) or runs in three terminals, and one with any team lead running has nothing to bring back.
function lostLine(input, env, deps = {}) {
  try {
    // A teammate, inside the lead's terminal or in a pane of its own.
    if (input.agent_id || /^crew:/.test(String(input.agent_type || ''))) return '';
    // claude -p and the SDK: nobody reads a line there.
    const scripted = (v) => typeof v === 'string' && v !== 'cli';
    if (scripted(env.CLAUDE_CODE_ENTRYPOINT) || scripted((sessionRecord(input.session_id, env) || {}).entrypoint)) return '';
    const cwd = safeCwd(input.cwd);
    const open = cwd ? tasksOf(cwd, env).filter((t) => !t.closed && !t.teleported) : [];
    if (!open.length) return '';
    // The role records are read once, as they are on file: readState would ask git about each old one.
    const roles = path.dirname(statePath('x', env));
    const byDir = new Map();
    for (const { name } of names(roles).filter((e) => e.name.endsWith('.json') && SESSION_RE.test(e.name.slice(0, -5)))) {
      try {
        const file = path.join(roles, name);
        const rec = JSON.parse(fs.readFileSync(file, 'utf8'));
        if (!rec || typeof rec.dir !== 'string') continue;
        // Not a change of who leads: the mark a copy leaves on the old session (the copy holds the lead record,
        // written a moment earlier), and a let-go mark written again when its session was told once more.
        if (rec.role === 'moved' || rec.told) continue;
        const key = realPath(rec.dir);
        if (!byDir.has(key)) byDir.set(key, []);
        byDir.get(key).push({ id: name.slice(0, -5), lead: rec.role === 'lead' && rec.mode === 'team', at: fs.statSync(file).mtimeMs });
      } catch {}
    }
    let live;
    const lost = [];
    for (const t of open) {
      const recs = (byDir.get(realPath(t.dir)) || []).sort((a, b) => b.at - a.at);
      if (!recs.length || !recs[0].lead) continue;
      live = live || runningIds(env, deps);
      if (recs.some((r) => r.lead && live.has(r.id))) continue;
      lost.push(`Crew task ${t.task} has no lead running. To bring the crew back: claude --resume ${recs[0].id}, then type /crew:continue. Or type /crew:continue ${t.task} in this session.`);
    }
    const more = lost.length - 3;
    return [...lost.slice(0, 3), ...(more > 0 ? [`and ${more} more: /crew:continue lists them`] : [])].join('\n');
  } catch {
    return '';
  }
}

const alive = (pid) => {
  try {
    process.kill(pid, 0);
    return true;
  } catch (e) {
    return e.code === 'EPERM';
  }
};
// This process and its parents, nearest first: the claude process that runs a hook or a command is one of them.
function ancestors() {
  const found = [];
  for (let p = process.pid, i = 0; p > 1 && i < 16; i++) {
    found.push(p);
    try {
      p = Number(execFileSync('ps', ['-o', 'ppid=', '-p', String(p)], { encoding: 'utf8', timeout: 2000 }).trim());
    } catch {
      break;
    }
  }
  return found;
}
// A pid in a sessions file can outlive its claude (a crash) and be reused: only a claude process is ever stopped.
const isClaude = (pid) => {
  try {
    return /claude/.test(execFileSync('ps', ['-o', 'args=', '-p', String(pid)], { encoding: 'utf8' }));
  } catch {
    return false;
  }
};

// The lead session runs in two processes and the older one holds the team: this one (the caller's) takes it over.
// It stops the older process (SIGTERM, which also ends its team file) and its teammates' tmux server, sets a team
// file that is left aside, and returns the spawn requests of the roles to bring back. Refuses without changing anything.
function takeover(sessionId, pidArg, env, deps = {}) {
  const {
    exec = (cmd, args) => execFileSync(cmd, args, { stdio: 'ignore', timeout: 4000 }),
    wait = (ms) => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms),
    claude = isClaude,
  } = deps;
  const state = readState(sessionId, env);
  if (!state || state.role !== 'lead' || state.mode !== 'team') return { refuse: 'this session does not hold the lead role on a team task' };
  const pid = /^[1-9]\d*$/.test(String(pidArg)) ? Number(pidArg) : 0;
  // Never this process or one of its parents (the claude process that runs the command).
  if (ancestors().includes(pid)) return { refuse: `process ${pid} is this session's own process` };
  // A record of this session with that number whose process is another program's (runningOf) is not this session's.
  if (!pid || !runningOf(sessionProcs(sessionId, env).filter((s) => Number(s.pid) === pid), deps).length || !claude(pid)) {
    return { refuse: `${String(pidArg).slice(0, 20)} is not a process of this session that runs now` };
  }
  try {
    process.kill(pid, 'SIGTERM');
  } catch {}
  for (let i = 0; i < 40 && alive(pid); i++) wait(200);
  if (alive(pid)) return { refuse: `process ${pid} did not stop, so nothing else was changed. The user closes that terminal, then this runs again` };
  try {
    exec('tmux', ['-L', `claude-swarm-${pid}`, 'kill-server']);
  } catch {}
  const team = path.join(env.CLAUDE_CONFIG_DIR || path.join(os.homedir(), '.claude'), 'teams', `session-${sessionId.slice(0, 8)}`);
  try {
    if (fs.existsSync(team)) fs.renameSync(team, `${team}.old-${Date.now()}`);
  } catch {}
  const { names, why } = toSpawn(state.dir, sessionId, env);
  return { task: state.task, names, why, requests: names.map((name) => spawnRequest(state, name)).join('\n') };
}

// A takeover the user declined: the session gives the lead role back. Only where nothing was taken over:
// it has no teammate, and another session leads the task.
function leave(sessionId, env) {
  const state = readState(sessionId, env);
  if (!state || state.role !== 'lead' || state.mode !== 'team') return { refuse: 'this session does not hold the lead role on a team task' };
  const mine = teamMembers(sessionId, env).filter((name) => nameRole(name));
  if (mine.length) return { refuse: `${mine.join(' and ')} ${mine.length > 1 ? 'are' : 'is'} on this session's team: it leads the task` };
  if (!otherLeads(state.dir, sessionId, env).length) return { refuse: 'no other session leads this task: this session is its only lead' };
  try {
    fs.rmSync(statePath(sessionId, env));
  } catch (e) {
    return { refuse: `the role record could not be removed (${e.code || 'error'})` };
  }
  return { task: state.task };
}

// The other session that leads this task folder and is running now, if any: its id.
function busyLead(dir, sessionId, env) {
  const live = runningIds(env);
  return (otherLeads(dir, sessionId, env).find((o) => live.has(o.id)) || {}).id;
}

// What the command means in this session: { task, dir } when the role is to be taken
// (role-hook.js stores it and appends block()), otherwise { note } and nothing is stored.
function resolve(cwd, argText, sessionId, held, env) {
  const arg = String(argText || '').trim();
  const named = TASK_RE.test(arg) ? arg : '<task>';
  if (env.CLAUDE_CODE_EXPERIMENTAL_AGENT_TEAMS !== '1') {
    return {
      note:
        `CREW CONTINUE is not available: agent teams are switched off in this session ` +
        `(CLAUDE_CODE_EXPERIMENTAL_AGENT_TEAMS is not 1), and this command brings a task back as a team. Nothing was ` +
        `stored. Take no role and do not use ordinary subagents instead. Tell the user the two ways on: type ` +
        `/crew:doctor, which sets up what a team needs after they confirm, start Claude Code again and type the ` +
        `command again; or reopen each role in its own terminal with claude --resume ${named}-lead, ` +
        `claude --resume ${named}-engineer and claude --resume ${named}-qa.\n${listing(tasksOf(cwd, env))}`,
    };
  }
  if (held && held.role === 'lead' && held.mode === 'team') {
    if (arg && arg !== held.task) {
      return {
        note:
          `CREW CONTINUE: this session already holds the lead role on task ${held.task}, as the lead of ` +
          `a team. One session holds one task. Do nothing here for "${arg.slice(0, 80)}". Tell the user to open a ` +
          `new terminal in the repo and type /crew:continue there.`,
      };
    }
    if (!fs.existsSync(held.dir)) {
      return { note: `CREW CONTINUE: the folder of task ${held.task} is gone (${held.dir}), so there is nothing to continue. Spawn nobody and create nothing. Tell the user.` };
    }
    return { task: held.task, dir: held.dir };
  }
  if (held) {
    return {
      note:
        `CREW CONTINUE: this session holds the ${held.role} role on task ${held.task}, in the three-terminal way. ` +
        `This command makes a session that holds no role the lead of a team. Take no new role, spawn nobody and ` +
        `change nothing. Tell the user to open a new terminal in the repo and type /crew:continue ${held.task} ` +
        `there, after closing the task's other terminals; or to carry on in three terminals as before.`,
    };
  }
  const tasks = tasksOf(cwd, env);
  const none = 'Take no role, spawn nobody and create nothing.';
  const take = ({ task, dir }) => {
    const why = require('./handover.js').notHere('claude', dir, cwd);
    return why ? { note: `CREW CONTINUE: ${why} ${none} Tell the user.` } : { task, dir };
  };
  if (arg) {
    const found = TASK_RE.test(arg) && tasks.find((t) => t.task === arg);
    if (found && found.teleported) return { note: teleportedNote(found.task, found.dir) };
    if (found) {
      // A lead that is running is never asked about: nothing is stored, so there is nothing to give back.
      const busy = busyLead(found.dir, sessionId, env);
      if (busy) {
        return {
          note:
            `CREW CONTINUE: task ${found.task} is led by another session that is running now, ${busy}. Two crews on ` +
            `one task would write over each other. Nothing was stored. ${none} Tell the user: the task continues in ` +
            `that session's terminal; to move it here they close that terminal and its engineer and QA panes first ` +
            `and then type /crew:continue ${found.task} here again.`,
        };
      }
      return take(found);
    }
    return {
      note:
        `CREW CONTINUE: no task named "${arg.slice(0, 80)}" is stored for this repo. ${none} ` +
        (TASK_RE.test(arg) && fs.existsSync(path.join(repoRoot(cwd), '.crew-codex', arg)) ? `Tell the user: Codex has a task of that name; /crew:migrate ${arg} takes it over from there. ` : '') +
        `Show the user this ` +
        `list; a new task is started with /crew <task>, a stored one continued with /crew:continue <task>, and ` +
          `one that ran without crew is taken over with /crew:onboard <task>.\n${listing(tasks)}`,
    };
  }
  // A task QA passed is still waiting until its lead closes it (done.md).
  const pending = tasks.filter((t) => !t.closed && !t.teleported);
  if (pending.length === 1) {
    // No name was typed, so the task is a guess: never one that another session is working on. The team file
    // counts here too; it can outlive its lead, and a wrong yes costs the user one typed task name.
    const live = runningIds(env);
    const busy = otherLeads(pending[0].dir, sessionId, env).find((o) => live.has(o.id) || o.team.length);
    if (busy) {
      const runs = live.has(busy.id);
      return {
        note:
          `CREW CONTINUE: the one unfinished task of this repo, ${pending[0].task}, is led by another session, ` +
          `${busy.id} (${runs ? 'running now' : `its team lists ${busy.team.join(' and ')}`}). ` +
          `Nothing was stored. ${none} Tell the user: ` +
          (runs
            ? `that task continues in that session's terminal; to move it here they close that terminal and its ` +
              `engineer and QA panes first and then type /crew:continue ${pending[0].task} here. `
            : `that session may still be open, with its engineer and QA panes. If that session is closed, they type ` +
              `/crew:continue ${pending[0].task} here: with the name, the command takes the task and asks first. `) +
          `If they meant another task, show them this list: a task that ` +
          `ran without crew is not in it and is taken over with /crew:onboard <task>.\n${listing(tasks)}`,
      };
    }
    return take(pending[0]);
  }
  if (!tasks.length) return { note: `CREW CONTINUE: no crew tasks are stored for this repo. ${none} A task is started with /crew <task>.` };
  if (!pending.length) {
    return {
      note:
        `CREW CONTINUE: no task of this repo is waiting here: each is closed or teleported to another host. ${none} Show the user this list; ` +
        `one of them is taken up again with /crew:continue <task>, and removed with /crew:cleanup <task>.\n${listing(tasks)}`,
    };
  }
  return {
    note:
      `CREW CONTINUE: ${pending.length} tasks of this repo are not finished, and one session works one task. ${none} ` +
      `Show the user this list, ask which task they mean, and tell them to type /crew:continue <task>. Each ` +
      `further task needs its own terminal.\n${listing(tasks)}`,
  };
}

module.exports = { uncleaned, areaLineRefusal, areaOwed, markRefusal, ownerOf, partKeys, finishRefusal, closeLeft, closeRefusal, closeWhy, some, STORAGE_SINCE, otherLeads, teleportedNote, listing, stage, read, verdict, built, tasksOf, resolve, block, othersAsk, toSpawn, running, runningIds, runningOf, lostLine, sessionRecord, sessionProcs, ancestors, takeover, leave, busyLead };

// node continue.js leave <session id>: run by a lead whose takeover the user declined (the ASK FIRST line gives it).
if (require.main === module) {
  const [cmd, id, pid] = process.argv.slice(2);
  // node continue.js takeover <session id> <pid>: run once by a lead whose session is open twice (the TWIN note gives it).
  const done =
    cmd === 'leave'
      ? leave(id, process.env)
      : cmd === 'takeover'
      ? takeover(id, pid, process.env)
      : { refuse: 'the commands are: leave <session id>, takeover <session id> <pid>' };
  console.log(
    done.refuse
      ? `Nothing was changed: ${done.refuse}.`
      : cmd === 'leave'
      ? `This session no longer holds task ${done.task}. It holds no crew task now and can take one. Its name may still say ${done.task}-lead: the user changes that with /rename.`
      : `Stopped process ${pid} and its teammates. This process leads task ${done.task} now. ` +
        (done.names.length
          ? `Spawn each of these once with the Agent tool, unchanged:\n${done.requests}`
          : `Spawn nobody now: ${done.why || 'every role is on the team'}.`)
  );
  process.exit(done.refuse ? 1 : 0);
}
