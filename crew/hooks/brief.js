#!/usr/bin/env node
// What one role needs to know of a task, on one page of at most CAP characters, so that no agent reads the task folder.
// A task that runs for weeks holds megabytes of text; a session holds a fraction of that. The page has the open work in
// full and every finished change as one line with its line numbers. The files stay as they are, and stay the truth.
//
// The page is <task folder>/idle/brief-<engineer|qa|lead|name>.md. The hook builds it again at the moment an agent opens
// it (role-hook.js), so it is never out of date. Where no hook sees the reading (Codex):
//   node brief.js <task folder> <name>     prints it

const fs = require('node:fs');
const path = require('node:path');

// About 8,000 to 15,000 tokens: one Read shows all of it.
const CAP = 30_000;
// A task file above this is read by its lines, never whole.
const BIG = 50_000;
const LINES = 500;

const read = (dir, name) => {
  try {
    return fs.readFileSync(path.join(dir, name), 'utf8');
  } catch {
    return '';
  }
};
const kb = (n) => (n < 1_000_000 ? `${Math.ceil(n / 1000)} KB` : `${(n / 1_000_000).toFixed(1)} MB`);
const at = (s) => `${s.file} ${s.from}-${s.to}`;

// The start of a section within max characters, and where the rest is. Pasted output (a ``` block) shows its first and
// last lines only, and an endless line its start.
function cut(s, max) {
  const lines = s.body.replace(/\s+$/, '').split('\n');
  const first = s.from + (s.heading ? 1 : 0);
  const out = [];
  let left = max;
  const put = (text) => {
    left -= text.length + 1;
    return left >= 0 && out.push(text);
  };
  for (let i = 0; i < lines.length; i++) {
    const end = /^\s*```/.test(lines[i]) ? lines.findIndex((l, k) => k > i && /^\s*```\s*$/.test(l)) : -1;
    const skip = end - i > 12;
    const text = lines[i].length > 600 ? `${lines[i].slice(0, 600)} [... line of ${kb(lines[i].length)}]` : lines[i];
    if (!put(text)) return [...out, `[... more: ${s.file} ${first + i}-${s.to}]`].join('\n').trim();
    if (!skip) continue;
    // The block goes on after its first two lines, with its last four.
    put(`${lines[i + 1].slice(0, 200)}\n[... output: ${s.file} ${first + i + 2}-${first + end - 4}]`);
    i = end - 4;
  }
  return out.join('\n').trim();
}
const show = (s, max) => `### ${at(s)}${s.heading ? ` · ${s.heading.slice(0, 160)}` : ''}\n${cut(s, max)}`;

// Sections within max characters: the short ones whole, the long ones share what is left.
function fit(items, max) {
  const out = items.map((s) => show(s, max));
  let left = max;
  const byLength = out.map((_, i) => i).sort((a, b) => out[a].length - out[b].length);
  byLength.forEach((i, k) => {
    const share = Math.floor(left / (out.length - k));
    if (out[i].length > share) out[i] = show(items[i], Math.max(0, share - 200));
    left -= out[i].length + 2;
  });
  return out.join('\n\n');
}

// Files of a folder that is never read: how many, how large.
function weigh(dir) {
  let files = 0;
  let size = 0;
  const walk = (d) => {
    let list = [];
    try {
      list = fs.readdirSync(d, { withFileTypes: true });
    } catch {}
    for (const e of list) {
      if (files >= 5000) return;
      if (e.isDirectory()) walk(path.join(d, e.name));
      else if (e.isFile()) {
        files++;
        size += fs.statSync(path.join(d, e.name)).size;
      }
    }
  };
  walk(dir);
  return files ? `${files}${files >= 5000 ? ' or more' : ''} files, ${kb(size)}` : '';
}

const openQuestions = (file, text) => {
  const all = [];
  const { sections } = require('./report.js');
  for (const s of sections(text)) {
    const n = (/^Question (\d+)/.exec(s.heading) || [])[1];
    if (n && !new RegExp(`^Answer ${n}\\b`, 'm').test(text)) all.push({ file, ...s });
  }
  return all;
};

// The one place that holds the limit, whatever the files look like.
function build(dir, who) {
  const text = page(dir, who);
  return text.length <= CAP ? text : `${text.slice(0, CAP - 100)}\n[... the page is full]`;
}

