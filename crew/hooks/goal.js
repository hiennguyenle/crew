// The goal of a task and how far it is, for the user. plan.md carries the line "Goal: <one sentence>" above its first
// "## " heading, and "## Done when", the finish line as boxes. later.md holds the wishes the goal does not need.
// It costs no model turn: the progress block is built from the files and shown by the lead's Stop hook (role-hook.js).
const fs = require('node:fs');
const path = require('node:path');

const read = (dir, name) => require('./continue.js').read(dir, name);
const APPROVED = 'Start: approved by the user';

function parse(plan) {
  const text = plan || '';
  const [, goal] = /^[ \t>*_-]*Goal[ \t*_]*:[ \t*_]*(.*?)[ \t\r*_]*$/m.exec(text.split(/^## /m)[0]) || [];
  const [, list] = /^## Done when\b[^\n]*\n([\s\S]*?)(?=^## |(?![\s\S]))/m.exec(text) || [];
  const boxes = [...(list || '').matchAll(/^[ \t]*[-*] \[([ xX])\][ \t]*(?:(\d+)[.):][ \t]*)?(.*\S)/gm)];
  return { goal: goal || '', items: boxes.map(([, box, n, what], i) => ({ n: Number(n) || i + 1, done: box !== ' ', text: what })) };
}
const goalOf = (dir) => parse(read(dir, 'plan.md'));
const ideas = (dir) => [...(read(dir, 'later.md') || '').matchAll(/^[-*] (.*\S)/gm)].map((m) => m[1]);
const count = (list) => `${list.length} idea${list.length === 1 ? '' : 's'}`;

// The Later list goes along to the next task: the old folder is deleted one day (/crew:cleanup).
function takeLater(from, to) {
  const list = ideas(from);
  if (list.length) fs.copyFileSync(path.join(from, 'later.md'), path.join(to, 'later.md'));
  return list;
}

// Each plan change of a plan, by its number.
const changes = (plan) => new Map([...(plan || '').matchAll(/^## Change (\d+)\b[^\n]*\n?([\s\S]*?)(?=^## |(?![\s\S]))/gm)].map((m) => [m[1], m[2]]));

// Why the lead's write to plan.md is refused, or ''. Only what this write brings in is held to it: a task that was
// approved before 1.5.0, and a change that is in the plan already, stay as they are.
function refusal(before, after) {
  const { goal, items } = parse(after);
  const approved = (plan) => (plan || '').split('\n')[0].trim() === APPROVED;
  if (approved(after) && !approved(before) && !(goal && items.length)) {
    const lacks = [goal ? '' : 'no "Goal:" line', items.length ? '' : 'no "## Done when" items'].filter(Boolean).join(' and ');
    return (
      `The start cannot be approved yet: plan.md has ${lacks}. The user approves a goal and a finish line with the start ("The goal", in the rules): ` +
      `"Goal: <one sentence>" above the first "## " heading, and "## Done when" with 3 to 7 results that can be checked ("- [ ] 1. ..."). ` +
      `Write them, show them to the user when you ask for the start, then write the approval.`
    );
  }
  if (!items.length) return '';
  const had = changes(before);
  for (const [n, body] of changes(after)) {
    if (had.has(n)) continue;
    const [line, what] = /^For:[ \t]*(.*\S)/m.exec(body) || [];
    const numbers = (what || '').match(/\d+/g) || [];
    if (/^fix\b/i.test(what || '') || (numbers.length && numbers.every((x) => items.some((i) => i.n === Number(x))))) continue;
    return (
      `Change ${n} has ${line ? `the line "${line}", which names no "Done when" item of this plan` : 'no "For:" line'}. A change is in this task because the goal needs it ` +
      `("For: <number of the Done when item>") or because it corrects what this task built ("For: fix of change 2"). A wish that is neither goes to ` +
      `later.md, and you tell the user so in one line. If the user has said that they want it in this task, add its result to "## Done when" first and name that item.`
    );
  }
  return '';
}

// Why the start of this task cannot be approved as its plan stands (Codex, which writes the approval itself), or ''.
function startRefusal(dir) {
  const plan = read(dir, 'plan.md') || '';
  return refusal(plan, plan.replace(/^Start: not approved/, APPROVED));
}

// Why done.md is refused, or ''.
function openItems(dir) {
  const left = goalOf(dir).items.filter((i) => !i.done);
  if (!left.length) return '';
  return (
    `${left.length} "Done when" item${left.length === 1 ? ' is' : 's are'} open: ${left.map((i) => `${i.n}. ${i.text}`).join(', ')}. Tick each one that qa-report.md or a checklist ` +
    `proves. One that is not proven is a plan change; one the user no longer wants is taken out on their word.`
  );
}

// For the lead of a task that runs since before goals existed.
function focusLine(dir) {
  const plan = read(dir, 'plan.md');
  if ((plan || '').split('\n')[0].trim() !== APPROVED || parse(plan).goal || require('./continue.js').stage(dir).passed) return '';
  return (
    `FOCUS: this task has no goal and no finish line, so the user cannot see how far it is or when it ends. Before you take on anything new, propose them from plan.md and the ` +
    `files ("The goal", in the rules): one "Goal:" sentence, 3 to 7 "Done when" items with those already proven ticked, and which of the changes that nobody has started ` +
    `belong to later.md. Ask the user once with AskUserQuestion to confirm (not again while they have not answered), then write it. Work that is under way goes on meanwhile. If they want no goal on this task, ` +
    `write "Goal: none" below the base lines.`
  );
}

const cut = (text, n) => (text.length > n ? `${text.slice(0, n - 1).trimEnd()}…` : text);
const row = (name, text) => `${name.padEnd(7)}${text}`;

// The goal and what is done and left of it, as lines; none for a task without a goal.
function goalLines(dir) {
  const { goal, items } = goalOf(dir);
  if (!goal || !items.length) return [];
  const some = (done) => items.filter((i) => i.done === done).map((i) => `${done ? '✓' : '☐'} ${cut(i.text, 60)}`);
  const left = some(false);
  return [
    row('Goal', cut(goal, 200)),
    row('Done', [`${items.length - left.length} of ${items.length}`, ...some(true)].join(' · ')),
    ...(left.length ? [row('Left', left.join(' · '))] : []),
  ];
}

// The whole block. rows: the teammates as status.js reads them, for who waits for whom.
function progress(dir, rows = null) {
  const { cards } = require('./report.js').board(dir, { rows });
  const name = (c) => (c.label === 'The plan' ? 'the first build' : `${c.label.toLowerCase()} ${cut(c.title || '', 50)}`.trim());
  const done = cards.filter((c) => c.column === 'done').sort((a, b) => a.rank - b.rank);
  // Not started, or queued behind its engineer's earlier card.
  const next = cards.filter((c) => c.column === 'backlog' || (c.blocked && c.blocked.kind === 'task'));
  const who = (c) => (c.pill[0] === 'qa' ? (/^qa-/.test(c.qa || '') ? c.qa : 'qa-quinn') : c.engineer);
  const now = cards.filter((c) => !done.includes(c) && !next.includes(c)).map(
    (c) => `${name(c)}: ${c.pill[1]}${c.boxes ? ` ${c.ticked}/${c.boxes}` : ''}${who(c) ? ` (${who(c)})` : ''}${c.blocked ? `, ${c.blocked.why}` : ''}`
  );
  const later = ideas(dir);
  return [
    ...goalLines(dir),
    ...(cards.length ? [row('Work', `${done.length} of ${cards.length} done${done.length ? `, last: ${name(done[0])}` : ''}`)] : []),
    ...now.map((text, i) => row(i ? '' : 'Now', text)),
    ...(next.length ? [row('Next', next.map(name).join(' · '))] : []),
    ...(later.length ? [row('Later', `${count(later)}, not in this task`)] : []),
  ].join('\n');
}

module.exports = { parse, goalOf, ideas, count, takeLater, refusal, startRefusal, openItems, focusLine, goalLines, progress };
