// /crew:estimation: when will the whole task be done? Each engineer and QA estimates its own open cards
// (estimate-<name>.md); the plugin measures how fast each one really ticked its checklist (from the
// teammate's transcript) and corrects a guess that is far off; then it lays the cards out in order, an
// engineer's one after another and QA's test of a card after its build, and writes estimate.md: every
// open card with its hours and when it is ready, and the total. The dashboard shows both.

const fs = require('node:fs');
const path = require('node:path');

const FILE = 'estimate.md';
const ESTIMATE_ASK =
  'ask: estimate: for each open card (Part <n> or Change <n>) that is yours, write one line in this file: ' +
  '"<Part n|Change n>: <hours>h (<low>-<high>h): <one short reason>", counting only your own remaining work ' +
  '(an engineer: building, fixing and its own checks; a QA: writing the tests and running them), as hours of ' +
  'your own working time; then reply with one notice "ask: estimate report: <your total>h"';
const LINE = /^(Part|Change) (\d+):\s*(\d+(?:\.\d+)?)\s*h\b(?:\s*\(\s*(\d+(?:\.\d+)?)\s*h?\s*[-–]\s*(\d+(?:\.\d+)?)\s*h?\s*\))?/gim;
const GAP_MAX = 3 * 60 * 60 * 1000; // a longer gap between ticks is a break, a pause or a wait: not work

const hook = () => require('./role-hook.js');
const read = (file) => {
  try {
    return fs.readFileSync(file, 'utf8');
  } catch {
    return null;
  }
};
const boxes = (text, re) => ((text || '').match(re) || []).length;

// When a teammate ticked steps of one of its checklists: [{ at, n }], from its transcript's edits to that file.
function ticks(transcript, names) {
  const text = read(transcript);
  if (!text) return [];
  const out = [];
  for (const line of text.split('\n')) {
    if (!line.includes('"tool_use"') || !line.includes('- [')) continue;
    let d;
    try {
      d = JSON.parse(line);
    } catch {
      continue;
    }
    const at = Date.parse(d.timestamp);
    const content = d.message && Array.isArray(d.message.content) ? d.message.content : [];
    for (const c of content) {
      if (!c || c.type !== 'tool_use' || !c.input || !names.includes(path.basename(String(c.input.file_path || '')))) continue;
      const edits = c.name === 'MultiEdit' && Array.isArray(c.input.edits) ? c.input.edits : [c.input];
      let n = 0;
      for (const e of edits) n += boxes(e.new_string, /- \[[xX]\]/g) - boxes(e.old_string, /- \[[xX]\]/g);
      if (n > 0 && at) out.push({ at, n });
    }
  }
  return out.sort((a, b) => a.at - b.at);
}

// Minutes per step: the median of the gaps between ticks, each shared among the steps it ticked. null under three samples.
function pace(events) {
  const per = [];
  for (let i = 1; i < events.length; i++) {
    const gap = events[i].at - events[i - 1].at;
    if (gap > 0 && gap <= GAP_MAX) per.push(gap / events[i].n / 60000);
  }
  if (per.length < 3) return null;
  per.sort((a, b) => a - b);
  return { perStep: per[Math.floor(per.length / 2)], samples: per.length };
}

// Each teammate's checklists, open steps and measured pace. Pace needs the team's transcripts: team mode only.
function measured(dir, sessionId, env) {
  const { staffed, nameRole, fileKey } = hook();
  const state = sessionId && hook().readState(sessionId, env);
  const files = new Map();
  if (state && state.mode === 'team' && typeof state.cwd === 'string') {
    const home = env.CLAUDE_CONFIG_DIR || path.join(require('node:os').homedir(), '.claude');
    const project = path.join(home, 'projects', state.cwd.replace(/[^A-Za-z0-9]/g, '-'));
    for (const [name, file] of require('./status.js').transcripts(project, `session-${sessionId.slice(0, 8)}`)) files.set(name, file);
  }
  const out = {};
  for (const name of staffed(dir)) {
    const role = nameRole(name);
    const lists = role === 'engineer' ? [fileKey(name) === 'engineer' ? 'impl-checklist.md' : `impl-checklist-${name}.md`] : ['test-checklist.md'];
    const text = lists.map((f) => read(path.join(dir, f)) || '').join('\n');
    const p = files.has(name) ? pace(ticks(files.get(name), lists)) : null;
    out[name] = { role, open: boxes(text, /^\s*- \[ \]/gm), done: boxes(text, /^\s*- \[[xX]\]/gm), pace: p };
  }
  return out;
}