// The parts of the rules that are read on demand (crew/rules/) and that this task needs, by its state: a role that is
// spawned, restored or brought back by /crew:continue never saw the note of the moment, and learns the files here.
function applies(dir, who) {
  const { staffed } = require('./role-hook.js');
  let names = [];
  try {
    names = fs.readdirSync(dir);
  } catch {}
  return [
    // No plan yet: the lead is working the task out with the user.
    who === 'lead' && !names.includes('plan.md') && 'requirements',
    require('./pause.js').pausedIn(dir) && 'pause',
    names.some((f) => /^before-crew-.+\.md$/.test(f) || f === 'handover.md') && 'onboard',
    // The plan names a teammate beyond the first pair. Parts of the first pair alone name nobody else.
    staffed(dir).length > 2 && 'more-roles',
    names.includes('sessions.md') && 'three-terminals',
  ].filter(Boolean);
}

function page(dir, who) {
  const { sections, place, taskFiles } = require('./report.js');
  const { stage } = require('./continue.js');
  const { fileKey, nameRole, TEAM_NAME, rulesFile } = require('./role-hook.js');
  const role = who === 'lead' ? 'lead' : nameRole(who) || who;
  const key = role === 'lead' ? 'lead' : fileKey(who) || who;
  const name = key === role ? TEAM_NAME[role] || role : who;
  const st = stage(dir);
  const plan = sections(read(dir, 'plan.md')).map((s) => ({ file: 'plan.md', ...s }));
  const files = taskFiles(dir);
  const head = [
    `# Brief for ${key} on task ${path.basename(dir)}`,
    `The plugin builds this page anew each time you open it, so open it again after a notice, a restart or a compaction. It stands in for the task folder ${dir}: do not read the folder.`,
    `- More of something: "plan.md 210-240" is a file and its lines. Read it with offset 210 and limit 31.`,
    `- You do not know where: Grep *.md in the task folder for a few words, with a head_limit of 20.`,
    `- A finished change is history: read it only when your step touches the same code.`,
    `- evidence/ and tmp/ are logs and captures: open only a file that a report names, with Grep or its last lines.`,
  ];
  // A teammate whose own checklist is on file joins work in hand (2.2.0): the host may have gone down in the middle of a step.
  const ownList = role === 'lead' ? '' : `${role === 'qa' ? 'test' : 'impl'}-checklist${key === role ? '' : `-${who}`}.md`;
  if (ownList && read(dir, ownList).trim()) {
    head.push('- Work may be in hand: the last session can have been cut off. Before your first open step, look at what is already on disk for it (git status), and keep what is there and right.');
  }
  const needs = applies(dir, who);
  if (needs.length) head.push(`Rules this task needs beyond RULES.md, each read once and again after a compaction: ${needs.map(rulesFile).join(', ')}`);

  // A young task fits as it is.
  if (!read(dir, 'plan.md').trim()) head.push('There is no plan.md yet: the task is being planned.');
  const whole = [{ name: 'plan.md', text: read(dir, 'plan.md') }, ...files].filter((f) => f.text.trim());
  if (whole.reduce((n, f) => n + f.text.length + 60, head.join('\n').length + 1000) <= CAP) {
    return [head.join('\n'), 'All files of the task, in full:', ...whole.map((f) => `=== ${f.name}\n${f.text.trim()}`), outside(dir)].filter(Boolean).join('\n\n');
  }

  const numbers = plan.map((s) => /^Change (\d+)\b/.exec(s.heading)).filter(Boolean).map((m) => Number(m[1]));
  const { byChange, other } = place(files, numbers);
  const planOf = (kind, n) => plan.find((s) => new RegExp(`^${kind} ${n}\\b`).test(s.heading));
  const mine = (c) => role === 'lead' || (role === 'engineer' ? c.engineer === name : true);
  const open = st.changes.filter(mine);
  // Of an open change: what is wanted, then the last word of each file on it, the newest three sections.
  const work = open.map((c) => {
    const placed = byChange.get(c.n) || [];
    const newest = [...new Set(placed.map((s) => s.file))].flatMap((f) => placed.filter((s) => s.file === f).slice(-3));
    return { title: `Change ${c.n} (${c.engineer}): ${c.state}`, items: [planOf('Change', c.n), ...newest].filter(Boolean) };
  });
  const list = (n) => (fileKey(n) === nameRole(n) ? `${nameRole(n) === 'qa' ? 'test' : 'impl'}-checklist.md` : `${nameRole(n) === 'qa' ? 'test' : 'impl'}-checklist-${n}.md`);
  // The first build, until it is built and QA ran it; a failed run is a change's once there are changes.
  if (st.result === null || st.engineers.some((e) => e.owns && !(e.list && e.list.done)) || (st.result !== 'pass' && !st.changes.length)) {
    const parts = st.parts.filter((p) => role === 'lead' || (role === 'engineer' ? p.engineer === name : p.qa === name));
    const lists = role === 'lead' ? other.filter((s) => /-checklist/.test(s.file)) : other.filter((s) => s.file === list(name));
    const steps = [...new Set(lists.map((s) => s.file))].flatMap((f) => {
      const own = lists.filter((s) => s.file === f);
      return own.length > 3 ? [own[0], ...own.slice(-2)] : own;
    });
    work.unshift({ title: 'The first build', items: [...parts.map((p) => planOf('Part', p.n)), ...steps].filter(Boolean) });
  }
  let room = 14_000;
  const shown = work.slice(0, 40).map((w, i) => {
    const share = Math.max(1500, Math.floor(room / (work.length - i)));
    const text = room >= 1500 ? `## ${w.title}\n${fit(w.items, Math.min(share, room))}` : `## ${w.title}\n${w.items.map(at).join(', ').slice(0, 200)}`;
    room -= text.length;
    return text;
  });
  if (work.length > 40) shown.push(`${work.length - 40} more open: Grep "^## Change" in plan.md`);

  const questions = files.filter((f) => f.name.startsWith('questions-')).flatMap((f) => openQuestions(f.name, f.text)).filter((s) => role === 'lead' || s.file === `questions-${key}.md`);
  const first = plan.findIndex((s) => /^(Part|Change) \d+\b/.test(s.heading));
  const design = first < 0 ? plan : plan.slice(0, first);
  const report = sections(read(dir, 'qa-report.md')).map((s) => ({ file: 'qa-report.md', ...s }));
  const own = [`standup-${key}.md`, ...(role === 'lead' ? ['handover.md'] : [`before-crew-${key}.md`])].flatMap((f) => (read(dir, f).trim() ? [{ file: f, heading: '', body: read(dir, f), from: 1, to: read(dir, f).split('\n').length }] : []));

  // Finished changes, the newest first: one line each.
  const ranges = (items) => {
    const by = new Map();
    for (const s of items) {
      const l = by.get(s.file) || by.set(s.file, []).get(s.file);
      const last = l[l.length - 1];
      if (last && s.from <= last[1] + 1) last[1] = s.to;
      else l.push([s.from, s.to]);
    }
    return [...by].map(([f, l]) => `${f} ${l.slice(-3).map((r) => r.join('-')).join(', ')}`).join(' · ');
  };
  const { titleOf } = require('./report.js');
  const past = numbers.filter((n) => !st.changes.some((c) => c.n === n)).reverse();
  const lines = past.map((n) => {
    const s = planOf('Change', n);
    return `- ${n} ${titleOf(s.heading.replace(/^Change \d+/, ''), s.body).slice(0, 70)}: ${ranges([s, ...(byChange.get(n) || [])])}`;
  });

  const blocks = [
    head.join('\n'),
    `## Where it stands\n${st.text.slice(0, 1200)}\n${require('./goal.js').progress(dir).slice(0, 2500)}`,
    questions.length ? `## Questions without an answer\n${fit(questions.slice(-6), 3000)}` : '',
    shown.length ? `# ${role === 'lead' ? 'Open work' : 'Your open work'}\n${shown.join('\n\n')}` : '',
    report.length ? `# QA's last report\n${fit([report[0], ...(report.length > 1 ? [report[report.length - 1]] : [])], 2500)}` : '',
    own.length ? `# Left for you\n${fit(own, 3000)}` : '',
    `# The plan\n${fit(design.slice(0, 12), 5000)}`,
    `# Files\n${whole.map((f) => `- ${f.name}: ${kb(Buffer.byteLength(f.text))}, ${f.text.split('\n').length} lines`).slice(0, 40).join('\n')}\n${outside(dir)}`,
  ].filter(Boolean);
  let text = blocks.join('\n\n');
  // What moves comes first: after a notice nobody needs the plan and the old changes again.
  const moves = text.slice(0, text.indexOf('\n# The plan\n')).split('\n').length + 1;
  text = text.replace('\n', `\n- After a notice, read lines 1-${moves} only (limit ${moves}): the rest of this page hardly changes.\n`);
  if (lines.length) {
    text += '\n\n# Finished changes, newest first';
    let i = 0;
    while (i < lines.length && text.length + lines[i].length < CAP - 200) text += `\n${lines[i++]}`;
    if (i < lines.length) text += `\n${lines.length - i} older ones: Grep "^## Change" in plan.md`;
  }
  return text;
}

