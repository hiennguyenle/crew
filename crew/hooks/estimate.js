// /crew:estimation: when will the whole task be done? Each engineer and QA estimates its own open cards
// (estimate-<name>.md); the plugin measures how fast each one really ticked its checklist (from the
// teammate's transcript) and corrects a guess that is far off; then it lays the cards out in order, an
// engineer's one after another and QA's test of a card after its build, and writes estimate.md: every
// open card with its hours and when it is ready, and the total. The dashboard shows both.

const fs = require('node:fs');
const path = require('node:path');

const FILE = 'estimate.md';
const ESTIMATE_ASK =
  'ask: estimate: for each open card (Part <n>, Change <n>, or The plan when the plan has no parts) that is yours, write one line in this file: ' +
  '"<card>: <hours>h (<low>-<high>h): <one short reason>" (0h when your part of it is done), counting only your own remaining work ' +
  '(an engineer: building, fixing and its own checks; a QA: writing the tests and running them), as hours of ' +
  'your own working time; then reply with one notice "ask: estimate report: <your total>h"';
// "Part 2: 3h (2-5h): why", also as a bullet or in bold, as models write it.
const LINE = /^[\t >*+-]*\**(Part \d+|Change \d+|The plan)\**\s*:\**\s*(\d+(?:\.\d+)?)\s*h\b(?:\s*\(\s*(\d+(?:\.\d+)?)\s*h?\s*[-–]\s*(\d+(?:\.\d+)?)\s*h?\s*\))?/gim;
const GAP_MAX = 90 * 60 * 1000; // a longer gap between ticks is a break, a review or a wait: not work
const BURST = 3 * 60 * 1000; // ticks closer than this were made together, after the same stretch of work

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
function pace(raw) {
  // A burst of ticks is one event: the steps it ticked share the gap before it.
  const events = [];
  for (const e of raw) {
    const last = events[events.length - 1];
    if (last && e.at - last.at < BURST) {
      last.n += e.n;
      last.at = e.at;
    } else events.push({ ...e });
  }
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
function measured(dir, sessionId, env, withPace = true) {
  const { staffed, nameRole, fileKey } = hook();
  const state = sessionId && hook().readState(sessionId, env);
  const files = new Map();
  if (withPace && state && state.mode === 'team' && typeof state.cwd === 'string') {
    const home = env.CLAUDE_CONFIG_DIR || path.join(require('node:os').homedir(), '.claude');
    const project = path.join(home, 'projects', state.cwd.replace(/[^A-Za-z0-9]/g, '-'));
    for (const [name, file] of require('./status.js').transcripts(project, `session-${sessionId.slice(0, 8)}`)) files.set(name, file);
  }
  const out = {};
  for (const name of staffed(dir)) {
    const role = nameRole(name);
    const lists = [role === 'engineer' ? (fileKey(name) === 'engineer' ? 'impl-checklist.md' : `impl-checklist-${name}.md`) : fileKey(name) === 'qa' ? 'test-checklist.md' : `test-checklist-${name}.md`];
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
      const label = m[1].replace(/\s+/g, ' ');
      const key = /^the plan$/i.test(label) ? 'The plan' : `${label[0].toUpperCase()}${label.slice(1, label.indexOf(' ')).toLowerCase()} ${Number(label.split(' ')[1])}`;
      const h = Number(m[2]);
      const lo = m[3] ? Number(m[3]) : h;
      const hi = m[4] ? Number(m[4]) : h;
      if (!(h >= 0 && h < 1000)) continue;
      const why = text.slice(m.index + m[0].length).split('\n')[0].replace(/^\s*:?\s*/, '').slice(0, 120);
      (out[key] = out[key] || {})[name] = { h, lo: Math.min(lo, h), hi: Math.max(hi, h), why };
    }
  }
  return out;
}

