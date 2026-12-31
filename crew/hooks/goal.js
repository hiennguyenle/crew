// The goal of a task and how far it is, for the user. plan.md carries the line "Goal: <one sentence>" above its first
// "## " heading, and "## Done when", the finish line as boxes. later.md holds the wishes the goal does not need.
// It costs no model turn: the progress block is built from the files and shown by the lead's Stop hook (role-hook.js).
const fs = require('node:fs');
const path = require('node:path');

const read = (dir, name) => require('./continue.js').read(dir, name);
const APPROVED = 'Start: approved by the user';

const oneLine = (text) => text.replace(/\s*\n\s*/g, ' ').trim();
function parse(plan) {
  const text = (plan || '').replace(/\r\n/g, '\n');
  // Either may go on over the next lines.
  const [, goal] = /^[ \t>*_-]*Goal[ \t*_]*:(.*(?:\n(?![ \t]*$|#|(?:Start|Base commit|Uncommitted at start|Teammates|Keep):).*)*)/m.exec(text.split(/^## /m)[0]) || [];
  const [, list] = /^## Done when\b[^\n]*\n([\s\S]*?)(?=^## |(?![\s\S]))/m.exec(text) || [];
  // A box further in than the first one is a detail of its item.
  const [indent] = /^[ \t]*(?=[-*] \[)/m.exec(list || '') || [''];
  const boxes = [...(list || '').matchAll(new RegExp(`^${indent}[-*] \\[([ xX])\\][ \\t]*(?:(\\d+)[.):][ \\t]+)?(.*\\S(?:\\n[ \\t]+(?![ \\t]|[-*+] |\\d+[.)] ).*\\S)*)`, 'gm'))];
  return { goal: oneLine(goal || '').replace(/^[*_ ]+|[*_ ]+$/g, ''), items: boxes.map(([, box, n, what], i) => ({ n: Number(n) || i + 1, done: box !== ' ', text: oneLine(what) })) };
}
const goalOf = (dir) => parse(read(dir, 'plan.md'));
const ideas = (dir) => [...(read(dir, 'later.md') || '').matchAll(/^(?:[-*+]|\d+[.)]) (.*\S)/gm)].map((m) => m[1]);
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
function refusal(before, after, dir) {
  // With the task folder: the "Work area:" line names the task's own folder (area.js).
  const area = dir ? require('./continue.js').areaLineRefusal(dir, after) : '';
  if (area) return area;
  const { goal, items } = parse(after);
  const approved = (plan) => (plan || '').split('\n')[0].trim() === APPROVED;
  if (approved(after) && !approved(before) && !(goal && items.length)) {
    const lacks = [goal ? '' : 'no "Goal:" line', items.length ? '' : 'no "## Done when" items'].filter(Boolean).join(' and ');
    return (
      `The start cannot be approved yet: plan.md has ${lacks}. The user approves a goal and a finish line with the start ("The goal", in the rules): ` +
      `"Goal: <one sentence>" above the first "## " heading, and "## Done when" with 3 to 7 results that can be checked ("- [ ] 1. ..."). ` +
      `Write them, show them to the user, then ask for the start.`
    );
  }
  if (!goal || !items.length) return '';
  const had = changes(before);
  for (const [n, body] of changes(after)) {
    const no = had.has(n) ? '' : aimless(n, body, items);
    if (no) return no;
  }
  return '';
}

// What is wrong with the "For:" line of a change, or ''.
function aimless(n, body, items) {
  const [line, what] = /^[ \t>*_-]*For[ \t*_]*:[ \t*_]*(.*\S)/m.exec(body) || [];
  // Only the numbers it starts with: "2, 3 (the 24 h soak)".
  const numbers = (/^(?:items? )?#?\d+(?:(?: ?, ?| and | ?& ?| ?- ?)#?\d+)*/i.exec(what || '') || [''])[0].match(/\d+/g) || [];
  if (/^fix\b/i.test(what || '') || (numbers.length && numbers.every((x) => items.some((i) => i.n === Number(x))))) return '';
  return (
    `Change ${n} has ${line ? `the line "${line}", which names no "Done when" item of this plan` : 'no "For:" line'}. A change is in this task because the goal needs it ` +
    `("For: <number of the Done when item>") or because it corrects what this task built ("For: fix of change 2"). A wish that is neither goes to ` +
    `later.md, and you tell the user so in one line. If the user has said that they want it in this task, add its result to "## Done when" first and name that item.`
  );
}

// The same for a Codex patch, whose result nobody computes: its added lines stand for the new text.
function patchRefusal(dir, patch) {
  const before = read(dir, 'plan.md') || '';
  const added = patch.split('\n').filter((l) => l.startsWith('+')).map((l) => l.slice(1));
  const boxes = added.filter((l) => /^[-*] \[/.test(l)).join('\n');
  // The plan as the patch leaves it: the line it brings in, none when it only takes the line out, else the one that is there.
  const line = added.filter((l) => /^Work area:/.test(l)).pop();
  const cut = patch.split('\n').some((l) => /^-Work area:/.test(l));
  const area = require('./continue.js').areaLineRefusal(dir, line !== undefined ? line : cut ? '' : before);
  if (area) return area;
  return refusal(before, `${before.replace(/^## Done when\b.*$/m, (m) => `${m}\n${boxes}`)}\n${added.join('\n')}`);
}

// Why the start of this task cannot be approved as its plan stands (Codex, which writes the approval itself), or ''.
// A task that came over from another host was approved there, maybe before goals existed (codex/store.js).
function startRefusal(dir) {
  if (fs.existsSync(path.join(dir, '.transferred'))) return '';
  const plan = read(dir, 'plan.md') || '';
  return refusal(plan, plan.replace(/^Start: not approved/, APPROVED));
}

// Why done.md is refused, and does not close the task when it was written all the same (continue.js), or ''.
function openItems(dir) {
  const { goal, items } = goalOf(dir);
  const left = items.filter((i) => !i.done);
  if (!goal || !left.length) return '';
  return (
    `${left.length} "Done when" item${left.length === 1 ? ' is' : 's are'} open: ${left.map((i) => `${i.n}. ${i.text}`).join(', ')}. Tick each one that qa-report.md or a checklist ` +
    `proves. One that is not proven is a plan change; one the user no longer wants is taken out on their word.`
  );
}

// For the lead of a task that runs since before goals existed, or whose plan got a change past the check (written through the shell).
function focusLine(dir) {
  const plan = read(dir, 'plan.md');
  const { goal, items } = parse(plan);
  if ((plan || '').split('\n')[0].trim() !== APPROVED || /^none\b/i.test(goal)) return '';
  const st = require('./continue.js').stage(dir);
  if (st.passed || pausedIn(dir)) return '';
  if (goal && items.length) {
    const bodies = changes(plan);
    const no = st.changes.filter((c) => c.state === 'no steps yet').map((c) => aimless(c.n, bodies.get(String(c.n)) || '', items)).find(Boolean);
    return no ? `FOCUS: ${no}` : '';
  }
  return (
    `FOCUS: this task has no ${goal ? '"Done when" items' : 'goal'} and no finish line, so the user cannot see how far it is or when it ends. Before you take on anything new, propose them from plan.md and the ` +
    `files ("The goal", in the rules): one "Goal:" sentence, 3 to 7 "Done when" items with those already proven ticked, and which of the changes that nobody has started ` +
    `belong to later.md. Ask the user once with AskUserQuestion to confirm (not again while they have not answered), then write it. Work that is under way goes on meanwhile. If they want no goal on this task, ` +
    `write "Goal: none" below the base lines.`
  );
}

const pausedIn = (dir) => require('./pause.js').pausedIn(dir);

// The lead's own steps that the files show as open, the most pressing first: a turn of the lead does not end on a
// new one (role-hook.js). st: the task as status.js reads it. An answer, a review, a run QA could not make, the close.
// key: the step as it stands now, so that the lead is sent back once for it and not in a loop.
function owed(dir, st, team) {
  if (st.stage === 'done' || pausedIn(dir) || fs.existsSync(path.join(dir, 'teleported.md'))) return [];
  const step = (file, text, more = '') => {
    let at = 0;
    try {
      at = fs.statSync(path.join(dir, file)).mtimeMs;
    } catch {}
    return { key: `${text.split(':')[0]} ${file} ${at}${more}`, text };
  };
  const steps = [
    ...st.rows
      .filter((r) => r.asks)
      .map((r) =>
        step(
          r.asks,
          `an answer: ${r.name} has a question without an answer in ${r.asks}. Answer it from plan.md; when the plan does not decide it, ask the user with AskUserQuestion. ` +
            `Then append the answer and send the notice ("Questions", in the rules).`
        )
      ),
    ...st.rows.filter((r) => r.due).map((r) => step(r.due, `a review: ${r.name} waits for your review of ${r.due}. Read it against plan.md, append your verdict and send the notice.`)),
    ...st.rows
      .filter((r) => r.role === 'qa' && r.progress === 'ran: blocked' && r.state !== 'working')
      .map((r) => step('qa-report.md', `a blocked run: ${r.name} could not run the tests (qa-report.md says what it tried). Take it to the user with AskUserQuestion, then tell ${r.name} what they said.`)),
  ];
  if (st.stage === 'passed, not closed') {
    // Whoever still owes its clean-up file and is at work is writing it: the lead waits for that. Once the files are
    // there the close is a new step. A teammate that is stopped or gone writes nothing, so the close is the lead's
    // again; in three terminals nobody's state is known, and the lead waits as before.
    const owing = require('./continue.js').uncleaned(dir);
    const atWork = (r) => r.state === 'working' || r.state === '?' || (r.state == null && !team);
    if (!st.rows.some((r) => owing.includes(r.name) && atWork(r)))
      steps.push(step('qa-report.md', `the close: QA has passed and no change is open. Do the clean-up and the close ("Clean up" and "Close", in the rules).`, ` ${owing.join(',')}`));
  }
  return steps;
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
  const done = cards.filter((c) => c.column === 'done');
  // Not started, or queued behind its engineer's earlier card.
  const next = cards.filter((c) => c.column === 'backlog' || (c.blocked && c.blocked.kind === 'task'));
  const who = (c) => (c.pill[0] === 'qa' ? (/^qa-/.test(c.qa || '') ? c.qa : 'qa-quinn') : c.engineer);
  const now = cards.filter((c) => !done.includes(c) && !next.includes(c)).map(
    (c) => `${name(c)}: ${c.pill[1]}${c.boxes && c.pill[0] !== 'qa' ? ` ${c.ticked}/${c.boxes}` : ''}${who(c) ? ` (${who(c)})` : ''}${c.blocked ? `, ${c.blocked.why}` : ''}`
  );
  const later = ideas(dir);
  return [
    ...goalLines(dir),
    ...(pausedIn(dir) ? [row('Paused', '/crew:continue goes on')] : []),
    ...(cards.length ? [row('Work', `${done.length} of ${cards.length} done`)] : []),
    ...now.map((text, i) => row(i ? '' : 'Now', text)),
    ...(next.length ? [row('Next', next.map(name).join(' · '))] : []),
    ...(later.length ? [row('Later', `${count(later)}, not in this task`)] : []),
  ].join('\n');
}

module.exports = { parse, goalOf, ideas, count, takeLater, refusal, patchRefusal, startRefusal, openItems, focusLine, owed, goalLines, progress };
