// The office page (office.js): draws the scene the server sends and asks for a fresh one every 4 s.
// No library: office.js puts this file into the page as it is. The functions before the browser part
// touch no browser object, so the tests load them in Node.

// A notice older than this is not played: the page was closed, or asleep, when it was sent.
var FRESH_MS = 60000;
// More card moves than this in one step (a page that was asleep): they land without the walk.
var BURST = 5;

// What happened between two scenes, in the order it is played. seen: the time of the newest notice
// already played. The first scene (prev null) plays nothing.
function diff(prev, next, seen) {
  var notices = (next && next.notices) || [];
  var newest = notices.reduce(function (max, n) { return Math.max(max, n.at); }, seen || 0);
  if (!prev || !next) return { events: [], seen: newest };
  var events = [];
  if (prev.paused && !next.paused) events.push({ kind: 'resumed' });
  notices
    .filter(function (n) { return n.at > (seen || 0) && next.now - n.at < FRESH_MS; })
    .slice(-3)
    .forEach(function (n) { events.push({ kind: 'notice', from: n.from, to: n.to, text: n.text }); });
  var was = {};
  (prev.cards || []).forEach(function (c) { was[c.id] = c.at; });
  var moves = (next.cards || []).filter(function (c) { return Object.prototype.hasOwnProperty.call(was, c.id) && was[c.id] !== c.at; });
  moves.forEach(function (c) {
    events.push({ kind: 'card', id: c.id, mark: c.mark, label: c.label, from: was[c.id], to: c.at, instant: moves.length > BURST });
  });
  var open = {};
  ((prev.goal && prev.goal.items) || []).forEach(function (i) { if (!i.done) open[i.n] = true; });
  ((next.goal && next.goal.items) || []).forEach(function (i) {
    if (i.done && open[i.n]) events.push({ kind: 'tick', n: i.n, text: i.text });
  });
  var poseOf = { lead: prev.lead && prev.lead.pose };
  (prev.people || []).forEach(function (p) { poseOf[p.name] = p.pose; });
  [{ name: 'lead', pose: next.lead && next.lead.pose }].concat(next.people || []).forEach(function (p) {
    if (poseOf[p.name] && p.pose && poseOf[p.name] !== p.pose) events.push({ kind: 'pose', who: p.name, from: poseOf[p.name], to: p.pose });
  });
  if (!prev.paused && next.paused) events.push({ kind: 'paused' });
  if (!prev.closed && next.closed) events.push({ kind: 'closed' });
  return { events: events, seen: newest };
}

// The line of text for an event, for the line under the scene; '' when the picture says it all.
function say(e) {
  if (e.kind === 'notice') return e.from + ' → ' + e.to + ': ' + e.text;
  if (e.kind === 'card') return e.label + (e.to === 'done' ? ' is done' : e.to === 'stack' ? ' is back in the stack' : ' is with ' + e.to);
  if (e.kind === 'tick') return 'Goal item ' + e.n + ' is done: ' + e.text;
  if (e.kind === 'paused') return 'The task is paused';
  if (e.kind === 'resumed') return 'The task goes on';
  if (e.kind === 'closed') return 'The task is closed';
  return '';
}

if (typeof module !== 'undefined') module.exports = { diff: diff, say: say };

if (typeof document !== 'undefined')
  (function () {
    var scene = window.CREW_OFFICE;
    function show(sc) {
      document.getElementById('task').textContent = sc.task;
      document.getElementById('stage').textContent = sc.stage;
    }
    show(scene);
    setInterval(function () {
      fetch('/office/data' + location.search, { cache: 'no-store' })
        .then(function (r) { return r.ok ? r.json() : null; })
        .then(function (next) {
          if (!next) return;
          scene = next;
          show(scene);
        })
        .catch(function () {});
    }, 4000);
  })();