// The teammates' lines: { '<Part n|Change n>': { name: { h, lo, hi, why } } }.
function guesses(dir) {
  const { staffed, fileKey } = hook();
  const out = {};
  for (const name of staffed(dir)) {
    const text = read(path.join(dir, `estimate-${fileKey(name)}.md`));
    if (!text) continue;
    for (const m of text.matchAll(LINE)) {
      const key = `${m[1][0].toUpperCase()}${m[1].slice(1).toLowerCase()} ${Number(m[2])}`;
      const h = Number(m[3]);
      const lo = m[4] ? Number(m[4]) : h;
      const hi = m[5] ? Number(m[5]) : h;
      if (!(h > 0 && h < 1000)) continue;
      const why = text.slice(m.index + m[0].length).split('\n')[0].replace(/^\s*:?\s*/, '').slice(0, 120);
      (out[key] = out[key] || {})[name] = { h, lo: Math.min(lo, h), hi: Math.max(hi, h), why };
    }
  }
  return out;
}

const fmt = (h) => (h < 1 ? `${Math.max(5, Math.round((h * 60) / 5) * 5)}m` : `${Math.round(h * 10) / 10}h`);
const clock = (d) => `${d.toISOString().slice(0, 10)} ${d.toTimeString().slice(0, 5)}`;

// The schedule: an engineer builds its cards one after another; a QA tests a card after its build, one at a
// time. hours: (card, who) => hours. Returns { rows, total } in hours from now.
function schedule(cards, hours) {
  const free = {};
  const rows = [];
  for (const c of cards) {
    const e = c.engineer;
    const build = e ? hours(c, e) : 0;
    const built = (free[e] || 0) + (build || 0);
    if (e) free[e] = built;
    const q = c.qaNeeded ? c.qa : '';
    const test = q ? hours(c, q) : 0;
    const start = Math.max(built, free[q] || 0);
    const ready = q ? start + (test || 0) : built;
    if (q) free[q] = ready;
    rows.push({ card: c, build, test, ready });
  }
  return { rows, total: Math.max(0, ...rows.map((r) => r.ready)) };
}

