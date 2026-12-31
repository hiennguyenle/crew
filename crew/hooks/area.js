// The work area of a task: where its workspaces, build folders and scratch lie, and which of them the task's texts
// say may stay (2.3.0). It is tmp/ in the task folder, or the folder that a line "Work area: <full path>" in plan.md
// names and that carries the task's mark. Each role's part is one folder in it.
//
// A hook has seconds: a folder is listed one level deep, at most CAP entries, and nothing is measured.
// This file requires nothing of the plugin, so every other file can require it.

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const MARK = '.crew-task';
const CAP = 500;
const MORE = `more than ${CAP} entries`;

const text = (file) => {
  try {
    return fs.readFileSync(file, 'utf8');
  } catch {
    return null;
  }
};
const real = (p) => {
  try {
    return fs.realpathSync(p);
  } catch {
    return p;
  }
};
// `b` is `a` or lies in it. By the parts of the path: /w/a-ws2 is not inside /w/a-ws.
const within = (a, b) => {
  const rel = path.relative(a, b);
  return rel === '' || (rel !== '..' && !rel.startsWith(`..${path.sep}`) && !path.isAbsolute(rel));
};
// An entry's own name is kept as it is: an entry that is a link is itself the entry, not what it points at.
const place = (p) => path.join(real(path.dirname(p)), path.basename(p));
// Whether a file lies in a git checkout below `root`: a folder between the two holds .git (a folder in a clone, a file
// in a git worktree). The root itself is not looked at, and nothing above it: a task folder inside a repo is no
// checkout by that. The file need not be there yet: its first folder that is on the drive is resolved.
const checkout = (root, file) => {
  const top = real(root);
  let dir = path.dirname(path.resolve(file));
  while (!fs.existsSync(dir) && dir !== path.dirname(dir)) dir = path.dirname(dir);
  for (dir = real(dir); within(top, dir) && dir !== top; dir = path.dirname(dir)) if (fs.existsSync(path.join(dir, '.git'))) return true;
  return false;
};
const first = (t) => t.split('\n')[0].trim();

// The path of the plan's "Work area:" line, as written; null without one.
// How lineRefusal starts when the folder is another task's: the texts then send the lead to another folder.
const TAKEN = 'that folder carries the mark of another task';
// The blanks at a line's end are cut here and not by the pattern that reads the line: a pattern that also trims takes
// time with the square of a long run of blanks, and a plan can come with a cloned repo.
const cut = (s) => {
  let end = s.length;
  while (end && (s[end - 1] === ' ' || s[end - 1] === '\t')) end -= 1;
  return s.slice(0, end);
};
function areaLine(plan) {
  const m = /^Work area:[ \t]*(\S.*)$/m.exec(plan || '');
  return m ? cut(m[1]) : null;
}

// Why a plan with this text is refused for its "Work area:" line; '' when the line is in order or not there.
function lineRefusal(dir, plan) {
  const line = areaLine(plan);
  if (line === null) return '';
  const task = path.basename(dir);
  if (!path.isAbsolute(line)) return `"${line}" is not a full path`;
  if (path.basename(line) !== task) return `its last part is not the task's name, ${task}`;
  if (within(real(dir), place(line))) return 'it must lie outside the task folder (inside it the work area is tmp/, and needs no line)';
  // Never a folder whose removal would take more than the task's builds: /crew:cleanup removes a marked work area whole.
  const repo = first(text(path.join(path.dirname(dir), 'repo.txt')) || '');
  const holds = (p) => within(place(line), real(p));
  const more = holds(dir)
    ? 'it holds the task folder'
    : repo && holds(repo)
      ? `it is or holds the task's repo (${repo.slice(0, 200)})`
      : holds(os.homedir())
        ? 'it is or holds the home folder'
        : fs.existsSync(path.join(line, '.git'))
          ? 'it is a git checkout (it holds .git)'
          : '';
  if (more) return `${more}, and a work area is a folder of its own that holds only what the task builds`;
  // A mark that names no folder (empty, a word) is nobody's: only a full path that is not this task folder is another task's.
  const mark = text(path.join(line, MARK));
  if (mark !== null && path.isAbsolute(first(mark)) && !owns(dir, mark)) return `${TAKEN} (${first(mark).slice(0, 200)})`;
  return '';
}
// A mark with this text makes its folder this task's: its first line is the task folder's full path.
const owns = (dir, mark) => typeof mark === 'string' && path.isAbsolute(first(mark)) && real(first(mark)) === real(dir);

// { path, external, marked }. A folder outside the task folder is the task's only with its mark; a line that would be
// refused gives no mark, so nothing falls back to tmp/ in silence.
function area(dir) {
  const plan = text(path.join(dir, 'plan.md'));
  const line = areaLine(plan);
  if (line === null) return { path: path.join(dir, 'tmp'), external: false, marked: true };
  if (lineRefusal(dir, plan)) return { path: line, external: true, marked: false };
  const at = path.resolve(line);
  const mark = text(path.join(at, MARK));
  return { path: at, external: true, marked: owns(dir, mark) };
}

// What a folder holds, one level deep: sorted names without the mark, uncut. The file a Mac's file browser leaves in
// every folder it shows is nothing: it would reopen a closed task.
function held(folder) {
  try {
    return fs.readdirSync(folder).filter((name) => name !== MARK && name !== '.DS_Store').sort();
  } catch {
    return [];
  }
}
// The same for a check in a hook: cut at CAP.
function entries(folder) {
  const names = held(folder);
  return { names: names.slice(0, CAP), more: names.length > CAP };
}