// What the folder holds besides its .md files: logs, captures, folders of an agent's own. Sizes only.
function outside(dir) {
  const rest = fs.readdirSync(dir, { withFileTypes: true }).filter((e) => e.name !== 'idle' && !e.name.startsWith('.') && (e.isDirectory() || (e.isFile() && !e.name.endsWith('.md'))));
  const lines = rest.slice(0, 20).map((e) => (e.isDirectory() ? `- ${e.name}/: ${weigh(path.join(dir, e.name)) || 'empty'}, not to be read through` : `- ${e.name}: ${kb(fs.statSync(path.join(dir, e.name)).size)}`));
  return [...lines, ...(rest.length > 20 ? [`- ${rest.length - 20} more: ls`] : [])].join('\n');
}

const fileOf = (dir, who) => {
  const { fileKey } = require('./role-hook.js');
  return path.join(dir, 'idle', `brief-${who === 'lead' ? who : fileKey(who) || who}.md`);
};
// Also made when a role is given out, so that there is a file to open.
function write(dir, who) {
  const file = fileOf(dir, who);
  try {
    if (fs.existsSync(dir)) fs.writeFileSync(require('./role-hook.js').idleFile(dir, path.basename(file)), build(dir, who));
  } catch {}
  return file;
}

// The roles of a task, by the names of their briefs.
const readers = (dir) => ['lead', ...require('./role-hook.js').staffed(dir)];
// A role without a brief goes by the rules of an older version, which had it read everything (/crew:doctor).
const without = (dir, names) => names.filter((who) => !fs.existsSync(fileOf(dir, who)));
// What the notes of a task weigh, and what each role reads of them.
const sizes = (dir) =>
  `Notes: ${weigh(dir)} in the task folder. Each role reads its brief instead of them: ` +
  `${readers(dir).map((who) => `${who} ${kb(Buffer.byteLength(build(dir, who)))}`).join(', ')}. The files stay as they are.`;

