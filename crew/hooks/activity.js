// What one teammate does now, read from the tail of its transcript (Claude Code's <session>.jsonl):
// a background job still running, its last tool call, its last sentence and whom that sentence names.
// For the board (status.js). Reads only; costs no model turn.

const fs = require('node:fs');

const TAIL = 256 * 1024;

const cut = (text, n) => {
  const s = String(text).replace(/\s+/g, ' ').trim();
  return s.length > n ? `${s.slice(0, n - 1)}…` : s;
};

function tail(file) {
  const fd = fs.openSync(file, 'r');
  try {
    const size = fs.fstatSync(fd).size;
    const from = Math.max(0, size - TAIL);
    const buf = Buffer.alloc(size - from);
    fs.readSync(fd, buf, 0, buf.length, from);
    const lines = buf.toString('utf8').split('\n');
    // A read that starts inside a line gets half of it: drop it.
    return from > 0 ? lines.slice(1) : lines;
  } finally {
    fs.closeSync(fd);
  }
}

// Who a sentence names: staff names as written, "lead" for the lead (team-lead too), "user". In order of first mention.
function named(text, names) {
  const word = (w) => new RegExp(`(?<![\\w-])${w.replace(/[.*+?^${}()|[\]\\-]/g, '\\$&')}(?![\\w-])`, 'i');
  return names
    .map((name) => {
      const res = name === 'lead' ? [word('team-lead'), word('lead')] : [word(name)];
      const found = res.map((re) => text.search(re)).filter((i) => i >= 0);
      return { name, i: found.length ? Math.min(...found) : -1 };
    })
    .filter((x) => x.i >= 0)
    .sort((a, b) => a.i - b.i)
    .map((x) => x.name);
}

// What a notice says in a line: its summary, else what it asks, else its first line.
function noticeText(input) {
  if (typeof input.summary === 'string' && input.summary.trim()) return cut(input.summary, 60);
  if (typeof input.message !== 'string') return '';
  const [, ask] = /^ask:[ \t]*(.+)$/m.exec(input.message) || [];
  return cut(ask || input.message.split('\n').find((l) => l.trim()) || '', 60);
}

// file: the transcript; names: staff names plus 'lead' and 'user'. null when the file cannot be read.
// notices: the SendMessage calls in the tail, oldest first; asking: its last call asks the user and has no
// answer yet; at: the time of its newest record.
function activity(file, names, now = Date.now()) {
  let lines;
  try {
    lines = tail(file);
  } catch {
    return null;
  }
  const uses = new Map();
  const jobs = new Map();
  // For the office (office.js): the notices sent, the tool calls that got a result, the newest call and record.
  const notices = new Map();
  const answered = new Set();
  let lastUse = null;
  let newest = 0;
  let last = null;
  let said = '';
  for (const line of lines) {
    let d;
    try {
      d = JSON.parse(line);
    } catch {
      continue;
    }
    if (!d || typeof d !== 'object') continue;
    const time = Date.parse(d.timestamp) || 0;
    if (time > newest) newest = time;
    const content = d.message && d.message.content;
    const ended = (text) => {
      for (const [, id] of String(text).matchAll(/<task-id>([^<]+)<\/task-id>/g)) jobs.delete(id);
    };
    if (d.type === 'queue-operation') ended(d.content || '');
    if (typeof content === 'string' && d.type === 'user') ended(content);
    if (!Array.isArray(content)) continue;
    for (const b of content) {
      if (!b) continue;
      if (b.type === 'tool_result') {
        answered.add(b.tool_use_id);
        // A notice the plugin's hook refused was never delivered.
        if (b.is_error) notices.delete(b.tool_use_id);
      }
      if (b.type === 'tool_use' && d.type === 'assistant') {
        const input = b.input || {};
        uses.set(b.id, { input, time });
        lastUse = { id: b.id, name: b.name };
        // Claude Code may write a call a second time, on a record without a time: the first one counts.
        if (b.name === 'SendMessage' && time && typeof input.to === 'string' && !notices.has(b.id)) {
          const text = noticeText(input);
          if (text) notices.set(b.id, { id: b.id, to: input.to === 'team-lead' ? 'lead' : input.to, text, at: time });
        }
        last = {
          what: cut(b.name === 'Bash' ? `Bash: ${input.command || ''}` : b.name === 'SendMessage' ? `SendMessage → ${input.to || '?'}` : b.name, 60),
          at: time,
        };
      } else if (b.type === 'tool_result' && d.toolUseResult && d.toolUseResult.backgroundTaskId) {
        const use = uses.get(b.tool_use_id) || { input: {}, time };
        jobs.set(String(d.toolUseResult.backgroundTaskId), { what: cut(use.input.description || use.input.command || 'background job', 60), since: use.time });
      } else if (b.type === 'text' && d.type === 'assistant') {
        const pieces = String(b.text).split(/(?<=[.!?])\s+|\n+/).map((p) => p.trim()).filter(Boolean);
        if (pieces.length) said = cut(pieces[pieces.length - 1], 120);
      } else if (b.type === 'text' && d.type === 'user') {
        ended(b.text);
      }
    }
  }
  const running = [...jobs.values()].filter((j) => j.since <= now).sort((a, b) => b.since - a.since);
  const asking = Boolean(lastUse && lastUse.name === 'AskUserQuestion' && !answered.has(lastUse.id));
  return { job: running[0] || null, last, said, waits: said ? named(said, names) : [], notices: [...notices.values()], asking, at: newest };
}

module.exports = { activity };
