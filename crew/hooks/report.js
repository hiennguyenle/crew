// One HTML page for a crew task, laid out per plan change: the plan, then each change with every
// section of the other task files that belongs to it, then what belongs to no change. A snapshot:
// it reads the task's .md files once and writes <task folder>/report.html. Nothing else is written.
//
// usage: node report.js <task folder>
// role-hook.js also takes note() from here, for /crew:report.

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { stage } = require('./continue.js');

const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

// A file's "## " sections. Text before the first heading is a section with no heading.
function sections(text) {
  const out = [];
  const parts = text.split(/^## /m);
  if (parts[0].trim()) out.push({ heading: '', body: parts[0] });
  for (const part of parts.slice(1)) {
    const nl = part.indexOf('\n');
    out.push({ heading: (nl < 0 ? part : part.slice(0, nl)).trim(), body: nl < 0 ? '' : part.slice(nl + 1) });
  }
  return out;
}

// "Change 20", "Changes 4, 8" (the first), else an id like C20.2, C22-0 or F-C22-1.
function changeOf(heading) {
  const named = /\bChanges? (\d+)/.exec(heading) || /\bC(\d+)[.-]\w/.exec(heading);
  return named ? Number(named[1]) : null;
}

// Each section once: under the change its heading names, else the change of the section before it
// in the same file (files are appended in time order), else not tied to a change.
function place(files, numbers) {
  const byChange = new Map(numbers.map((n) => [n, []]));
  const other = [];
  for (const { name, text } of files) {
    let last = null;
    for (const s of sections(text)) {
      const named = changeOf(s.heading);
      const n = named !== null ? (byChange.has(named) ? named : null) : last;
      const item = { file: name, ...s, byPosition: named === null && n !== null };
      if (named !== null) last = n;
      (n === null ? other : byChange.get(n)).push(item);
    }
  }
  return { byChange, other };
}

const inline = (s) =>
  esc(s)
    .replace(/`([^`]+)`/g, '<code>$1</code>')
    .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');

// Enough markdown for the task files: headings, lists, checkboxes, code, bold. Tables stay as text.
function markdown(text) {
  const out = [];
  let list = false;
  let para = [];
  const flush = () => {
    if (para.length) out.push(`<p>${para.map(inline).join(' ')}</p>`);
    para = [];
    if (list) out.push('</ul>');
    list = false;
  };
  const lines = text.split('\n');
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (/^\s*```/.test(line)) {
      flush();
      const code = [];
      while (++i < lines.length && !/^\s*```/.test(lines[i])) code.push(lines[i]);
      out.push(`<pre>${esc(code.join('\n'))}</pre>`);
      continue;
    }
    if (/^\s*\|/.test(line)) {
      flush();
      const rows = [line];
      while (i + 1 < lines.length && /^\s*\|/.test(lines[i + 1])) rows.push(lines[++i]);
      out.push(`<pre class="table">${esc(rows.join('\n'))}</pre>`);
      continue;
    }
    const h = /^(#{1,6})\s+(.*)$/.exec(line);
    if (h) {
      flush();
      const level = Math.min(h[1].length + 2, 6);
      out.push(`<h${level}>${inline(h[2])}</h${level}>`);
      continue;
    }
    const item = /^\s*(?:[-*]|\d+\.)\s+(.*)$/.exec(line);
    if (item) {
      if (para.length) {
        out.push(`<p>${para.map(inline).join(' ')}</p>`);
        para = [];
      }
      if (!list) out.push('<ul>');
      list = true;
      const box = /^\[([ xX])\]\s*(.*)$/.exec(item[1]);
      out.push(
        box
          ? `<li class="box"><input type="checkbox" ${box[1] === ' ' ? '' : 'checked '}disabled> ${inline(box[2])}</li>`
          : `<li>${inline(item[1])}</li>`
      );
      continue;
    }
    if (!line.trim()) {
      flush();
      continue;
    }
    // An indented line under a list item is that item wrapped.
    if (list && /^\s/.test(line) && out[out.length - 1].endsWith('</li>')) {
      out[out.length - 1] = out[out.length - 1].replace(/<\/li>$/, ` ${inline(line.trim())}</li>`);
      continue;
    }
    if (list) flush();
    para.push(line);
  }
  flush();
  return out.join('\n');
}

// plan.md first, then the work files in the order a change goes through, then every other .md.
const ORDER = [/^impl-checklist/, /^test-checklist/, /^qa-report\.md$/, /^questions-/, /^handoff-/];
function taskFiles(dir) {
  const rank = (name) => {
    const i = ORDER.findIndex((re) => re.test(name));
    return i < 0 ? ORDER.length : i;
  };
  return fs
    .readdirSync(dir)
    .filter((name) => name.endsWith('.md') && name !== 'plan.md' && name !== 'sessions.md')
    .sort((a, b) => rank(a) - rank(b) || a.localeCompare(b))
    .map((name) => ({ name, text: fs.readFileSync(path.join(dir, name), 'utf8') }));
}

const fold = (s, extra = '') =>
  `<details${extra}><summary>${esc(s.file)}${s.heading ? ` · ${esc(s.heading)}` : ''}${s.byPosition ? ' <em>(placed by position)</em>' : ''}</summary>\n${markdown(s.body)}\n</details>`;

const CSS = `body{font:15px/1.5 -apple-system,system-ui,sans-serif;max-width:1100px;margin:2em auto;padding:0 1em;color:#222}
h1{margin-bottom:.2em}.meta{color:#666}h2{border-bottom:1px solid #ddd;padding-bottom:.2em;margin-top:2em}
section{margin-bottom:2em}.state{font-weight:normal;color:#555;font-size:.8em}
details{border:1px solid #e3e3e3;border-radius:6px;margin:.4em 0;padding:.3em .8em}summary{cursor:pointer;color:#245}
pre{background:#f6f6f6;padding:.6em;overflow-x:auto;white-space:pre-wrap}code{background:#f2f2f2;padding:0 .2em}
table.board{border-collapse:collapse}table.board td,table.board th{border:1px solid #ddd;padding:.2em .6em;text-align:left;vertical-align:top}
li.box{list-style:none;margin-left:-1.2em}nav li{margin:.1em 0}`;

const ticks = (items) => {
  const all = items.map((s) => s.body).join('\n');
  return { ticked: (all.match(/^\s*[-*] \[[xX]\]/gm) || []).length, open: (all.match(/^\s*[-*] \[ \]/gm) || []).length };
};

function report(dir, { rows = null, now = Date.now() } = {}) {
  const plan = fs.existsSync(path.join(dir, 'plan.md')) ? fs.readFileSync(path.join(dir, 'plan.md'), 'utf8') : '';
  const planParts = sections(plan);
  const numbers = planParts.map((s) => /^Change (\d+)\b/.exec(s.heading)).filter(Boolean).map((m) => Number(m[1]));
  const { byChange, other } = place(taskFiles(dir), numbers);
  let st = { changes: [] };
  try {
    st = stage(dir);
  } catch {}
  const open = new Map(st.changes.map((c) => [c.n, c]));

  // The plan's sections before its first change, then each change with the plan sections after it.
  const intro = [];
  const blocks = [];
  for (const s of planParts) {
    const m = /^Change (\d+)\b/.exec(s.heading);
    if (m) blocks.push({ n: Number(m[1]), head: s, extra: [] });
    else if (blocks.length) blocks[blocks.length - 1].extra.push(s);
    else intro.push(s);
  }
  // A plan that repeats a change number: its first block takes the files' sections.
  const seen = new Set();
  const stateOf = (n) => (open.has(n) ? `${open.get(n).state}${open.get(n).engineer ? `, ${open.get(n).engineer}` : ''}` : 'done');

  const out = [];
  const name = path.basename(dir);
  out.push(`<!DOCTYPE html>\n<html><head><meta charset="utf-8"><title>${esc(name)}: crew report</title><style>${CSS}</style></head><body>`);
  out.push(`<h1>${esc(name)}</h1>\n<p class="meta">Built ${esc(new Date(now).toISOString().replace('T', ' ').slice(0, 16))} UTC · ${esc(plan.split('\n')[0] || 'no plan.md')}</p>`);
  if (rows && rows.length) {
    out.push('<h2>Board</h2>\n<table class="board"><tr><th>Teammate</th><th>State</th><th>Work</th><th>Now</th><th>Waits for</th></tr>');
    for (const r of rows)
      out.push(`<tr><td>${esc(r.name)}</td><td>${esc(r.job ? 'running' : r.state || '')}</td><td>${esc(r.progress || r.work || '')}</td><td>${esc(r.now || '')}</td><td>${esc(r.waits || '')}</td></tr>`);
    out.push('</table>');
  }
  if (blocks.length) {
    out.push('<nav><h2>Changes</h2><ul>');
    for (const b of blocks) out.push(`<li><a href="#change-${b.n}">Change ${b.n}</a> · ${esc(stateOf(b.n))}</li>`);
    out.push('<li><a href="#other">Not tied to a change</a></li></ul></nav>');
  }
  out.push('<h2>The plan</h2>');
  for (const s of intro) out.push(s.heading ? `<h3>${esc(s.heading)}</h3>\n${markdown(s.body)}` : markdown(s.body));
  for (const b of blocks) {
    const items = seen.has(b.n) ? [] : byChange.get(b.n) || [];
    seen.add(b.n);
    const t = ticks(items);
    out.push(`<section id="change-${b.n}">\n<h2>${esc(b.head.heading)}<br><span class="state">${esc(stateOf(b.n))} · boxes ${t.ticked} ticked, ${t.open} open</span></h2>`);
    out.push(markdown(b.head.body));
    for (const s of b.extra) out.push(`<h3>${esc(s.heading)}</h3>\n${markdown(s.body)}`);
    for (const s of items) out.push(fold(s));
    out.push('</section>');
  }
  out.push('<h2 id="other">Not tied to a change</h2>');
  for (const s of other) out.push(fold(s));
  out.push('</body></html>\n');
  return out.join('\n');
}

// Writes the page and says where it is and how to copy it to the user's machine.
function write(dir, rows) {
  const file = path.join(dir, 'report.html');
  fs.writeFileSync(file, report(dir, { rows }));
  return `Wrote ${file}\nCopy it to your Mac: scp ${os.hostname()}:${file} .`;
}

// The board's rows, as --watch draws them; no team or records leaves the page without a board.
function rowsFor(fn) {
  try {
    return fn().rows;
  } catch {
    return null;
  }
}

// /crew:report: role-hook.js passes this on as the lead's note.
function note(sessionId, env) {
  const { readState } = require('./role-hook.js');
  const state = readState(sessionId, env);
  if (!state || state.role !== 'lead') return "This session is not a crew lead: /crew:report runs in the lead's terminal. Tell the user and stop.";
  if (!fs.existsSync(path.join(state.dir, 'plan.md'))) return `The task folder ${state.dir} has no plan.md yet, so there is no report. Tell the user in one line and stop.`;
  const { own } = require('./status.js');
  return `The report is written. Pass these lines on to the user unchanged, and do nothing else:\n${write(state.dir, rowsFor(() => own(state, sessionId, env)))}`;
}

module.exports = { sections, changeOf, place, markdown, report, note };

if (require.main === module) {
  const dir = process.argv[2];
  if (!dir || !fs.existsSync(path.join(dir, 'plan.md'))) {
    process.stderr.write('usage: node report.js <task folder>   (the folder holds plan.md)\n');
    process.exit(1);
  }
  const { current, leadOf } = require('./status.js');
  process.stdout.write(`${write(path.resolve(dir), rowsFor(() => current(dir, leadOf(dir, process.env), process.env)))}\n`);
}