// An agent opens a file of a task folder: its brief is built now, and a large file is not read whole. Returns why not, or ''.
function onRead(call, crew, named = true) {
  const file = path.resolve(String(call.file_path || ''));
  // A brief is opened: it is built now.
  const [, task, who] = /^(.*\/\.crew\/.+)\/idle\/brief-((?:lead|engineer|qa)(?:-[a-z0-9]+)?)\.md$/.exec(file) || [];
  if (who) write(task, who);
  if (who || !crew) return '';
  // The task folder: the outermost one with a plan below a .crew (<repo>/.crew/<task>, or the old home's .crew/<repo>/<task>).
  let dir = '';
  for (let d = path.dirname(file); /\/\.crew\//.test(d); d = path.dirname(d)) if (fs.existsSync(path.join(d, 'plan.md'))) dir = d;
  if (!dir) return '';
  const rest = path.relative(dir, file);
  if (/\.(png|jpe?g|gif|webp|pdf|ipynb)$/i.test(rest) || (call.limit && Number(call.limit) <= LINES)) return '';
  const { size } = fs.statSync(file);
  if (size <= BIG) return '';
  return (
    `${path.basename(file)} holds ${kb(size)}: it is never read whole. Open your brief, ${fileOf(dir, crew)}${named ? '' : ' (with your own name in it when you are not the first of your role)'}: it has the open work and names the lines of everything else. ` +
    `Then read only those lines, with offset and a limit of at most ${LINES}, or Grep for a few words.`
  );
}

// An agent names a brief in a shell command (cat, sed): that page is built anew as well, in each folder that has it.
function onShell(command, folders) {
  const names = new Set([...String(command).matchAll(/\bbrief-((?:lead|engineer|qa)(?:-[a-z0-9]+)?)\.md\b/g)].map((m) => m[1]));
  if (names.size) for (const dir of folders()) for (const who of names) if (fs.existsSync(path.join(dir, 'idle', `brief-${who}.md`))) write(dir, who);
}

module.exports = { build, write, readers, without, sizes, onRead, onShell, CAP, BIG };

if (require.main === module) {
  const [dir, name] = process.argv.slice(2);
  // Codex's own name of a worker (engineer_alex, engineer_alex_2) is that seat too.
  const who = String(name).replace(/^(engineer|qa)_([a-z0-9]+)(_\d+)?$/, '$1-$2');
  if (!dir || !/^(lead|(engineer|qa)(-[a-z0-9]+)?)$/.test(who) || !fs.existsSync(dir)) {
    process.stderr.write('usage: node brief.js <task folder> lead|<teammate name>\n');
    process.exit(1);
  }
  process.stdout.write(`${build(path.resolve(dir), who)}\n`);
}
