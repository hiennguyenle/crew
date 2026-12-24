// The start of a task on Claude Code. The lead asks for it in a question dialog, and the plugin writes the approval
// when the user picks Start there: the lead never writes that line itself. role-hook.js calls the three checks:
// before the dialog opens, after it was answered, and when the lead writes plan.md.
const fs = require('node:fs');
const path = require('node:path');
const goal = require('./goal.js');
const { read } = require('./continue.js');

const APPROVED = 'Start: approved by the user';
const OPEN = 'Start: not approved';
const YES = ['Start', 'Start (Recommended)'];
const question = (task) => `Start Crew task ${task}?`;
const first = (text) => (text || '').split('\n')[0].trim();
const questions = (input) => {
  const list = (input.tool_input || {}).questions || (input.tool_response || {}).questions;
  return Array.isArray(list) ? list.filter((q) => q && typeof q.question === 'string') : [];
};
// How the lead asks, said in every refusal: a lead that reads one of them can do the next step from it.
const how = (task) =>
  `Ask with AskUserQuestion: one question, exactly "${question(task)}", with the options "Start" and "Not yet" (other questions may share the dialog). ` +
  `When the user picks Start, the plugin writes that line; you never write it, and an answer in chat is no approval.`;

// Why the start cannot be approved as the task stands, `approved` when it is already, or neither.
function held(state) {
  if (state.unnamed) return { no: `task ${state.task} still runs under its working name. The user confirms the task's name first, then the start is asked with that name.` };
  const file = path.join(state.dir, 'plan.md');
  const plan = read(state.dir, 'plan.md');
  if (plan === null) return { no: `${file} is not there. Write the plan with the user first, first line "${OPEN}".` };
  if (first(plan) === APPROVED) return { approved: true };
  if (first(plan) !== OPEN) return { no: `the first line of ${file} is "${first(plan).slice(0, 60)}", and it must be "${OPEN}" when the start is asked.` };
  // A task that is worked out through the brainstorming skill (role-hook.js marks it): a plan that reached the folder
  // through the shell passed no write check, so what that check holds is held here too. Older tasks have no mark.
  if (fs.existsSync(path.join(state.dir, 'idle', 'aligning'))) {
    const { brainstormedIn, rulesFile } = require('./role-hook.js');
    const pages = require('./pages.js');
    const rules = rulesFile('requirements');
    if (!brainstormedIn(state.dir)) return { no: `task ${state.task} was not worked out through the skill superpowers:brainstorming (${rules}). Invoke it with the Skill tool, work the task out with the user through it, then ask for the start.` };
    if (pages.owed(state.dir)) return { no: `no page was shown for task ${state.task}, and ${pages.noPageFile(state.dir)} does not say why. Show the design on a page and ask for its approval (${rules}), or write that file with one line of reason. ${pages.where(state.dir)}` };
  }
  // The whole first line, as it is written below: a blank or a mark before it must not hide the approval from the check.
  const no = goal.refusal(plan, plan.replace(/^[^\r\n]*/, APPROVED));
  return no ? { no } : {};
}

// The lead's dialog is about to open: why it must not, or ''. A start question the plugin could not read, or one
// whose "Start" it could not honour, is refused here, so that a click of the user is never lost.
function before(input, state) {
  if (input.agent_id) return '';
  // Also one asked in other words, or any question with a "Start" option: the exact form is asked for instead.
  const startLike = (q) => /^\s*start crew task\b|\bapprove the start\b/i.test(q.question) || (Array.isArray(q.options) && q.options.some((o) => o && YES.includes(o.label)));
  const asked = questions(input).filter(startLike);
  if (!asked.length) return '';
  const at = held(state);
  const mine = asked.find((q) => q.question === question(state.task));
  // Once the start is approved no click can be lost: only the start question itself is answered here.
  if (at.approved) return mine ? `The start of task ${state.task} is approved already: the first line of plan.md says so. Do not ask again; carry on.` : '';
  if (state.unnamed) return `The start is not asked yet: ${at.no}`;
  if (!mine || asked.length > 1)
    return (
      `The start question is exactly "${question(state.task)}", once. ${how(state.task)} ` +
      `A dialog that is not about the start of this task is worded another way: no "approve the start" in its question and no option labelled "Start".`
    );
  // The answer is the user's: a call that brings one along is not asked at all.
  const filled = (input.tool_input || {}).answers;
  if (filled && typeof filled === 'object' && Object.keys(filled).length) return `The start question is asked with no "answers" in the call: the user gives the answer in the dialog. ${how(state.task)}`;
  const labels = (Array.isArray(mine.options) ? mine.options : []).map((o) => o && o.label);
  if (!labels.some((l) => YES.includes(l)) || !labels.includes('Not yet')) return `The start question has the options "Start" and "Not yet", so that the plugin can read the answer. ${how(state.task)}`;
  return at.no ? `The start is not asked yet: ${at.no}` : '';
}

// The dialog was answered. When the user picked Start for this task, the approval is written here, and the note for
// the lead is returned. '' when the dialog had no start question or the answer was another one.
function after(input, state) {
  if (input.agent_id) return '';
  const q = question(state.task);
  if (!questions(input).some((x) => x.question === q)) return '';
  const at = held(state);
  if (at.approved) return '';
  const answers = (input.tool_response || {}).answers;
  const got = answers && typeof answers === 'object' ? answers[q] : undefined;
  const untouched = `The first line of plan.md is unchanged, and you do not write it yourself.`;
  if (typeof got !== 'string') return `CREW START: not written. The dialog had the start question, and no answer to it reached the plugin. ${untouched} Tell the user that in one line, and ask the start again.`;
  if (!YES.includes(got.trim())) return '';
  if (at.no) return `CREW START: not written. The user picked Start, and the start cannot be approved as the task stands: ${at.no} ${untouched} Put that right with the user, then ask the start again.`;
  const file = path.join(state.dir, 'plan.md');
  try {
    fs.writeFileSync(file, read(state.dir, 'plan.md').replace(/^[^\r\n]*/, APPROVED));
  } catch (e) {
    return `CREW START: not written. The user picked Start, and ${file} could not be written (${e.code || e.message}). ${untouched} Tell the user that in one line.`;
  }
  // The pages were for the agreement before the start: their server is stopped with it (pages.js).
  require('./pages.js').stopServers(state.dir);
  return (
    `CREW START: the user approved the start of task ${state.task}, and the plugin wrote the first line of ${file}: "${APPROVED}". ` +
    (state.mode === 'team'
      ? // An onboarded task: the approval does not end the hold on its old sessions (adoptOpen, role-hook.js).
        require('./role-hook.js').adoptOpen(state.dir, state.adopt)
        ? `Spawn nobody yet: this task is onboarded, and first the user says that the old sessions' terminals are closed ("Onboard", in ${require('./role-hook.js').rulesFile('onboard')}). After that, leave plan mode if this session is in it, and spawn the engineer and then QA with the spawn requests of the team note.`
        : `Leave plan mode if this session is in it, then spawn the engineer and then QA with the spawn requests of the team note (a "Teammates:" line in plan.md decides model and effort).`
      : `Notify the engineer and QA now, as the rules say.`)
  );
}

// The lead writes plan.md itself: why that write is refused, or ''. Only the write that approves the start is.
function ownWrite(was, now, task) {
  if (first(now) !== APPROVED || first(was) === APPROVED) return '';
  return `The approval of the start is not yours to write: the plugin writes that line. Leave the first line of plan.md as "${OPEN}". ${how(task)} If the user picked Start already and the line is unchanged, tell the user so in one line.`;
}

module.exports = { question, before, after, ownWrite };