const fmt = (h) => (h < 1 ? `${Math.max(5, Math.round((h * 60) / 5) * 5)}m` : `${Math.round(h * 10) / 10}h`);
const pad = (n) => String(n).padStart(2, '0');
const clock = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;

// The schedule: an engineer builds its cards one after another; a QA tests a card after its build, one at a
// time. hours: (card, who) => hours. Returns { rows, total } in hours from now.
// A part is tested only when its engineer has built all its parts ("## Implementation done" covers them all); a change, once built.
function schedule(cards, hours) {
  const free = {};
  const partsDone = {};
  const rows = cards.map((c) => {
    const e = c.engineer;
    const build = e && c.building ? hours(c, e) : 0;
    const built = (free[e] || 0) + build;
    if (e) free[e] = built;
    if (e && c.kind === 'part') partsDone[e] = built;
    return { card: c, build, built };
  });
  for (const r of rows) {
    const c = r.card;
    const q = c.qaNeeded ? c.qa : '';
    r.test = q ? hours(c, q) : 0;
    const start = Math.max(c.kind === 'part' && c.building ? partsDone[c.engineer] || 0 : r.built, free[q] || 0);
    r.ready = q ? start + r.test : r.built;
    if (q) free[q] = r.ready;
  }
  return { rows, total: Math.max(0, ...rows.map((r) => r.ready)) };
}

// Combine: estimate.md from the cards, the teammates' lines and the measured pace. Returns its text.
function combine(dir, sessionId, env, now = new Date(), samples = []) {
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
      // Built and waiting for QA: nothing left for its engineer.
      return { ...c, qa, building: c.pill[0] !== 'qa', qaNeeded: Boolean(qa) && !/^QA: not needed/m.test(section) && c.pill[0] !== 'done' };
    });
  const said = guesses(dir);
  const pace = measured(dir, sessionId, env);
  for (const m of samples) if (pace[m.name] && m.ticks) pace[m.name].pace = module.exports.pace(m.ticks);
  // A teammate whose guesses are far from its measured pace: its guesses are scaled by the pace.
  const factor = {};
  const notes = [];
  for (const name of team) {
    // Only the work the open checklist boxes stand for: its builds (or tests) whose steps are all written down.
    const mine = cards.filter((c) => (pace[name] && pace[name].role === 'qa' ? c.qaNeeded && c.qa === name : c.engineer === name && c.building));
    if (mine.some((c) => c.pill[0] === 'plan')) continue; // a card with no steps yet: the boxes do not cover it
    const own = mine.reduce((s, c) => s + ((said[c.label] || {})[name] || { h: 0 }).h, 0);
    const p = pace[name] && pace[name].pace;
    // Under three open steps the boxes say too little about the hours left.
    if (!p || !own || pace[name].open < 3) continue;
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
  const hidden = mid.rows.filter((r) => r.card.engineer && !r.card.building && !(said[r.card.label] || {})[r.card.engineer]);
  for (const r of hidden) missing.delete(`${r.card.engineer} on ${r.card.label}`);
  lines.push(
    '',
    '## Pace measured',
    ...(sure.length
      ? sure.map((n) => `- ${n}: ${Math.round(pace[n].pace.perStep)} min a step (from ${pace[n].pace.samples} ticks), ${pace[n].open} steps open`)
      : ['- none yet (too few separate ticks in a teammate\'s checklist, or three terminals): the guesses stand as they are']),
    ...notes.map((n) => `- ${n}`)
  );
  if (missing.size) lines.push('', '## Missing', `- No estimate from: ${[...missing].join(', ')}. Those count as 0h: the total is too low.`);
  const text = `${lines.join('\n')}\n`;
  const output = path.join(dir, FILE);
  const previous = fs.lstatSync(output, { throwIfNoEntry: false });
  if (previous && (!previous.isFile() || previous.nlink !== 1)) throw Error('Unsafe estimate output');
  const tmp = output + '.' + require('node:crypto').randomUUID();
  fs.writeFileSync(tmp, text, { flag: 'wx', mode: 0o600 });
  try {
    fs.renameSync(tmp, output);
  } finally {
    fs.rmSync(tmp, { force: true });
  }
  return text;
}

