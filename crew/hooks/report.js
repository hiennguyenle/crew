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

// The served page only: every 5 s it asks /version; on a change it reloads with its scroll and open sections kept.
const POLL = `(function(){var K='crew-report',V=VERSION;
try{var s=JSON.parse(sessionStorage.getItem(K)||'null');if(s){sessionStorage.removeItem(K);document.querySelectorAll('details[data-key]').forEach(function(d){if(s.open.indexOf(d.dataset.key)>=0)d.open=true});window.scrollTo(0,s.y)}}catch(e){}
setInterval(function(){fetch('/version'+location.search,{cache:'no-store'}).then(function(r){return r.text()}).then(function(v){if(v&&v!==V){var o=[];document.querySelectorAll('details[data-key][open]').forEach(function(d){o.push(d.dataset.key)});sessionStorage.setItem(K,JSON.stringify({y:window.scrollY,open:o}));location.reload()}}).catch(function(){})},5000)})();`;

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

function report(dir, { rows = null, now = Date.now(), live = false } = {}) {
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
    for (const s of items) out.push(fold(s, live));
    out.push('</section>');
  }
  out.push('<h2 id="other">Not tied to a change</h2>');
  for (const s of other) out.push(fold(s, live));
  if (live) out.push(`<script>${POLL.replace('VERSION', JSON.stringify(version(dir)))}</script>`);
  out.push('</body></html>\n');
  return out.join('\n');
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
function serve(dir, { port = 8765, last = 8784, rows = () => null, key = null, onHit = () => {} } = {}) {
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
      if (url === '/') send(200, 'text/html; charset=utf-8', report(dir, { rows: rowsFor(() => ({ rows: rows() })), live: true }));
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
function liveAddress(dir) {
  try {
    const { port, pid, key } = JSON.parse(fs.readFileSync(path.join(dir, 'idle', 'report.json'), 'utf8'));
    if (!Number.isInteger(port) || !Number.isInteger(pid)) return null;
    process.kill(pid, 0);
    return address(port, typeof key === 'string' && /^[0-9a-f]{32}$/.test(key) ? key : null);
  } catch {
    return null;
  }
}

// What the serving process writes: the key is the page's password, so the file is the user's alone.
function record(dir, port, key) {
  const file = require('./role-hook.js').idleFile(dir, 'report.json');
  // Made new each time, so an older file's wider mode never holds the key.
  fs.rmSync(file, { force: true });
  fs.writeFileSync(file, JSON.stringify({ port, pid: process.pid, key }), { mode: 0o600, flag: 'wx' });
}

// No process serves the page: start status.js --serve in the background, and wait up to 3 s for its address.
function start(dir) {
  try {
    const child = require('node:child_process').spawn(process.execPath, [path.join(__dirname, 'status.js'), '--serve', dir], { detached: true, stdio: 'ignore' });
    child.unref();
    const until = Date.now() + 3000;
    while (Date.now() < until) {
      const live = liveAddress(dir);
      if (live) return live;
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
  const started = file ? null : start(state.dir);
  if (started) return `${started}\n${OPEN(portOf(started))} It stops after 30 minutes with no page open; /crew:status starts it again.`;
  const { own } = require('./status.js');
  return write(state.dir, rowsFor(() => own(state, sessionId, env)));
}

module.exports = { sections, changeOf, place, markdown, report, version, serve, address, record, page };

if (require.main === module) {
  const dir = process.argv[2];
  if (!dir || !fs.existsSync(path.join(dir, 'plan.md'))) {
    process.stderr.write('usage: node report.js <task folder>   (the folder holds plan.md)\n');
    process.exit(1);
  }
  const { current, leadOf } = require('./status.js');
  process.stdout.write(`${write(path.resolve(dir), rowsFor(() => current(dir, leadOf(dir, process.env), process.env)))}\n`);
}
