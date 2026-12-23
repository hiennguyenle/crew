// One HTML page for a crew task, laid out per plan change: the plan, then each change with every
// section of the other task files that belongs to it, then what belongs to no change. A snapshot:
// it reads the task's .md files once and writes <task folder>/report.html. Nothing else is written.
//
// usage: node report.js <task folder>
// status.js takes page() from here, for /crew:status.

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');
const http = require('node:http');
const { stage } = require('./continue.js');

const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

// A file's "## " sections, with the lines each one is on. Text before the first heading is a section with no heading.
function sections(text) {
  const out = [];
  let line = 1;
  for (const [i, part] of text.split(/^## /m).entries()) {
    const nl = part.indexOf('\n');
    const from = line;
    line += part.split('\n').length - 1;
    const at = { from, to: Math.max(from, part.endsWith('\n') ? line - 1 : line) };
    if (i) out.push({ heading: (nl < 0 ? part : part.slice(0, nl)).trim(), body: nl < 0 ? '' : part.slice(nl + 1), ...at });
    else if (part.trim()) out.push({ heading: '', body: part, ...at });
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
    .flatMap((name) => {
      try {
        return [{ name, text: fs.readFileSync(path.join(dir, name), 'utf8') }];
      } catch {
        return []; // a folder or a dead link of that name: the rest is still shown
      }
    });
}

const fold = (s, live = false) =>
  `<details${live ? ` data-key="${esc(`${s.file}·${s.heading}`)}"` : ''}><summary>${esc(s.file)}${s.heading ? ` · ${esc(s.heading)}` : ''}${s.byPosition ? ' <em>(placed by position)</em>' : ''}</summary>\n${markdown(s.body)}\n</details>`;

// What the task files look like now: a page built from other files reloads.
function version(dir) {
  try {
    const parts = fs
      .readdirSync(dir)
      .filter((name) => name.endsWith('.md'))
      .sort()
      .map((name) => {
        const st = fs.statSync(path.join(dir, name));
        return `${name}:${st.size}:${st.mtimeMs}`;
      });
    return crypto.createHash('sha1').update(parts.join('\n')).digest('hex');
  } catch {
    return '';
  }
}

const ticks = (items) => {
  const all = items.map((s) => s.body).join('\n');
  return { ticked: (all.match(/^\s*[-*] \[[xX]\]/gm) || []).length, open: (all.match(/^\s*[-*] \[ \]/gm) || []).length };
};

const ASSET = (name) => fs.readFileSync(path.join(__dirname, name), 'utf8');

// A card's title: the heading after "Change N" / "Part N", unless that is only a parenthesis
// like "(user, 2026-12-09)"; then the first body line that is not one of the plan's "Name:" lines.
function titleOf(rest, body) {
  const head = rest.replace(/^[:\s—-]+/, '').trim();
  if (head && !/^\([^)]*\)$/.test(head)) return head.replace(/^\([^)]*\)\s*[:—-]?\s*/, '') || head;
  const line = body.split('\n').map((l) => l.replace(/^[\s#>*-]+/, '').trim()).find((l) => l && !/^(Engineer|QA|Files|For|Start|Base commit|Uncommitted at start|Teammates|Goal):/i.test(l));
  const t = (line || '').replace(/\*\*/g, '').replace(/`/g, '');
  return t.length > 90 ? `${t.slice(0, 89)}…` : t || '(no text)';
}

const clockOf = (ms) => new Date(ms).toTimeString().slice(0, 5);
const agoOf = (ms) => {
  const m = Math.floor(ms / 60_000);
  return m < 1 ? '<1m' : m < 60 ? `${m}m` : `${Math.floor(m / 60)}h ${String(m % 60).padStart(2, '0')}m`;
};

// The board as data: what the page draws and /data answers. rows: the board's rows (status.js),
// null without a team.
function board(dir, { rows = null, now = Date.now() } = {}) {
  const plan = fs.existsSync(path.join(dir, 'plan.md')) ? fs.readFileSync(path.join(dir, 'plan.md'), 'utf8') : '';
  let st = { changes: [], parts: [], engineers: [], result: null };
  try {
    st = stage(dir);
  } catch {}
  let word = '';
  try {
    word = require('./status.js').status(dir).stage;
  } catch {}
  const { staffed, nameRole, fileKey, TEAM_NAME } = require('./role-hook.js');
  const planParts = sections(plan);
  const numbers = planParts.map((s) => /^Change (\d+)\b/.exec(s.heading)).filter(Boolean).map((m) => Number(m[1]));
  const { byChange, other } = place(taskFiles(dir), numbers);

  // The plan's text before its first part or change, then each part and change with the plan sections after it.
  const intro = [];
  const blocks = [];
  for (const s of planParts) {
    const m = /^(Change|Part) (\d+)\b([^\n]*)$/.exec(s.heading);
    if (m) blocks.push({ kind: m[1].toLowerCase(), n: Number(m[2]), rest: m[3], head: s, extra: [] });
    else if (blocks.length && !/^Later \(was change /.test(s.heading)) blocks[blocks.length - 1].extra.push(s);
    else intro.push(s);
  }
  const mtime = (f) => { try { return fs.statSync(path.join(dir, f)).mtimeMs; } catch { return 0; } };
  const listOf = (name) => (fileKey(name) === nameRole(name) ? 'impl-checklist.md' : `impl-checklist-${name}.md`);
  const engineerList = (name) => (st.engineers.find((e) => e.name === name) || {}).list || null;
  const open = new Map(st.changes.map((c) => [c.n, c]));
  const field = (body, key) => (new RegExp(`^${key}:[ \\t]*(.+)$`, 'm').exec(body) || [])[1] || '';
  // The Engineer:, QA: and Files: lines show as the card's details; the rest of the text, line by line.
  const planText = (body) => markdown(body.split('\n').filter((l) => !/^(Engineer|QA|Files):/.test(l)).map((l) => (/^\s*$|^\s*([-*]|\d+\.|#|\||```)/.test(l) ? l : `${l}\n`)).join('\n'));

  // Sections tied to no change: an engineer's own checklist goes to that engineer's first part.
  const partOf = new Map();
  const notes = [];
  const team0 = staffed(dir);
  for (const item of other) {
    const owner = team0.find((name) => nameRole(name) === 'engineer' && listOf(name) === item.file);
    if (owner) (partOf.get(owner) || partOf.set(owner, []).get(owner)).push(item);
    else notes.push(item);
  }

  const cards = [];
  const seen = new Set();
  const PILL = {
    'no steps yet': ['plan', 'to plan', 'backlog'],
    'steps not reviewed': ['review', 'steps review', 'progress'],
    'steps rejected': ['rejected', 'steps rejected', 'progress'],
    'steps approved': ['building', 'building', 'progress'],
    'done, QA not passed': ['qa', 'QA testing', 'progress'],
  };
  // Once the first build has passed (a change passed, or a clean-up was written), a run that failed with a built change in it is that change's.
  const passedOnce = /^Change \d+: pass/m.test(require('./continue.js').read(dir, 'qa-report.md') || '') || fs.readdirSync(dir).some((f) => /^(cleanup-.*|done)\.md$/.test(f));
  const changeFailed = passedOnce && st.result !== 'pass' && st.changes.some((c) => c.state === 'done, QA not passed' && mtime('qa-report.md') > mtime(listOf(c.engineer)));
  // Done first: the checklist's last Verdict: line may be a later change's review.
  const partState = (list) =>
    !list
      ? PILL['no steps yet']
      : list.done
        ? st.result === 'pass' || changeFailed
          ? ['done', 'done', 'done']
          : st.result
            ? ['rejected', st.result === 'fail' ? 'QA failed' : 'QA blocked', 'progress']
            : PILL['done, QA not passed']
        : list.verdict === 'rejected'
          ? PILL['steps rejected']
          : list.verdict !== 'approved'
            ? PILL['steps not reviewed']
            : PILL['steps approved'];
  const claimed = new Set();
  const plainParts = !blocks.some((b) => b.kind === 'part');
  const addPart = (b, n, title, body, engineer, qa, extra) => {
    const list = engineerList(engineer);
    const [cls, text, column] = partState(list);
    const items = claimed.has(engineer) ? [] : partOf.get(engineer) || [];
    claimed.add(engineer);
    cards.push({
      id: `part-${n}`, kind: 'part', n, rank: n, label: b ? `Part ${n}` : 'The plan', title,
      column, pill: [cls, text], engineer, qa, files: field(body, 'Files'),
      ticked: list ? list.ticked : 0, boxes: list ? list.boxes : 0,
      plan: planText(body) + extra.map((s) => `<h4>${esc(s.heading)}</h4>\n${markdown(s.body)}`).join('\n'),
      files_html: items.map((s) => fold(s, true)).join('\n'),
    });
  };
  if (plainParts && plan) {
    // A plan with no parts is one engineer's first build.
    const goal = (/^#\s+(.+)$/m.exec(plan) || [])[1] || 'The first build';
    addPart(null, 0, goal, '', TEAM_NAME.engineer, TEAM_NAME.qa, []);
  }
  for (const b of blocks) {
    const body = b.head.body;
    if (b.kind === 'part') {
      if (seen.has(`part-${b.n}`)) continue;
      seen.add(`part-${b.n}`);
      const p = st.parts.find((x) => x.n === b.n) || {};
      addPart(b, b.n, titleOf(b.rest, body), body, p.engineer || TEAM_NAME.engineer, p.qa || TEAM_NAME.qa, b.extra);
      continue;
    }
    if (seen.has(b.n)) continue;
    seen.add(b.n);
    const items = byChange.get(b.n) || [];
    const t = ticks(items.filter((i) => /^impl-checklist/.test(i.file)));
    const c = open.get(b.n);
    let [cls, text, column] = c ? PILL[c.state] || ['review', c.state, 'progress'] : ['done', 'done', 'done'];
    // A change built, whose QA run failed or was blocked after it: back with its engineer, not In review.
    // shortcut: the report's latest verdict and its time stand for this change's run; per-change fail lines would be exact.
    if (cls === 'qa' && (st.result === 'fail' || st.result === 'blocked') && mtime('qa-report.md') > mtime(listOf(c.engineer)))
      [cls, text, column] = ['rejected', st.result === 'fail' ? 'QA failed' : 'QA blocked', 'progress'];
    const qa = field(body, 'QA');
    cards.push({
      id: `change-${b.n}`, kind: 'change', n: b.n, rank: 1000 + b.n, label: `Change ${b.n}`, title: titleOf(b.rest, body),
      column, pill: [cls, text], engineer: (c && c.engineer) || field(body, 'Engineer').split(/[\s,(]/)[0] || '',
      qa: /^not needed/i.test(qa) ? 'not needed' : qa.split(/[\s,(]/)[0] || '', files: field(body, 'Files'),
      ticked: t.ticked, boxes: t.ticked + t.open,
      plan: planText(body) + b.extra.map((s) => `<h4>${esc(s.heading)}</h4>\n${markdown(s.body)}`).join('\n'),
      files_html: items.map((s) => fold(s, true)).join('\n'),
    });
  }
  // An engineer's own sections that no part took are notes: every section is on the page once.
  for (const [owner, items] of partOf) if (!claimed.has(owner)) notes.push(...items);
  // Done: the newest first.
  for (const c of cards) if (c.column === 'done') c.rank = -c.rank;

  // Who waits: the card each engineer works on now (its first open one) carries it; QA's question, its cards in testing.
  const team = (rows || []).map((r) => {
    const dot = r.job ? 'running' : r.state === 'working' ? 'working' : r.state === 'idle' ? 'idle' : 'other';
    const label = r.job
      ? `running ${agoOf(now - r.job.since)}`
      : r.state === 'idle'
        ? `idle${r.since == null ? '' : ` ${agoOf(now - r.since)}`}`
        : r.state || '';
    const nowText = [r.progress, r.now, r.waits && `waits for ${r.waits}`].filter(Boolean).join(' · ');
    return { name: r.name, role: r.role, dot, label, now: nowText, you: r.waits === 'an answer', waits: r.waits || '' };
  });
  // An engineer's wait goes on its first unfinished card (Backlog too), not one that only waits for QA;
  // a QA's, on the cards in testing that are its own.
  for (const m of team) {
    if (m.waits !== 'an answer' && m.waits !== "the lead's review") continue;
    const blocked = { kind: m.waits === 'an answer' ? 'you' : 'lead', why: m.waits === 'an answer' ? `${m.name} waits for your answer` : `${m.name} waits for the lead's review` };
    const open = cards.filter((c) => c.column !== 'done');
    const theirs = open.filter((c) => c.engineer === m.name);
    const mine =
      m.role === 'qa'
        ? open.filter((c) => c.pill[0] === 'qa' && (c.qa === m.name || (!/^qa-/.test(c.qa || '') && m.name === TEAM_NAME.qa)))
        : [(blocked.kind === 'lead' && theirs.find((c) => c.pill[0] === 'review')) || theirs.find((c) => c.pill[0] !== 'qa') || theirs[0]].filter(Boolean);
    // The open questions, so the card shows what is asked; the lead asks the user in its terminal.
    if (blocked.kind === 'you') {
      const text = fs.existsSync(path.join(dir, `questions-${fileKey(m.name)}.md`)) ? fs.readFileSync(path.join(dir, `questions-${fileKey(m.name)}.md`), 'utf8') : '';
      const answered = new Set([...text.matchAll(/^Answer (\d+):/gm)].map((x) => x[1]));
      const open = text.split(/^(?=## Question \d+)/m).filter((q) => { const n = /^## Question (\d+)/.exec(q); return n && !answered.has(n[1]); });
      // Each line its own paragraph: Question:, Options: and Blocks: are one line each.
      if (open.length) blocked.question = markdown(open.join('\n').replace(/\n(?!\n)/g, '\n\n'));
    }
    for (const c of mine) if (!c.blocked || blocked.kind === 'you') c.blocked = blocked;
  }
  // Queued: a change not started while its engineer still builds an earlier card (its parts, then changes in number order)
  // waits for that card. Rules keep one engineer from waiting on another, so this is the only card-on-card wait.
  for (const c of cards) {
    if (c.kind !== 'change' || c.column !== 'backlog' || !c.engineer || c.blocked) continue;
    // A card with QA leaves its engineer free.
    const before = cards.find((o) => o.engineer === c.engineer && o.rank < c.rank && o.column !== 'done' && o.pill[0] !== 'qa');
    if (before) c.blocked = { kind: 'task', why: `waits for ${before.label}: ${c.engineer} builds it first` };
  }
  // The columns: a card that waits goes to Blocked; one built and with QA, to In review.
  for (const c of cards) if (c.column !== 'done') c.column = c.blocked ? 'blocked' : c.pill[0] === 'qa' ? 'review' : c.column;
  // The latest /crew:estimation (estimate.md): each open card's hours, and the total.
  // None once the lead closed the task; marked old when the plan or a checklist changed after it.
  const est = require('./continue.js').stage(dir).closed ? null : require('./estimate.js').readEstimate(dir);
  if (est) for (const c of cards) if (c.column !== 'done' && est.cards[c.label]) c.estimate = est.cards[c.label];
  const needsCard = (cards.filter((c) => c.blocked && c.blocked.kind === 'you').sort((a, b) => a.rank - b.rank)[0] || {}).id || null;

  return {
    task: path.basename(dir),
    stage: word || (plan ? '' : 'no plan'),
    built: `${clockOf(now)}`,
    done: cards.filter((c) => c.column === 'done').length,
    total: cards.length,
    estimate: est ? { total: est.total, made: est.made, stale: est.stale } : null,
    paused: require('./pause.js').pausedIn(dir) ? require('./pause.js').since(dir) || 'now' : '',
    needs: team.filter((m) => m.you).length,
    needsCard,
    ...require('./goal.js').parse(plan),
    later: require('./goal.js').ideas(dir),
    team: team.map(({ waits, ...m }) => m),
    cards,
    plan: intro.map((s) => (s.heading ? `<h4>${esc(s.heading)}</h4>\n${markdown(s.body)}` : markdown(s.body))).join('\n'),
    notes: notes.map((s) => fold(s, true)).join('\n'),
  };
}

// The page: the dashboard with its data in it. live: it asks /data again and redraws in place.
// office: the server has the office page too (a keyed one, serve()): the header links to it.
function report(dir, { rows = null, now = Date.now(), live = false, office = false } = {}) {
  const data = board(dir, { rows, now });
  // In a <script>, "<" as <: no file text can end the script.
  const json = JSON.stringify(data).replace(/</g, '\\u003c').replace(/\u2028/g, '\\u2028').replace(/\u2029/g, '\\u2029');
  return `<!DOCTYPE html>
<html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(data.task)}: crew</title>
<script>try{var t=localStorage.getItem('crew-theme');if(t)document.documentElement.dataset.theme=t}catch(e){}</script>
<style>${ASSET('dashboard.css')}</style></head><body>
<header><h1 id="task"></h1><span class="stage" id="stage"></span>
<div class="bar"><div class="track"><div class="fill" id="fill"></div></div><small id="count"></small></div>
<div class="tools"><button class="needs" id="needs" hidden></button><button class="btn" id="plan-btn">Plan</button><button class="btn" id="notes-btn" hidden>Notes</button>${office ? `<a class="btn" href="/office" onclick="this.href='/office'+location.search">Office</a>` : ''}<span class="built" id="built"></span><button class="btn" id="theme" title="Light or dark">◐</button></div></header>
<div class="paused" id="paused" hidden></div>
<div class="estimate" id="estimate" hidden></div>
<div class="goal" id="goal" hidden></div>
<div class="team" id="team"></div>
<main class="board">
<section class="col" data-col="backlog"><h2>Backlog <span class="n"></span></h2><div class="cards"></div></section>
<section class="col" data-col="progress"><h2>In progress <span class="n"></span></h2><div class="cards"></div></section>
<section class="col" data-col="blocked"><h2>Blocked <span class="n"></span></h2><div class="cards"></div></section>
<section class="col" data-col="review"><h2>In review <span class="n"></span></h2><div class="cards"></div></section>
<section class="col" data-col="done"><h2>Done <span class="n"></span></h2><div class="cards"></div></section>
</main>
<div class="scrim" id="scrim"><div class="dialog" id="dialog" role="dialog" aria-modal="true"><div class="hd"><button class="x" title="Close">×</button><div id="d-head"></div></div><div class="bd" id="d-body"></div></div></div>
<script>window.CREW_DATA=${json};window.CREW_LIVE=${live ? 'true' : 'false'};</script>
<script>${ASSET('dashboard.client.js')}</script>
</body></html>
`;
}

// Writes the page and says where it is and how to copy it to the user's machine.
function write(dir, rows) {
  const file = path.join(dir, 'report.html');
  // A new file renamed over the old name: a link there (it may have come with a clone) is replaced, never written through.
  const tmp = path.join(dir, `.report-${process.pid}-${Date.now()}.html`);
  fs.writeFileSync(tmp, report(dir, { rows }), { flag: 'wx' });
  try {
    fs.renameSync(tmp, file);
  } catch (e) {
    fs.rmSync(tmp, { force: true });
    throw e;
  }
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

// With a key: the link to open as it is. Without (an older board, CREW_REPORT=file): localhost and the tunnel.
const address = (port, key) =>
  key ? `report http://localhost:${port}/?k=${key}` : `report http://localhost:${port} · ssh -L ${port}:127.0.0.1:${port} ${os.hostname()}`;

const same = (a, b) => {
  if (typeof a !== 'string') return false;
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && crypto.timingSafeEqual(x, y);
};

// The live page on 127.0.0.1, built anew on each request; the first free port from `port` to `last`. With a key
// it answers only a request whose ?k= is the key, under any Host (a forwarded port may have another number) (the page's reloads and polls keep the link's
// query; no cookie, which a browser would also send to every other port of the host); without one, only
// 127.0.0.1 under this machine's own names. onHit runs for each request that passed the check.
// state: what the office needs besides the rows (status.js's current(): rows, acts, lead); the office is
// served only with a key.
function serve(dir, { port = 8765, last = 8784, rows = () => null, state = null, key = null, onHit = () => {} } = {}) {
  const scene = () => {
    // A state that cannot be read leaves what the task files say.
    let st = {};
    try {
      st = (state ? state() : { rows: rows() }) || {};
    } catch {}
    return require('./office.js').scene(dir, { rows: st.rows || null, acts: st.acts || null, lead: st.lead || null });
  };
  const server = http.createServer((req, res) => {
    const send = (code, type, body) => {
      res.writeHead(code, { 'Content-Type': type, 'Cache-Control': 'no-store' });
      res.end(body);
    };
    try {
      const [url, query = ''] = (req.url || '').split('?');
      if (key) {
        if (!same(new URLSearchParams(query).get('k'), key)) return send(403, 'text/plain', 'forbidden: open the link /crew:status gives');
      } else {
        // Only this machine's own names: a page that rebinds its name to 127.0.0.1 (through an ssh -L tunnel too) gets nothing.
        const own = [`localhost:${server.address().port}`, `127.0.0.1:${server.address().port}`];
        if (!own.includes(String(req.headers.host).toLowerCase())) return send(403, 'text/plain', 'forbidden');
      }
      onHit();
      if (url === '/') send(200, 'text/html; charset=utf-8', report(dir, { rows: rowsFor(() => ({ rows: rows() })), live: true, office: Boolean(key) }));
      else if (key && url === '/office') send(200, 'text/html; charset=utf-8', require('./office.js').page(scene()));
      else if (key && url === '/office/data') send(200, 'application/json; charset=utf-8', JSON.stringify(scene()));
      else if (url === '/data') send(200, 'application/json; charset=utf-8', JSON.stringify(board(dir, { rows: rowsFor(() => ({ rows: rows() })) })));
      else if (url === '/version') send(200, 'text/plain', version(dir));
      else send(404, 'text/plain', 'not found');
    } catch {
      send(500, 'text/plain', 'the report could not be built');
    }
  });
  return new Promise((resolve, reject) => {
    // One listening handler: a callback per listen() would also fire, with its own port, on a later try's success.
    let tried = port;
    const attempt = (p) => server.listen(p, '127.0.0.1');
    const failed = (err) => (err.code === 'EADDRINUSE' && tried < last ? attempt(++tried) : reject(err));
    server.on('error', failed);
    server.once('listening', () => {
      server.off('error', failed);
      server.on('error', () => {});
      resolve({ server, port: server.address().port });
    });
    attempt(port);
  });
}

// A process serving the live page (the board, or status.js --serve) wrote its port here; a dead pid means it is gone.
// office: it serves the office page too (1.8.0); a server started before that wrote no such field.
function liveRecord(dir) {
  try {
    const { port, pid, key, office } = JSON.parse(fs.readFileSync(path.join(dir, 'idle', 'report.json'), 'utf8'));
    if (!Number.isInteger(port) || !Number.isInteger(pid)) return null;
    process.kill(pid, 0);
    return { port, key: typeof key === 'string' && /^[0-9a-f]{32}$/.test(key) ? key : null, office: office === true };
  } catch {
    return null;
  }
}
function liveAddress(dir) {
  const live = liveRecord(dir);
  return live && address(live.port, live.key);
}

// What the serving process writes: the key is the page's password, so the file is the user's alone.
function record(dir, port, key) {
  const file = require('./role-hook.js').idleFile(dir, 'report.json');
  // Made new each time, so an older file's wider mode never holds the key.
  fs.rmSync(file, { force: true });
  fs.writeFileSync(file, JSON.stringify({ port, pid: process.pid, key, office: true }), { mode: 0o600, flag: 'wx' });
}

// No process serves the page: start status.js --serve in the background, and wait up to 3 s for its address.
// fit: which record counts as the new server's (the office waits for one that replaced an older server's).
function start(dir, codex, fit = () => true) {
  try {
    const child = require('node:child_process').spawn(process.execPath, [path.join(__dirname, 'status.js'), '--serve', dir], { detached: true, stdio: 'ignore', env: codex ? { ...process.env, CREW_CODEX: '1' } : process.env });
    child.unref();
    const until = Date.now() + 3000;
    while (Date.now() < until) {
      const live = liveRecord(dir);
      if (live && fit(live)) return address(live.port, live.key);
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 100);
    }
  } catch {}
  return null;
}

const OPEN = (port) =>
  `Open the link in the browser; the page reloads by itself when a task file changes. From another machine, forward the port first (ssh -L ${port}:127.0.0.1:${port} ${os.hostname()}; an editor's port forwarding, like VS Code Remote's, does it by itself).`;
const portOf = (link) => (link.match(/:(\d+)\//) || [])[1];

// The report page for /crew:status, for a lead whose plan.md exists: the live link, from the board or from a
// server started now (it stops after 30 minutes with no page open); report.html when none can serve or
// CREW_REPORT=file says so.
function page(state, sessionId, env) {
  // CREW_REPORT=file: the user keeps the page off the network; a keyed link is never given.
  const file = (env || {}).CREW_REPORT === 'file';
  const live = liveAddress(state.dir);
  if (live && file && !live.includes(' ssh -L ')) return write(state.dir, rowsFor(() => require('./status.js').own(state, sessionId, env)));
  if (live) return `${live}\n${live.includes(' ssh -L ') ? 'The board serves it live: open http://localhost:<port> on the Mac once the ssh -L line runs there; it reloads by itself.' : OPEN(portOf(live))}`;
  const started = file ? null : start(state.dir, state.mode === 'codex');
  if (started) return `${started}\n${OPEN(portOf(started))} It stops after 30 minutes with no page open; /crew:status starts it again.`;
  const { own } = require('./status.js');
  if (state.mode === 'codex') return write(state.dir, rowsFor(() => require('./status.js').current(state.dir, null, { CREW_CODEX: '1' })));
  return write(state.dir, rowsFor(() => own(state, sessionId, env)));
}

module.exports = { sections, changeOf, place, taskFiles, markdown, board, titleOf, report, version, serve, address, record, page, esc, liveRecord, start, open: OPEN };

if (require.main === module) {
  const dir = process.argv[2];
  if (!dir || !fs.existsSync(path.join(dir, 'plan.md'))) {
    process.stderr.write('usage: node report.js <task folder>   (the folder holds plan.md)\n');
    process.exit(1);
  }
  const { current, leadOf } = require('./status.js');
  process.stdout.write(`${write(path.resolve(dir), rowsFor(() => current(dir, leadOf(dir, process.env), process.env)))}\n`);
}