// estimate.md as the dashboard shows it: the total, when it was made, and each card's hours.
function readEstimate(dir) {
  const text = read(path.join(dir, FILE));
  if (!text) return null;
  const total = /^Total: (.+)$/m.exec(text);
  const made = /^Made: (.+)$/m.exec(text);
  const cards = {};
  for (const m of text.matchAll(/^\| ((?:Part|Change) \d+|The plan) \|[^|]*\|[^|]*\| ([^|]+) \|[^|]*\| ([^|]+) \| ([^|]+) \|$/gm)) {
    cards[m[1]] = { build: m[2].trim(), test: m[3].trim(), ready: m[4].trim() };
  }
  const at = (f) => {
    try {
      return fs.statSync(path.join(dir, f)).mtimeMs;
    } catch {
      return 0;
    }
  };
  const lists = (() => {
    try {
      return fs.readdirSync(dir).filter((f) => /^(plan|impl-checklist.*|test-checklist.*)\.md$/.test(f));
    } catch {
      return [];
    }
  })();
  const stale = lists.some((f) => at(f) > at(FILE));
  return total ? { total: total[1].slice(0, 120), made: made ? made[1].slice(0, 40) : '', cards, stale } : null;
}

// The note in front of /crew:estimation.
function estimationNote(sessionId, argText, env) {
  const { readState, fileKey } = hook();
  const state = readState(sessionId, env);
  const head = 'CREW ESTIMATION';
  if (!state) return `${head}: this session holds no crew role, so there is nothing to estimate. Send nothing. Tell the user to type /crew:estimation in the lead's terminal of the task.`;
  if (state.role !== 'lead') return `${head}: this session holds the ${state.role} role on task ${state.task}. The lead makes the estimate. Send nothing. Tell the user to type /crew:estimation in the lead's terminal.`;
  const arg = String(argText || '').trim();
  if (arg && arg !== state.task) return `${head}: this session leads task ${state.task} and estimates only that one. Send nothing. Tell the user to type /crew:estimation in the lead's terminal of the task they mean.`;
  if (require('./continue.js').stage(state.dir).closed) return `${head}: task ${state.task} is done (done.md). There is nothing left to estimate; tell the user.`;
  // While paused the plugin lets no notice through but pause and carry on: the lead estimates alone.
  const paused = require('./pause.js').pausedIn(state.dir);
  const who = paused ? [] : require('./pause.js').recipients(state, sessionId, env);
  // No transcripts here: the hook has seconds. The command below measures the pace.
  const pace = measured(state.dir, sessionId, env, false);
  const q = (t) => `'${String(t).replace(/'/g, `'\\''`)}'`;
  const cmd = `node ${q(__filename)} combine ${q(state.dir)} ${q(sessionId)}`;
  return [
    `${head} for task ${state.task}: when will the whole task be done? Do it in this order, and start no step and approve nothing for it.`,
    `1. Open your brief (idle/brief-lead.md in the task folder): which cards (Part <n>, Change <n>) are open, who has each, how many steps are left.`,
    `   The checklists now: ${Object.entries(pace).map(([n, p]) => `${n} ${p.done} steps done, ${p.open} open`).join('; ') || 'nobody is staffed'}.`,
    who.length
      ? `2. Ask each teammate for its own estimate. Send each of these one notice, unchanged:`
      : `2. ${paused ? 'The task is paused, so no teammate is asked' : 'Nobody can be asked now'}: write the estimate lines yourself, one per open card in the form ` +
        `"<card>: <hours>h (<low>-<high>h): <reason>", into estimate-<role or name>.md in the task folder for each name the plan staffs ` +
        `(estimate-engineer.md for engineer-alex, estimate-qa.md for qa-quinn), from the checklists, and say in the report that you made them.`,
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