// Combine: estimate.md from the cards, the teammates' lines and the measured pace. Returns its text.
function combine(dir, sessionId, env, now = new Date()) {
  const { nameRole, staffed } = hook();
  const board = require('./report.js').board(dir, { rows: [], now: now.getTime() });
  const team = staffed(dir);
  const firstQa = team.find((n) => nameRole(n) === 'qa') || '';
  const plan = read(path.join(dir, 'plan.md')) || '';
  const cards = board.cards
    .filter((c) => c.column !== 'done')
    .sort((a, b) => a.rank - b.rank)
    .map((c) => {
      const section = (new RegExp(`^## ${c.label}\\b[^\\n]*\\n([\\s\\S]*?)(?=^## |(?![\\s\\S]))`, 'm').exec(plan) || [])[1] || '';
      const qa = /^qa-/.test(c.qa || '') ? c.qa : firstQa;
      return { ...c, qa, qaNeeded: Boolean(qa) && !/^QA: not needed/m.test(section) && c.pill[0] !== 'done' };
    });
  const said = guesses(dir);
  const pace = measured(dir, sessionId, env);
  // A teammate whose guesses are far from its measured pace: its guesses are scaled by the pace.
  const factor = {};
  const notes = [];
  for (const name of team) {
    const own = cards.reduce((s, c) => s + ((said[c.label] || {})[name] || { h: 0 }).h, 0);
    const p = pace[name] && pace[name].pace;
    if (!p || !own || !pace[name].open) continue;
    const byPace = (p.perStep * pace[name].open) / 60;
    if (byPace > own * 1.5 || byPace < own / 1.5) {
      factor[name] = byPace / own;
      notes.push(`${name} guessed ${fmt(own)} for ${pace[name].open} open steps; at its measured ${Math.round(p.perStep)} min a step that is ${fmt(byPace)}, so its cards are scaled by ${Math.round(factor[name] * 100) / 100}.`);
    }
  }
  const missing = new Set();
  const hours = (which) => (c, who) => {
    const g = (said[c.label] || {})[who];
    if (!g) {
      missing.add(`${who} on ${c.label}`);
      return 0;
    }
    return g[which] * (factor[who] || 1);
  };
  const mid = schedule(cards, hours('h'));
  const low = schedule(cards, hours('lo'));
  const high = schedule(cards, hours('hi'));
  const at = (h) => clock(new Date(now.getTime() + h * 3600000));
  const lines = [
    `# Estimate: ${path.basename(dir)}`,
    `Made: ${clock(now)}`,
    `Total: ${fmt(mid.total)} (${fmt(low.total)}-${fmt(high.total)}), done around ${at(mid.total)}`,
    '',
    'Working time of the team from now, with each engineer building its cards one after another and QA testing a card after its build. ' +
      "Not counted: waits for the lead's reviews and for the user's answers.",
    '',
    '| Card | Title | Engineer | Build | QA | Test | Ready at |',
    '|---|---|---|---|---|---|---|',
    ...mid.rows.map((r) => {
      const c = r.card;
      const cell = (who, h) => (!who ? '-' : (said[c.label] || {})[who] ? fmt(h) : 'no estimate');
      return `| ${c.label} | ${String(c.title || '').replace(/\|/g, '/').slice(0, 60)} | ${c.engineer || '-'} | ${cell(c.engineer, r.build)} | ${c.qaNeeded ? c.qa : '-'} | ${c.qaNeeded ? cell(c.qa, r.test) : 'not needed'} | ${at(r.ready)} |`;
    }),
  ];
  if (!cards.length) lines.push('| - | every card is done | | | | | |');
  const sure = team.filter((n) => pace[n] && pace[n].pace);
  lines.push(
    '',
    '## Pace measured',
    ...(sure.length
      ? sure.map((n) => `- ${n}: ${Math.round(pace[n].pace.perStep)} min a step (from ${pace[n].pace.samples} ticks), ${pace[n].open} steps open`)
      : ['- none yet (fewer than four ticked steps per teammate, or three terminals): the guesses stand as they are']),
    ...notes.map((n) => `- ${n}`)
  );
  if (missing.size) lines.push('', '## Missing', `- No estimate from: ${[...missing].join(', ')}. Those count as 0h: the total is too low.`);
  const text = `${lines.join('\n')}\n`;
  fs.writeFileSync(path.join(dir, FILE), text);
  return text;
}

// estimate.md as the dashboard shows it: the total, when it was made, and each card's hours.
function readEstimate(dir) {
  const text = read(path.join(dir, FILE));
  if (!text) return null;
  const total = /^Total: (.+)$/m.exec(text);
  const made = /^Made: (.+)$/m.exec(text);
  const cards = {};
  for (const m of text.matchAll(/^\| ((?:Part|Change) \d+) \|[^|]*\|[^|]*\| ([^|]+) \|[^|]*\| ([^|]+) \| ([^|]+) \|$/gm)) {
    cards[m[1]] = { build: m[2].trim(), test: m[3].trim(), ready: m[4].trim() };
  }
  return total ? { total: total[1].slice(0, 120), made: made ? made[1].slice(0, 40) : '', cards } : null;
}

