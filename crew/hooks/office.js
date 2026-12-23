// The office (/crew:visualize): the task as a scene for a page to draw. The server decides every pose and
// every card's place here, from the board's data (report.js), the status rows (status.js) and what the
// sessions' records say (activity.js); the page (office.client.js) only draws. Reads only; costs no model turn.

const fs = require('node:fs');
const path = require('node:path');

// States in which a teammate is not at work in a pane.
const AWAY = ['gone', 'not spawned', 'stopped', 'laid off'];
// The lead types while its record is younger than this.
const TYPING_MS = 20000;
// The notices a scene carries: the newest of the last ten minutes.
const NOTICE_MS = 600000;
const NOTICES = 20;

// Where a card lies: 'done' (the box), 'stack' (the pile by the lead), or the name of whose desk it is on.
// card: one of report.js's board().cards; staff: the names the plan staffs.
function place(card, staff) {
  const { nameRole } = require('./role-hook.js');
  if (card.column === 'done') return 'done';
  // Not started, or queued behind another card of its engineer.
  if (card.column === 'backlog' || (card.blocked && card.blocked.kind === 'task')) return 'stack';
  if (card.pill && card.pill[0] === 'qa') {
    const qa = staff.includes(card.qa) && nameRole(card.qa) === 'qa' ? card.qa : staff.find((name) => nameRole(name) === 'qa');
    if (qa) return qa;
  }
  return staff.includes(card.engineer) ? card.engineer : 'stack';
}

// A teammate's pose and the label under its name, from its row (status.js). A row without a state
// (three terminals) still says whom it waits for; no row at all sits at its desk.
function poseOf(r) {
  if (!r) return ['desk', ''];
  if (AWAY.includes(r.state)) return ['away', r.state];
  if (r.waits === 'an answer') return ['question', 'asked a question'];
  if (r.state === 'working' || r.job) return ['typing', [r.progress, r.now].filter(Boolean).join(' · ')];
  if (r.waits) return ['coffee', `waits for ${r.waits}`];
  return ['desk', r.progress || (r.state === 'idle' ? 'idle' : '')];
}

// rows: status.js's rows, or null; acts: each teammate's activity (a Map), or null; lead: the lead's own
// activity, or null; now: the clock the page goes by.
function scene(dir, { rows = null, acts = null, lead = null, now = Date.now() } = {}) {
  const { staffed, nameRole } = require('./role-hook.js');
  const b = require('./report.js').board(dir, { rows, now });
  const closed = Boolean(require('./continue.js').stage(dir).closed);
  const paused = b.paused || '';
  const staff = staffed(dir);
  // A closed task cheers, a paused one rests, whatever each one was doing.
  const all = closed ? 'cheer' : paused ? 'rest' : '';
  const people = staff.map((name) => {
    const [pose, label] = all ? [all, ''] : poseOf((rows || []).find((r) => r.name === name));
    return { name, role: nameRole(name), pose, label };
  });
  // The dashboard's own count; the lead's own question only when no teammate's is open (one passed on is one).
  const needs = b.needs || (lead && lead.asking ? 1 : 0);
  const due = (rows || []).find((r) => r.due);
  const [pose, label] = all
    ? [all, '']
    : needs
      ? ['you', 'needs your answer']
      : due
        ? ['review', `review due: ${due.due}`]
        : lead && now - lead.at < TYPING_MS
          ? ['typing', (lead.last && lead.last.what) || '']
          : ['desk', ''];
  const known = new Set([...staff, 'lead']);
  const sent = (from, act) => ((act && act.notices) || []).map((n) => ({ id: n.id, from, to: n.to, text: n.text, at: n.at }));
  const notices = [...(acts instanceof Map ? [...acts].flatMap(([name, act]) => (staff.includes(name) ? sent(name, act) : [])) : []), ...sent('lead', lead)]
    .filter((n) => known.has(n.to) && n.to !== n.from && now - n.at < NOTICE_MS)
    .sort((x, y) => x.at - y.at)
    .slice(-NOTICES);
  const cards = b.cards.map((c) => ({
    id: c.id,
    mark: c.kind === 'change' ? String(c.n) : c.label === 'The plan' ? 'plan' : `P${c.n}`,
    label: c.label,
    title: c.title,
    at: place(c, staff),
  }));
  return { task: b.task, stage: b.stage, closed, paused, now, goal: { text: b.goal, items: b.items }, cards, lead: { pose, label }, people, notices, needs };
}

const ASSET = (name) => fs.readFileSync(path.join(__dirname, name), 'utf8');

// The page: the room is drawn by office.client.js from the scene in it, then from /office/data every 4 s.
function page(sc) {
  const { esc } = require('./report.js');
  // In a <script>, "<" as \u003c: no text of a task file or a session record can end the script.
  const json = JSON.stringify(sc).replace(/</g, '\\u003c').replace(/\u2028/g, '\\u2028').replace(/\u2029/g, '\\u2029');
  return `<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(sc.task)}: crew office</title>
<style>${ASSET('office.css')}</style></head><body>
<header><h1 id="task"></h1><span id="stage"></span><a class="btn" href="/" onclick="this.href='/'+location.search">Status</a></header>
<div id="lost" hidden>The page lost its server. Type /crew:visualize in the lead's terminal for a new link.</div>
<main><svg id="office" role="img" aria-label="The crew's office"></svg></main>
<p id="said" aria-live="polite"></p>
<script>window.CREW_OFFICE=${json};</script>
<script>${ASSET('office.client.js')}</script>
</body></html>
`;
}

module.exports = { place, scene, page };