// The entries a clean-up record keeps. A line names its entry only with a size, a reason and an "until":
//   - `<name>`: <size>; <why>; until <when>
// Read as a role writes it: a folder's name may end in "/", and the reason may hold a ";" (a list of what is only there).
const keptPart = (record) => {
  const head = /^## Kept[ \t]*$/m.exec(record || '');
  if (!head) return '';
  const rest = record.slice(head.index + head[0].length);
  const end = rest.search(/^## /m);
  return end < 0 ? rest : rest.slice(0, end);
};
function kept(record) {
  const names = new Set();
  for (const [, name] of keptPart(record).matchAll(/^[-*] `([^`\n]+?)\/?`:[ \t]*[^;\n]+;[ \t]*\S[^\n]*?;[ \t]*until \S/gim)) names.add(name);
  return names;
}
// The entries that have a line under "## Kept" which is not in that form: the refusal says so, not "does not name".
function halfKept(record) {
  const full = kept(record);
  return [...new Set([...keptPart(record).matchAll(/^[-*] `([^`\n]+?)\/?`/gm)].map((m) => m[1]))].filter((name) => !full.has(name)).sort();
}

// The paths of the plan's "Keep: <full path>; <size>; <why>" lines that are the work area or lie in it. A line in
// prose, or one for a path elsewhere, covers nothing here.
function keeps(dir, plan = text(path.join(dir, 'plan.md'))) {
  const at = real(area(dir).path);
  const out = [];
  for (const [, raw] of (plan || '').matchAll(/^(?:[-*][ \t]+)?Keep:([^;\n]*);[^;\n]+;[ \t]*\S/gm)) {
    // The path, without the blanks and the backticks around it.
    const p = cut(raw.replace(/^[ \t]*`?/, '')).replace(/`$/, '');
    if (!p.includes('`') && path.isAbsolute(p) && within(at, place(p))) out.push(place(p));
  }
  return out;
}

// A Keep path covers an entry when it is the entry, lies in it, or is above it.
const covered = (p, keepPaths) => keepPaths.some((k) => within(k, p) || within(p, k));

// The names in a role's part (its folders `keys`) that neither its record keeps nor a Keep line covers.
// A folder that is not the task's is never read.
function unnamed(dir, keys, record) {
  const a = area(dir);
  if (!a.marked) return [];
  const at = real(a.path);
  const named = kept(record);
  const keep = keeps(dir);
  const out = new Set();
  for (const key of keys) {
    const { names, more } = entries(path.join(at, key));
    // A listing that was cut proves nothing: the part is not clean.
    if (more) return [MORE];
    for (const name of names) if (!named.has(name) && !covered(path.join(at, key, name), keep)) out.add(name);
  }
  return [...out].sort();
}

const isDir = (p) => {
  try {
    return fs.statSync(p).isDirectory();
  } catch {
    return false;
  }
};

// Every entry of the work area: directly in it, or directly in one of its parts. A part that holds nothing is no
// entry. `more` marks a folder whose listing was cut.
function all(dir, partNames) {
  const a = area(dir);
  if (!a.marked) return [];
  const at = real(a.path);
  const out = [];
  const top = entries(at);
  if (top.more) out.push({ path: at, more: true });
  for (const name of top.names) {
    const p = path.join(at, name);
    if (!(partNames.includes(name) && isDir(p))) {
      out.push({ path: p });
      continue;
    }
    const inner = entries(p);
    if (inner.more) out.push({ path: p, more: true });
    for (const n of inner.names) out.push({ path: path.join(p, n) });
  }
  return out;
}

// For the close: the full paths of those entries that no Keep line covers. A cut listing reads "<folder>: more than ...".
function uncovered(dir, partNames) {
  const keep = keeps(dir);
  return all(dir, partNames)
    .filter((e) => !covered(e.path, keep))
    .map((e) => (e.more ? `${e.path}: ${MORE}` : e.path))
    .sort();
}
const holds = (dir, partNames) => all(dir, partNames).length > 0;
// The parts of a path below the work area: ['engineer', 'ws'] for <work area>/engineer/ws.
const under = (dir, p) => path.relative(real(area(dir).path), p).split(path.sep);

// done.md says what is left on the drive, as the lead measured it: "On the drive: <size> in <work area>".
const measured = (done) => /^On the drive:[ \t]*\S.*? in \/\S/m.test(done || '');

// The lines that report work as finished, as the stage reads them (continue.js): an engineer's "done" headings, QA's
// passes, and for a QA that writes no report its "Tests written" (for a plan change: "Change <n> tests written").
const lines = (t, re) => new Set([...(t || '').matchAll(re)].map((m) => m[1]));
const added = (before, after, re) => [...lines(after, re)].some((line) => !lines(before, re).has(line));
const passed = (t) => /^Verdict: pass$/.test(first(t || ''));
function finishes(base, before, after) {
  if (/^impl-checklist(-[a-z0-9-]+)?\.md$/.test(base)) return added(before, after, /^## (Implementation done[ \t]*$|Change \d+ done\b)/gm);
  if (base === 'qa-report.md') return (passed(after) && !passed(before)) || added(before, after, /^(Change \d+: pass)[ \t]*$/gm);
  if (/^test-checklist-[a-z0-9-]+\.md$/.test(base)) return added(before, after, /^## (Tests written|Change \d+ tests written)[ \t]*$/gm);
  return false;
}

module.exports = { MARK, CAP, MORE, TAKEN, within, checkout, owns, areaLine, lineRefusal, area, held, entries, kept, halfKept, keeps, covered, unnamed, all, uncovered, holds, under, measured, finishes };
