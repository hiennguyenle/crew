// The lead's alignment pages. The lead shows them with the page server of the superpowers brainstorming skill, run
// with the task folder as its project folder: a page is an html file in <task folder>/.superpowers/brainstorm/<id>/content/.
// What the plugin holds back is decided by the files alone: a lead writes them with any tool, the shell included.
const fs = require('node:fs');
const path = require('node:path');

// The folders of the page server's sessions in a task folder; none where there is nothing to read.
function sessionsIn(dir) {
  const root = path.join(dir, '.superpowers', 'brainstorm');
  try {
    return fs
      .readdirSync(root, { withFileTypes: true })
      .filter((e) => e.isDirectory())
      .map((e) => path.join(root, e.name));
  } catch {
    return [];
  }
}
const changed = (file) => {
  try {
    return fs.statSync(file).mtimeMs;
  } catch {
    return 0;
  }
};

// The page files of a task folder, oldest first.
function pagesIn(dir) {
  const files = sessionsIn(dir).flatMap((session) => {
    try {
      return fs
        .readdirSync(path.join(session, 'content'))
        .filter((f) => f.endsWith('.html'))
        .map((f) => path.join(session, 'content', f));
    } catch {
      return [];
    }
  });
  return files.sort((a, b) => changed(a) - changed(b) || a.localeCompare(b));
}

// Where a task says, in one line, why it has no page.
const noPageFile = (dir) => path.join(dir, 'idle', 'no-page');

// A page was shown for the task, or the task says why there is none. An empty no-page file says nothing.
function shown(dir) {
  if (pagesIn(dir).length) return true;
  try {
    return /\S/.test(fs.readFileSync(noPageFile(dir), 'utf8'));
  } catch {
    return false;
  }
}

// A lead in plan mode can run nothing and write only its plan file, so it can neither show a page nor say why not:
// the plugin says it for the lead. A reason that is there already stays.
function markPlanMode(dir) {
  if (shown(dir)) return;
  try {
    fs.writeFileSync(require('./role-hook.js').idleFile(dir, 'no-page'), 'plan mode: Claude Code lets a lead in plan mode run nothing, so no page could be shown\n');
  } catch {}
}

// A page is still owed for the task: none was shown, no reason is given, and the lead did not say that the skill,
// and with it the page server, is missing in its session.
const owed = (dir) => !shown(dir) && !fs.existsSync(path.join(dir, 'idle', 'no-brainstorming-skill'));

module.exports = { pagesIn, noPageFile, shown, owed, markPlanMode };