// The note in front of /crew:estimation.
function estimationNote(sessionId, argText, env) {
  const { readState, teamMembers, nameRole, fileKey, rosterOf, addressOf } = hook();
  const state = readState(sessionId, env);
  const head = 'CREW ESTIMATION';
  if (!state) return `${head}: this session holds no crew role, so there is nothing to estimate. Send nothing. Tell the user to type /crew:estimation in the lead's terminal of the task.`;
  if (state.role !== 'lead') return `${head}: this session holds the ${state.role} role on task ${state.task}. The lead makes the estimate. Send nothing. Tell the user to type /crew:estimation in the lead's terminal.`;
  const arg = String(argText || '').trim();
  if (arg && arg !== state.task) return `${head}: this session leads task ${state.task} and estimates only that one. Send nothing. Tell the user to type /crew:estimation in the lead's terminal of the task they mean.`;
  if (require('./continue.js').stage(state.dir).closed) return `${head}: task ${state.task} is done (done.md). There is nothing left to estimate; tell the user.`;
  const who =
    state.mode === 'team'
      ? teamMembers(sessionId, env)
          .filter((n) => typeof n === 'string' && nameRole(n))
          .map((n) => ({ name: n, role: nameRole(n), to: n }))
      : ['engineer', 'qa']
          .map((role) => ({ role, name: role, entry: (rosterOf(state.dir) || { entries: {} }).entries[role] }))
          .filter((r) => r.entry)
          .map((r) => ({ name: r.name, role: r.role, to: addressOf(r.entry) }));
  const pace = measured(state.dir, sessionId, env);
  const cmd = `node '${__filename.replace(/'/g, `'\\''`)}' combine '${state.dir.replace(/'/g, `'\\''`)}' '${sessionId}'`;
  return [
    `${head} for task ${state.task}: when will the whole task be done? Do it in this order, and start no step and approve nothing for it.`,
    `1. Read plan.md and every checklist: which cards (Part <n>, Change <n>) are open, who has each, how many steps are left.`,
    `   Measured so far: ${Object.entries(pace).map(([n, p]) => `${n} ${p.done} steps done, ${p.open} open${p.pace ? `, ${Math.round(p.pace.perStep)} min a step` : ''}`).join('; ') || 'nobody is staffed'}.`,
    who.length
      ? `2. Ask each teammate for its own estimate. Send each of these one notice, unchanged:`
      : `2. Nobody is on the team now: write the estimate lines yourself, in the form below, into estimate-<name>.md for each name the plan staffs, and say so in the report.`,
    ...who.flatMap((r) => [`${r.name}: address "${r.to}".`, `[crew] task=${state.task} from=lead to=${r.role}`, `file: ${path.join(state.dir, `estimate-${fileKey(r.name)}.md`)}`, ESTIMATE_ASK]),
    `3. When every one has replied "estimate report" (or after a few minutes; one that does not reply counts as missing), read the files. ` +
      `If a line is clearly off (a card missing, a number that ignores failed runs or open questions), ask that teammate once more, the same way.`,
    `4. Run once, with the Bash tool:  ${cmd}`,
    `   It writes ${path.join(state.dir, FILE)} (the plugin corrects a guess that is far from the measured pace and lays the cards out in order) and prints it.`,
    `5. Report to the user: the total and the expected finish time first, then the table of every open card (its build and test hours, who, ready at), ` +
      `then in one or two lines what the estimate does not count (your reviews, the user's answers) and what makes it unsure. The dashboard shows it too.`,
    `An "estimate" notice is never answered by you, and an estimate approves nothing.`,
  ].join('\n');
}

module.exports = { FILE, ESTIMATE_ASK, ticks, pace, measured, guesses, schedule, combine, readEstimate, estimationNote };

if (require.main === module) {
  const [cmd, dir, sessionId] = process.argv.slice(2);
  if (cmd === 'combine' && dir && fs.existsSync(path.join(dir, 'plan.md'))) {
    process.stdout.write(combine(path.resolve(dir), sessionId, process.env));
  } else {
    process.stderr.write('usage: node estimate.js combine <task folder> [lead session id]\n');
    process.exit(1);
  }
}
