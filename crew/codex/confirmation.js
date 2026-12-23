const fs = require('node:fs');
const path = require('node:path');
const { createHash } = require('node:crypto');
const { TASK_RE } = require('../hooks/role-hook');
const { startRefusal } = require('../hooks/goal');
const { read, save } = require('./store');

const startQuestion = (task) => 'Start Crew task ' + task + '?';
const instructions = (question) =>
  'CREW CONFIRMATION. Use request_user_input with one question, id crew_confirm, exact question ' +
  JSON.stringify(question) +
  ', options Hold then Confirm. In Default mode use request_user_input_async with that exact title and string options Hold then Confirm. Wait for the user reply before proceeding.';

function snapshot(dir) {
  const plan = path.join(dir, 'plan.md');
  const stat = fs.lstatSync(plan, { throwIfNoEntry: false });
  if (stat && !stat.isFile()) throw Error('Unsafe plan');
  const owner = read(path.join(dir, '.owner.json')) || read(path.join(dir, '.incoming.json'));
  return createHash('sha256')
    .update(JSON.stringify([dir, fs.statSync(dir).ino, owner?.token, owner?.source]))
    .update(stat ? fs.readFileSync(plan) : '')
    .digest('hex');
}

// late: the lead or session still writes the plan before it asks. What counts is the plan as the picker opens.
function request(db, dir, prompt, question, late = false) {
  save(db.file + '.question', { dir, prompt, question, cwd: db.cwd, snapshot: snapshot(dir), ...(late ? { late } : {}) });
  return instructions(question);
}

// The async tool acknowledges the queue. Codex delivers the choice as a same-turn user prompt.
function asyncAnswer(e, pending) {
  if (!pending.queued || !pending.turn || e.turn_id !== pending.turn) return;
  const match = /^<send_user_message_question_reply>\s*([\s\S]+?)\s*<\/send_user_message_question_reply>$/.exec(e.prompt);
  if (!match) return;
  const replies = JSON.parse(match[1]);
  const id = JSON.stringify([pending.tool, pending.call, 0]);
  if (replies.length === 1 && replies[0]?.questionItemId === id && replies[0].question === pending.question)
    return replies[0].answer === 'Confirm';
}

function selection(e, s, db, pending) {
  const file = db.file + '.question';
  const questions = e.tool_input?.questions;
  const q = questions?.[0];
  const asyncPicker = e.tool_name === 'request_user_input_async';
  if (e.hook_event_name === 'PreToolUse') {
    const text = asyncPicker ? q?.title : q?.question;
    if (pending && pending.cwd !== e.cwd) throw Error('Checkout changed. Request confirmation again.');
    const name = /^Name this Crew task (.+)\?$/.exec(text)?.[1];
    if (!pending && s?.unnamed && name && TASK_RE.test(name)) {
      pending = { dir: s.dir, prompt: '$crew name ' + name, question: text, snapshot: snapshot(s.dir) };
    }
    if (!pending && s && !s.approved && !s.unnamed && text === startQuestion(s.task)) {
      pending = { dir: s.dir, prompt: 'approve start', question: text, snapshot: snapshot(s.dir) };
    }
    // Told to the lead before the user sees the question: a start without a goal is refused after it too (hook.js).
    if (pending?.prompt === 'approve start') {
      const no = startRefusal(pending.dir);
      if (no) {
        // The plan changes now: the question is asked anew.
        fs.rmSync(file, { force: true });
        throw Error(no);
      }
    }
    // Before the late question is asked, the session may ask the user something else first.
    if ((!pending || (pending.late && !pending.call && text !== pending.question)) && q?.id !== 'crew_confirm') return;
    const options = asyncPicker ? q?.options : q?.options?.map((o) => o.label);
    if (
      !pending ||
      !e.tool_use_id ||
      questions?.length !== 1 ||
      (!asyncPicker && q?.id !== 'crew_confirm') ||
      text !== pending.question ||
      options?.length !== 2 ||
      options[0] !== 'Hold' ||
      options[1] !== 'Confirm'
    )
      throw Error(pending ? instructions(pending.question) : 'No matching confirmation.');
    save(file, { ...pending, ...(pending.late ? { snapshot: snapshot(pending.dir) } : {}), call: e.tool_use_id, tool: e.tool_name, turn: e.turn_id, cwd: e.cwd, queued: false });
    return;
  }
  if (!pending?.call || pending.cwd !== e.cwd) return;
  let approved;
  if (e.hook_event_name === 'UserPromptSubmit') {
    approved = asyncAnswer(e, pending);
    if (approved === undefined) return;
  } else {
    if (pending.call !== e.tool_use_id || pending.tool !== e.tool_name) return;
    const response = typeof e.tool_response === 'string' ? JSON.parse(e.tool_response) : e.tool_response;
    if (asyncPicker && response?.accepted === true) {
      save(file, { ...pending, queued: true });
      return;
    }
    const answers = response?.answers?.crew_confirm?.answers;
    approved = !asyncPicker && answers?.length === 1 && answers[0] === 'Confirm';
  }
  fs.unlinkSync(file);
  if (!approved) return;
  if (snapshot(pending.dir) !== pending.snapshot) throw Error('Task or plan changed. Request confirmation again.');
  return pending.prompt;
}
module.exports = { instructions, startQuestion, request, selection };
