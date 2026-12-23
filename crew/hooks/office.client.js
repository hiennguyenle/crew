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

// The room, in scene units: 480 wide, and one more row of desks for every three teammates.
var WIDTH = 480;
var HEIGHT = 230;
var ROW = 64;
var TOP = 98;
var DESK = 92;
var DESK_X = [168, 272, 376];

// Where everything stands for these people: the lead's desk, the NEXT stack beside it, the DONE box on
// its shelf, a desk each (three to a row), and the front strip with the coffee corner and YOU.
function layout(people) {
  var list = people || [];
  var rows = Math.max(1, Math.ceil(list.length / 3));
  var front = TOP + ROW * rows + 6;
  var you = { x: 436, y: front };
  var desks = {};
  var coffee = [];
  // The coffee corner ends where the lead stands when it comes over to YOU.
  var pitch = list.length > 1 ? Math.min(38, Math.floor((you.x - 40 - 32 - 56) / (list.length - 1))) : 0;
  list.forEach(function (p, i) {
    desks[p.name] = { x: DESK_X[i % 3], y: TOP + ROW * Math.floor(i / 3) };
    coffee.push({ x: 56 + pitch * i, y: front });
  });
  return { width: WIDTH, height: HEIGHT + ROW * (rows - 1), lead: { x: 24, y: TOP }, stack: { x: 114, y: TOP }, box: { x: 396, y: 58 }, you: you, coffee: coffee, desks: desks };
}

// A text cut to max characters, with … for the rest.
function clip(text, max) {
  var s = String(text == null ? '' : text);
  return s.length > max ? s.slice(0, max - 1) + '…' : s;
}

// The name on a desk: ALEX for engineer-alex, ENG 2 for the numbered names of old plans.
function short(name) {
  var m = /^(engineer|qa)-(.+)$/.exec(String(name));
  if (!m) return String(name).toUpperCase();
  return (/^\d+$/.test(m[2]) ? (m[1] === 'qa' ? 'QA ' : 'ENG ') + m[2] : m[2]).toUpperCase();
}

// The four goal items the board has room for: the last one done, then the open ones.
function window4(items) {
  var list = items || [];
  if (list.length <= 4) return list;
  var first = list.findIndex(function (i) { return !i.done; });
  var start = Math.max(0, Math.min((first < 0 ? list.length : first) - 1, list.length - 4));
  return list.slice(start, start + 4);
}

// The line the whip leaves under the scene. It is a joke on the page: it reaches nobody.
function whipSay(name) {
  return 'You crack the whip at ' + (name === 'lead' ? 'the lead' : short(name)) + '. Only for fun: nothing is sent to the team.';
}

if (typeof module !== 'undefined') module.exports = { diff: diff, say: say, layout: layout, clip: clip, short: short, window4: window4, whipSay: whipSay };

if (typeof document !== 'undefined')
  (function () {
    'use strict';
    var NS = 'http://www.w3.org/2000/svg';
    var WALK = 1400; // ms: the transition of .who in office.css
    var FLY = 1200; // ms: the transition of .ghost
    var TALK = 4000; // ms a speech bubble stays
    var RUSH = 6000; // ms somebody hurries after the whip
    var INK = { lead: '#d9c8ff', engineer: '#a5d0ff', qa: '#a8f0b4', you: '#ffc9a3' };
    var SCREEN = { lead: ['#1f1535', '#c9a8ff'], engineer: ['#0c1f3a', '#79c0ff'], qa: ['#0c2b1e', '#56d364'] };
    var PAPER = { stack: ['#fffbe8', '#2b3157'], engineer: ['#ffd866', '#3d2b00'], qa: ['#a5d0ff', '#0c1f3a'], done: ['#8fd49b', '#14401f'] };
    var LABEL = { typing: '#9fe6a0', question: '#ffd27a', coffee: '#ffd27a', you: '#ffd27a', review: '#ffd27a', cheer: '#9fe6a0' };
    var CONFETTI = ['#ffd866', '#58a6ff', '#f0883e', '#a371f7', '#3fb950', '#ff7b72'];

    // The characters: a 20 x 26 grid each, the base figure at column 2, row 4, a role's patches over it.
    var GW = 20;
    var GH = 26;
    var PAL = { o: '#1b1b2a', s: '#f6cfa6', e: '#1b1b2a', b: '#f29a8a', m: '#b5523d', w: '#ffffff', W: '#cfd8e3', p: '#2f3556', g: '#c9d1d9', G: '#30363d', l: '#bfe6ff', n: '#7d4f2a', r: '#e5534b' };
    var HUMAN = [
      '....oooooooo....', '...ohhhhhhhho...', '..ohhHHhhhhhho..', '..ohhhhhhhhhho..', '..ohhhsssshhho..',
      '..ohssssssssho..', '..ossessssesso..', '..ossessssesso..', '..osbssssssbso..', '..ossssmmsssso..',
      '...osssssssso...', '....oooooooo....', '...occcccccco...', '..ocCccccccCco..', '..ocCccccccCco..',
      '..osCccccccCso..', '..ooppppppppoo..', '...opppoopppo...', '...opppoopppo...', '...oooo..oooo...',
    ];
    var FOLK = {
      lead: { pal: { h: '#3b2a55', H: '#5d478a', c: '#a371f7', C: '#7d4fd6' }, patches: [
        [3, 4, 'hhhhhssssh'], [3, 5, 'hhsssssssh'], [3, 6, 'sGGGssGGGs'], [3, 7, 'sGeGGGGeGs'], [3, 8, 'sGGGssGGGs'],
        [6, 12, 'wrrw'], [7, 13, 'rr'], [7, 14, 'rr'], [7, 15, 'rr']] },
      engineer: { pal: { h: '#7a4b2a', H: '#a06a3c', c: '#58a6ff', C: '#2f7fd6', x: '#30363d', X: '#8b949e' }, patches: [
        [4, 1, 'xxxxxxxx'], [3, 2, 'x'], [12, 2, 'x'], [3, 3, 'x'], [12, 3, 'x'], [3, 4, 'x'], [12, 4, 'x'], [4, 4, 'hshhsshh'],
        [1, 4, 'oo'], [13, 4, 'oo'], [1, 5, 'oX'], [13, 5, 'Xo'], [1, 6, 'oX'], [13, 6, 'Xo'], [1, 7, 'oX'], [13, 7, 'Xo'],
        [1, 8, 'oX'], [13, 8, 'Xo'], [1, 9, 'oo'], [13, 9, 'oo'], [6, 13, 'w'], [9, 13, 'w'], [6, 14, 'w'], [9, 14, 'w'], [6, 15, 'CCCC']] },
      qa: { pal: { h: '#d9682f', H: '#f08c4a', c: '#3fb950', C: '#2a8a3b' }, patches: [
        [3, 4, 'hhhhsshhhh'], [14, 2, 'oo'], [13, 3, 'hHo'], [13, 4, 'hho'], [13, 5, 'oho'], [14, 6, 'oo'],
        [4, 12, 'wwwccwww'], [3, 13, 'wWwwccwwWw'], [3, 14, 'wWwwccwwWw'], [3, 15, 'sWwwccwwWs'], [4, 16, 'wwppppww'],
        [15, 9, 'gg'], [14, 10, 'gllg'], [14, 11, 'gllg'], [15, 12, 'gg'], [14, 12, 'n'], [14, 13, 'n'], [14, 14, 'n']] },
      // YOU: a beanie, and a coiled leather whip in the hand (N: the leather's light).
      you: { pal: { h: '#2a2a3a', H: '#4a4a60', c: '#f0883e', C: '#c96a22', x: '#39c5cf', X: '#1f8a94', N: '#c98a52' }, patches: [
        [7, -2, 'oo'], [6, -1, 'owwo'], [4, 1, 'xxxxxxxx'], [3, 2, 'xxxxxxxxxx'], [3, 3, 'XXXXXXXXXX'],
        [-1, 11, 'ooo'], [-2, 12, 'onNno'], [-2, 13, 'onono'], [-2, 14, 'onNno'], [-1, 15, 'ono'], [0, 16, 'ono'], [1, 17, 'on']] },
    };
    // Hair and shirt of the second, third, ... of a role, so that five of one role all look different.
    var EXTRA = [
      { h: '#2a2a3a', H: '#4a4a60', c: '#39c5cf', C: '#1f8a94' },
      { h: '#c9a227', H: '#e6c65a', c: '#f778ba', C: '#bf4b8a' },
      { h: '#8b3a2a', H: '#b5523d', c: '#ffa657', C: '#c9772f' },
      { h: '#6e7681', H: '#a0a8b3', c: '#d2a8ff', C: '#9a6fd0' },
    ];

    var svg = document.getElementById('office');
    var said = document.getElementById('said');
    var lost = document.getElementById('lost');
    var still = Boolean(window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches);
    var scene = window.CREW_OFFICE;
    var seen = diff(null, scene, 0).seen;
    var ui = null; // the room as built: its layout and every element that changes
    var shape = null; // the people it was built for
    var gen = 0; // counts the builds: a timer of an older room does nothing
    var flying = {}; // card id: true while its card is in the air
    var talks = []; // notices that wait to be played
    var talking = false;
    var misses = 0;
    var faces = {};

    function el(tag, attrs, parent) {
      var node = document.createElementNS(NS, tag);
      Object.keys(attrs || {}).forEach(function (k) { node.setAttribute(k, attrs[k]); });
      if (parent) parent.appendChild(node);
      return node;
    }
    function rect(parent, x, y, w, h, fill, cls) {
      var node = el('rect', { x: x, y: y, width: w, height: h, fill: fill }, parent);
      if (cls) node.setAttribute('class', cls);
      return node;
    }
    function text(parent, x, y, size, fill, bold, anchor) {
      var node = el('text', { x: x, y: y, 'font-size': size, fill: fill }, parent);
      if (bold) node.setAttribute('font-weight', 700);
      if (anchor) node.setAttribute('text-anchor', anchor);
      return node;
    }
    // The whole text for the pointer, where the picture shows less of it.
    function hint(node, whole) {
      if (whole) el('title', {}, node).textContent = whole;
    }
    // A text of the scene: cut to what fits, the whole of it in a <title>.
    function put(node, str, max) {
      var whole = String(str == null ? '' : str);
      node.textContent = clip(whole, max);
      if (whole.length > max) hint(node, whole);
    }
    function show(node, yes) { node.setAttribute('visibility', yes ? 'visible' : 'hidden'); }
    function clear(node) { while (node.firstChild) node.removeChild(node.firstChild); }
    function at(p) { return 'translate(' + p.x + 'px,' + p.y + 'px)'; }

    // A character as two images: eyes open, eyes shut.
    function face(role, n) {
      var key = role + n;
      if (faces[key]) return faces[key];
      var sp = FOLK[role] || FOLK.engineer;
      var own = n > 0 ? EXTRA[(n - 1) % EXTRA.length] : {};
      var grid = [];
      var x, y;
      for (y = 0; y < GH; y++) { grid.push([]); for (x = 0; x < GW; x++) grid[y].push('.'); }
      HUMAN.forEach(function (row, by) { for (var i = 0; i < row.length; i++) grid[by + 4][i + 2] = row[i]; });
      sp.patches.forEach(function (p) {
        for (var i = 0; i < p[2].length; i++) {
          var gx = p[0] + i + 2;
          var gy = p[1] + 4;
          if (p[2][i] !== ' ' && grid[gy] && gx >= 0 && gx < GW) grid[gy][gx] = p[2][i];
        }
      });
      faces[key] = [false, true].map(function (blink) {
        var cv = document.createElement('canvas');
        cv.width = GW;
        cv.height = GH;
        var c = cv.getContext('2d');
        for (y = 0; y < GH; y++) for (x = 0; x < GW; x++) {
          var ch = blink && grid[y][x] === 'e' ? 's' : grid[y][x];
          var color = own[ch] || sp.pal[ch] || PAL[ch];
          if (color) { c.fillStyle = color; c.fillRect(x, y, 1, 1); }
        }
        return cv.toDataURL();
      });
      return faces[key];
    }

    function card(parent, x, y, c, paper) {
      var g = el('g', {}, parent);
      var mark = String(c.mark == null ? '' : c.mark);
      rect(g, x, y, 16, 10, '#1b1b2a');
      rect(g, x + 1, y + 1, 14, 8, paper[0]);
      text(g, x + 8, y + 7.5, mark.length > 2 ? 5.5 : 6.5, paper[1], true, 'middle').textContent = clip(mark, 4);
      hint(g, c.label ? c.label + (c.title ? ': ' + c.title : '') : '');
      return g;
    }
    function paper(place) {
      if (place === 'stack' || place === 'done') return PAPER[place];
      return ui.seats[place] && ui.seats[place].role === 'qa' ? PAPER.qa : PAPER.engineer;
    }
    function desk(parent, x, y, w) {
      rect(parent, x, y + 32, w, 8, '#a8703f');
      rect(parent, x, y + 40, w, 8, '#7d4f2a');
      rect(parent, x, y + 48, w, 2, '#5f3b1f');
      rect(parent, x + 3, y + 50, 4, 4, '#5f3b1f');
      rect(parent, x + w - 7, y + 50, 4, 4, '#5f3b1f');
    }

    // One of the crew: the character, what a pose adds to it, and its desk with screen, cards and labels.
    function seat(name, role, n, cell, w, things) {
      var home = { x: cell.x + (name === 'lead' ? 8 : 2), y: cell.y };
      var g = el('g', { class: 'who' }, ui.back);
      g.style.transform = at(home);
      var body = el('g', { class: 'body' }, g);
      var frames = face(role, n);
      ui.faces.push({ img: el('image', { width: 32, height: 41.6, href: frames[0] }, body), frames: frames });
      var cup = el('g', {}, body);
      rect(cup, -3, 25, 8, 9, '#1b1b2a');
      rect(cup, -2, 26, 6, 7, '#ffffff');
      rect(cup, -5, 28, 2, 3, '#ffffff');
      rect(cup, 0, 20, 2, 3, '#dfe6ff', 'steam');
      var zzz = text(g, 25, 7, 7, '#cfd3ff', true);
      zzz.textContent = 'zzz';
      var mark = el('g', {}, g);
      // Beside the head, not over it: the desk of the row above has its labels there.
      rect(mark, 32, 5, 14, 13, '#1b1b2a');
      rect(mark, 34, 7, 10, 9, '#ffffff');
      rect(mark, 29, 12, 3, 3, '#1b1b2a');
      var markText = text(mark, 39, 14.4, 8, '#1b1b2a', true, 'middle');
      var tag = text(g, 16, 49, 6.5, INK[role], true, 'middle');
      tag.textContent = short(name);
      var sweat = el('g', { class: 'flash' }, body);
      rect(sweat, 2, 8, 2, 3, '#bfe6ff');
      rect(sweat, 29, 11, 2, 3, '#bfe6ff');
      rect(sweat, 0, 14, 2, 2, '#bfe6ff');
      [cup, zzz, mark, tag, sweat].forEach(function (node) { show(node, false); });
      // YOU can come over with the whip: by a click, or Enter on the character.
      var words = 'Crack the whip at ' + (name === 'lead' ? 'the lead' : short(name));
      g.setAttribute('role', 'button');
      g.setAttribute('tabindex', 0);
      g.setAttribute('aria-label', words);
      hint(g, words);
      g.addEventListener('click', function () { whip(name); });
      g.addEventListener('keydown', function (e) {
        if (e.key !== 'Enter' && e.key !== ' ') return;
        e.preventDefault();
        whip(name);
      });

      desk(things, cell.x, cell.y, w);
      var ink = SCREEN[role] || SCREEN.engineer;
      var mx = cell.x + w - 24;
      rect(things, mx, cell.y + 14, 22, 18, '#1b1b2a');
      var screen = rect(things, mx + 2, cell.y + 16, 18, 12, ink[0]);
      var lines = [rect(things, mx + 4, cell.y + 19, 10, 2, ink[1]), rect(things, mx + 4, cell.y + 23, 13, 2, ink[1])];
      var cards = el('g', {}, things);
      var title = text(things, cell.x + w / 2, cell.y + 60, 8, INK[role], true, 'middle');
      title.textContent = short(name);
      hint(title, name);
      var label = text(things, cell.x + w / 2, cell.y + 68, 6.5, '#b9bfe6', false, 'middle');
      return { name: name, role: role, cell: cell, w: w, home: home, g: g, body: body, cup: cup, zzz: zzz, mark: mark, markText: markText, tag: tag, screen: screen, ink: ink, lines: lines, cards: cards, label: label, sweat: sweat, pose: '', target: home, busy: false, rush: 0 };
    }

    function build(sc) {
      gen += 1;
      talks = [];
      talking = false;
      flying = {};
      clear(svg);
      var L = layout(sc.people);
      svg.setAttribute('viewBox', '0 0 ' + L.width + ' ' + L.height);
      svg.setAttribute('shape-rendering', 'crispEdges');
      ui = { L: L, seats: {}, faces: [] };

      var pattern = el('pattern', { id: 'office-floor', width: 32, height: 32, patternUnits: 'userSpaceOnUse' }, el('defs', {}, svg));
      rect(pattern, 0, 0, 32, 32, '#4a3f6b');
      rect(pattern, 0, 0, 16, 16, '#443962');
      rect(pattern, 16, 16, 16, 16, '#443962');
      var room = el('g', {}, svg);
      rect(room, 0, 0, L.width, 112, '#2b3157');
      rect(room, 0, 106, L.width, 6, '#1f2442');
      rect(room, 0, 112, L.width, L.height - 112, 'url(#office-floor)');
      // The window, with its cloud.
      rect(room, 18, 16, 60, 44, '#e8e3d3');
      rect(room, 22, 20, 52, 36, '#7ec8f2');
      var cloud = el('g', { class: 'cloud' }, room);
      rect(cloud, 28, 28, 14, 4, '#ffffff');
      rect(cloud, 32, 24, 8, 4, '#ffffff');
      rect(room, 47, 20, 2, 36, '#e8e3d3');
      // A plant.
      rect(room, 5, 122, 12, 12, '#b5653a');
      rect(room, 7, 108, 4, 14, '#3f9b4f');
      rect(room, 11, 102, 4, 20, '#56b866');
      rect(room, 3, 112, 4, 10, '#56b866');
      // The goal board.
      rect(room, 100, 8, 200, 84, '#7a6a4f');
      rect(room, 103, 11, 194, 78, '#e8e3d3');
      ui.goal = text(room, 110, 23, 8, '#2b3157', true);
      ui.count = text(room, 290, 23, 8, '#6b6350', false, 'end');
      ui.items = [0, 1, 2, 3].map(function (i) { return text(room, 110, 35 + 11 * i, 7.5, '#6b6350'); });
      rect(room, 110, 76, 180, 6, '#c9c2ad');
      ui.bar = rect(room, 110, 76, 0, 6, '#3f9b4f');
      // The DONE box on its shelf: the last two cards look out of it.
      ui.doneCards = el('g', {}, room);
      rect(room, L.box.x, L.box.y, 44, 26, '#7d4f2a');
      rect(room, L.box.x + 2, L.box.y + 2, 40, 22, '#a8703f');
      ui.done = text(room, L.box.x + 22, L.box.y + 17, 7.5, '#fff4dc', true, 'middle');
      rect(room, L.box.x - 10, L.box.y + 26, 64, 4, '#7d4f2a');
      rect(room, L.box.x - 6, L.box.y + 30, 4, 6, '#5f3b1f');
      rect(room, L.box.x + 46, L.box.y + 30, 4, 6, '#5f3b1f');

      ui.back = el('g', {}, svg); // whoever sits behind a desk
      var things = el('g', {}, svg); // the desks and what is on them
      ui.front = el('g', {}, svg); // whoever is away from its desk
      ui.fx = el('g', {}, svg); // bubbles, cards in the air
      rect(svg, 0, 0, L.width, L.height, '#0b0d1c', 'dim');
      ui.top = el('g', {}, svg); // the sign and the confetti, over the dimmed room

      ui.lead = seat('lead', 'lead', 0, L.lead, 84, things);
      ui.sheet = el('g', {}, things);
      rect(ui.sheet, L.lead.x + 41, L.lead.y + 21, 16, 11, '#1b1b2a');
      rect(ui.sheet, L.lead.x + 42, L.lead.y + 22, 14, 9, '#ffffff');
      rect(ui.sheet, L.lead.x + 44, L.lead.y + 24, 9, 1, '#6b6350');
      rect(ui.sheet, L.lead.x + 44, L.lead.y + 27, 7, 1, '#6b6350');
      // The NEXT stack on its side table.
      ui.stack = el('g', {}, things);
      rect(things, L.stack.x, L.stack.y + 40, 40, 6, '#a8703f');
      rect(things, L.stack.x + 4, L.stack.y + 46, 4, 8, '#7d4f2a');
      rect(things, L.stack.x + 32, L.stack.y + 46, 4, 8, '#7d4f2a');
      ui.next = text(things, L.stack.x + 20, L.stack.y + 60, 8, '#ffe9a8', true, 'middle');
      ui.marks = text(things, L.stack.x + 20, L.stack.y + 68, 6.5, '#b9bfe6', false, 'middle');

      var count = {};
      sc.people.forEach(function (p) {
        var role = FOLK[p.role] ? p.role : 'engineer';
        count[role] = (count[role] || 0) + 1;
        ui.seats[p.name] = seat(p.name, role, count[role] - 1, L.desks[p.name], DESK, things);
      });

      // The coffee corner.
      var f = L.you.y;
      rect(things, 14, f + 10, 14, 20, '#30363d');
      rect(things, 17, f + 13, 8, 4, '#79c0ff');
      rect(things, 19, f + 21, 4, 9, '#1b1b2a');
      rect(things, 33, f + 23, 6, 7, '#ffffff');
      rect(things, 39, f + 25, 2, 3, '#ffffff');
      rect(things, 35, f + 18, 2, 3, '#dfe6ff', 'steam');
      rect(things, 8, f + 30, 40, 5, '#a8703f');
      rect(things, 11, f + 35, 3, 8, '#7d4f2a');
      rect(things, 42, f + 35, 3, 8, '#7d4f2a');
      text(things, 28, f + 52, 6.5, '#b9bfe6', false, 'middle').textContent = 'COFFEE';
      // YOU.
      var you = face('you', 0);
      var home = { x: L.you.x, y: f, front: true };
      ui.me = { g: el('g', { class: 'who' }, ui.front), home: home, target: home, busy: false };
      ui.me.g.style.transform = at(home);
      ui.faces.push({ img: el('image', { width: 32, height: 41.6, href: you[0] }, ui.me.g), frames: you });
      text(things, L.you.x + 16, f + 50, 8, INK.you, true, 'middle').textContent = 'YOU';
      ui.you = text(things, L.you.x + 16, f + 58, 6.5, '#b9bfe6', false, 'middle');
      // The sign on the wall: the task is done, or paused.
      ui.sign = el('g', {}, ui.top);
      ui.signFrame = rect(ui.sign, 316, 14, 156, 24, '#1b1b2a');
      ui.signFace = rect(ui.sign, 318, 16, 152, 20, '#3f9b4f');
      ui.signText = text(ui.sign, 394, 30, 9, '#ffffff', true, 'middle');
    }

    // Where a pose puts somebody. slot: its place among those at the coffee corner.
    function place(s, pose, slot) {
      var L = ui.L;
      if (pose === 'coffee' && L.coffee[slot]) return { x: L.coffee[slot].x, y: L.coffee[slot].y, front: true };
      if (pose === 'you') return { x: L.you.x - 40, y: L.you.y, front: true };
      return { x: s.home.x, y: s.home.y, front: false };
    }

    // Walk to a place. In front of the furniture as soon as it leaves its desk, behind it again once it is back.
    function go(s, t) {
      var mine = gen;
      if (t.front && s.g.parentNode !== ui.front) {
        ui.front.appendChild(s.g);
        s.g.getBoundingClientRect();
      }
      s.g.style.transform = at(t);
      if (!t.front && s.g.parentNode !== ui.back) {
        setTimeout(function () {
          if (mine === gen && !s.busy && s.target === t) ui.back.appendChild(s.g);
        }, still ? 0 : WALK + 60);
      }
    }

    // Its "?" or "!" and its name tag show where its pose puts it, not on the way to somebody.
    function dress(s) {
      show(s.mark, !s.busy && (s.pose === 'question' || s.pose === 'you'));
      show(s.tag, !s.busy && s.target.front);
    }

    // How its body moves: by its pose, and in a hurry for a while after the whip.
    function look(s) {
      var hurry = Date.now() < s.rush && s.pose !== 'away' && s.pose !== 'rest';
      s.body.setAttribute('class', 'body' + (s.pose === 'cheer' ? ' jump' : hurry ? ' rush' : s.pose === 'typing' ? ' hop' : ''));
      show(s.sweat, hurry);
    }

    function pose(s, name, label, slot) {
      var t = place(s, name, slot);
      s.pose = name;
      s.target = t;
      look(s);
      s.g.setAttribute('class', 'who' + (name === 'away' ? ' gone' : ''));
      // Nobody at the desk: no stop for the Tab key, and nothing for a screen reader.
      s.g.setAttribute('tabindex', name === 'away' ? -1 : 0);
      if (name === 'away') s.g.setAttribute('aria-hidden', 'true');
      else s.g.removeAttribute('aria-hidden');
      show(s.cup, name === 'coffee');
      show(s.zzz, name === 'rest');
      s.mark.setAttribute('class', name === 'you' ? 'flash' : '');
      s.markText.textContent = name === 'you' ? '!' : '?';
      dress(s);
      s.screen.setAttribute('fill', name === 'away' ? '#0d1117' : s.ink[0]);
      s.lines.forEach(function (line, i) {
        show(line, name !== 'away');
        line.setAttribute('class', name === 'typing' ? 'l' + (i + 1) : '');
      });
      s.label.setAttribute('fill', LABEL[name] || '#b9bfe6');
      put(s.label, label, Math.floor(s.w / 4));
      if (!s.busy) go(s, t);
    }

    // The cards: on the stack, on the desks, in the box. One in the air is drawn by its flight alone.
    function cards(sc) {
      var L = ui.L;
      var by = Object.create(null);
      var total = { stack: 0, done: 0 };
      by.stack = [];
      by.done = [];
      (sc.cards || []).forEach(function (c) {
        if (c.at === 'stack' || c.at === 'done') total[c.at] += 1;
        if (!flying[c.id]) (by[c.at] = by[c.at] || []).push(c);
      });
      clear(ui.stack);
      var sx = L.stack.x;
      var sy = L.stack.y;
      [[8, 29, '#cfc7ae'], [6, 24, '#e0d9c2'], [4, 18, '#fffbe8']].slice(3 - Math.min(3, by.stack.length)).forEach(function (sheet, i, all) {
        var top = i === all.length - 1;
        rect(ui.stack, sx + sheet[0], sy + sheet[1], 26, top ? 12 : 11, '#1b1b2a');
        rect(ui.stack, sx + sheet[0] + 1, sy + sheet[1] + 1, 24, top ? 10 : 9, sheet[2]);
      });
      if (by.stack.length) {
        text(ui.stack, sx + 17, sy + 26.5, 7.5, '#2b3157', true, 'middle').textContent = clip(by.stack[0].mark, 5);
        hint(ui.stack, by.stack[0].label + (by.stack[0].title ? ': ' + by.stack[0].title : ''));
      }
      ui.next.textContent = 'NEXT ' + total.stack;
      ui.marks.textContent = clip(by.stack.slice(1, 4).map(function (c) { return c.mark; }).join(' '), 12);
      clear(ui.doneCards);
      by.done.slice(-2).forEach(function (c, i) { card(ui.doneCards, L.box.x + 5 + 18 * i, L.box.y - 9 - i, c, PAPER.done); });
      ui.done.textContent = 'DONE ' + total.done;
      Object.keys(ui.seats).forEach(function (name) {
        var s = ui.seats[name];
        var list = by[name] || [];
        clear(s.cards);
        list.slice(0, 2).forEach(function (c, i) { card(s.cards, s.cell.x + 33 + 17 * i, s.cell.y + 21, c, paper(name)); });
        if (list.length > 2) text(s.cards, s.cell.x + 66, s.cell.y + 19, 6, '#ffe9a8', true, 'end').textContent = '+' + (list.length - 2);
      });
    }

    function update(sc) {
      document.getElementById('task').textContent = sc.task;
      document.getElementById('stage').textContent = sc.stage;
      document.title = (sc.needs > 0 ? '(' + sc.needs + ') ' : '') + sc.task + ': crew office';
      svg.classList.toggle('is-paused', Boolean(sc.paused) && !sc.closed);

      var goal = sc.goal || {};
      var items = goal.items || [];
      var done = items.filter(function (i) { return i.done; }).length;
      ui.goal.textContent = 'GOAL';
      hint(ui.goal, goal.text);
      ui.count.textContent = items.length ? done + ' of ' + items.length : '';
      var lines = items.length ? window4(items) : goal.text ? [{ text: goal.text, plain: true }] : [];
      ui.items.forEach(function (node, i) {
        var it = lines[i];
        node.setAttribute('fill', it && it.done ? '#2f7a3d' : '#6b6350');
        node.setAttribute('data-n', it && !it.plain ? it.n : '');
        put(node, it ? (it.plain ? '' : it.done ? '✓ ' : '☐ ') + it.text : '', 40);
      });
      ui.bar.setAttribute('width', items.length ? Math.round((180 * done) / items.length) : 0);

      show(ui.sign, Boolean(sc.closed || sc.paused));
      ui.signFrame.setAttribute('fill', '#1b1b2a');
      ui.signFace.setAttribute('fill', sc.closed ? '#3f9b4f' : '#30363d');
      ui.signText.setAttribute('fill', sc.closed ? '#ffffff' : '#ffd866');
      ui.signText.setAttribute('font-size', sc.closed ? 9 : 8);
      put(ui.signText, sc.closed ? 'TASK DONE!' : 'PAUSED since ' + sc.paused, 30);

      pose(ui.lead, sc.lead.pose, sc.lead.label, 0);
      show(ui.sheet, sc.lead.pose === 'review');
      var slot = 0;
      sc.people.forEach(function (p) {
        pose(ui.seats[p.name], p.pose, p.label, slot);
        if (p.pose === 'coffee') slot += 1;
      });
      ui.you.textContent = sc.needs > 0 ? 'answer needed' : sc.closed ? 'done!' : 'watching';
      ui.you.setAttribute('fill', sc.needs > 0 ? '#ffd27a' : '#b9bfe6');
      cards(sc);
    }

    // The room for this scene. A team that changed gets a new room, with everybody at its place at once.
    function draw(sc) {
      var key = sc.people.map(function (p) { return p.name + ':' + p.role; }).join(' ');
      var fresh = key !== shape;
      if (fresh) {
        shape = key;
        build(sc);
        svg.classList.add('now');
      }
      update(sc);
      if (fresh) {
        svg.getBoundingClientRect();
        svg.classList.remove('now');
      }
    }

    function bubble(cx, top, str) {
      var shown = clip(str, 34);
      var w = Math.max(24, Math.round(shown.length * 4.2) + 10);
      var x = Math.max(2, Math.min(ui.L.width - w - 2, Math.round(cx - w / 2)));
      var y = Math.max(2, top - 18);
      var tail = Math.max(x + 4, Math.min(x + w - 9, cx - 2));
      var g = el('g', {}, ui.fx);
      rect(g, x, y, w, 15, '#1b1b2a');
      rect(g, x + 2, y + 2, w - 4, 11, '#ffffff');
      rect(g, tail, y + 15, 5, 3, '#1b1b2a');
      rect(g, tail + 2, y + 13, 2, 3, '#ffffff');
      put(text(g, x + w / 2, y + 10.5, 7, '#1b1b2a', true, 'middle'), str, 34);
      return g;
    }

    // The next notice: the sender walks over, says it, and walks back to where its pose puts it.
    function talk() {
      while (!talking && talks.length) {
        var e = talks.shift();
        said.textContent = say(e);
        var from = e.from === 'lead' ? ui.lead : ui.seats[e.from];
        var to = e.to === 'lead' ? ui.lead : ui.seats[e.to];
        // Somebody away or asleep does not get up: the line of text is all.
        if (from && to && from !== to && ['away', 'rest', 'cheer'].indexOf(from.pose) < 0) speak(from, to, e.text);
      }
    }
    function speak(from, to, words) {
      var mine = gen;
      var spot = still ? from.target : { x: to.target.x - 26, y: to.target.y + (to.target.front ? 0 : 10), front: true };
      talking = true;
      from.busy = true;
      dress(from);
      if (!still) go(from, spot);
      setTimeout(function () {
        if (mine !== gen) return;
        var b = bubble(spot.x + 16, spot.y, words);
        setTimeout(function () {
          if (mine !== gen) return;
          ui.fx.removeChild(b);
          from.busy = false;
          dress(from);
          go(from, from.target);
          setTimeout(function () {
            if (mine !== gen) return;
            talking = false;
            talk();
          }, still ? 0 : WALK);
        }, TALK);
      }, still ? 0 : WALK);
    }

    // YOU walks over to somebody and cracks the whip: it jumps, and hurries for a while. A joke of the page
    // alone: nothing is sent, and the labels keep saying what the task files say.
    function whip(name) {
      var me = ui.me;
      var s = name === 'lead' ? ui.lead : ui.seats[name];
      var mine = gen;
      if (!s || me.busy || s.busy || s.pose === 'away') return;
      var spot = { x: s.target.x + 34, y: s.target.y + (s.target.front ? 0 : 10), front: true };
      me.busy = true;
      go(me, spot);
      setTimeout(function () {
        if (mine !== gen) return;
        var lash = el('g', { class: 'crack' }, ui.fx);
        // The lash: up from the hand and over, a spark at its tip beside the other's head.
        [[2, 20], [1, 17], [0, 14], [-1, 11], [-3, 8], [-5, 6]].forEach(function (p, i) { rect(lash, spot.x + p[0], spot.y + p[1], 2, 3, i % 2 ? '#c98a52' : '#7d4f2a'); });
        rect(lash, spot.x - 11, spot.y + 3, 8, 2, '#ffd866');
        rect(lash, spot.x - 8, spot.y, 2, 8, '#ffd866');
        rect(lash, spot.x - 9, spot.y + 2, 4, 4, '#ffffff');
        text(lash, spot.x + 6, spot.y - 4, 7, '#ffd866', true, 'middle').textContent = 'CRACK!';
        said.textContent = whipSay(name);
        s.rush = Date.now() + RUSH;
        s.body.setAttribute('class', 'body jolt');
        setTimeout(function () { if (mine === gen) look(s); }, 500);
        setTimeout(function () { if (mine === gen) look(s); }, RUSH + 50);
        setTimeout(function () {
          if (mine !== gen) return;
          ui.fx.removeChild(lash);
          go(me, me.home);
          setTimeout(function () { if (mine === gen) me.busy = false; }, still ? 0 : WALK);
        }, 700);
      }, still ? 0 : WALK);
    }

    function anchor(place) {
      var L = ui.L;
      if (place === 'stack') return { x: L.stack.x + 9, y: L.stack.y + 19 };
      if (place === 'done') return { x: L.box.x + 14, y: L.box.y - 9 };
      return ui.seats[place] ? { x: ui.seats[place].cell.x + 33, y: ui.seats[place].cell.y + 21 } : null;
    }
    // A card flies from its old place to its new one, and lands in the picture.
    function fly(e, nth) {
      var mine = gen;
      var from = anchor(e.from);
      var to = anchor(e.to);
      var land = function () {
        delete flying[e.id];
        cards(scene);
      };
      if (!from || !to) return land();
      setTimeout(function () {
        if (mine !== gen) return;
        var ghost = el('g', { class: 'ghost' }, ui.fx);
        card(ghost, 0, 0, e, paper(e.to));
        ghost.style.transform = at(from);
        ghost.getBoundingClientRect();
        ghost.style.transform = at(to);
        setTimeout(function () {
          if (mine !== gen) return;
          ui.fx.removeChild(ghost);
          land();
        }, FLY + 60);
      }, nth * 150);
    }
    function tick(n) {
      ui.items.forEach(function (node) {
        if (node.getAttribute('data-n') !== String(n)) return;
        node.setAttribute('class', 'tick');
        setTimeout(function () { node.setAttribute('class', ''); }, 1700);
      });
    }
    function confetti() {
      if (still) return;
      var mine = gen;
      var g = el('g', {}, ui.top);
      for (var i = 0; i < 24; i++) rect(g, 10 + i * 20, 2 + (i % 3) * 6, 3, 3, CONFETTI[i % CONFETTI.length], 'fall').style.animationDelay = ((i * 0.37) % 2.4) + 's';
      setTimeout(function () { if (mine === gen) ui.top.removeChild(g); }, 10000);
    }

    // What the events add to the new picture. Notices wait for their turn; the rest starts at once.
    function play(events) {
      var flights = 0;
      var line = '';
      events.forEach(function (e) {
        if (e.kind === 'notice') return talks.push(e);
        if (e.kind === 'card' && flying[e.id]) fly(e, flights++);
        if (e.kind === 'tick') tick(e.n);
        if (e.kind === 'closed') confetti();
        line = say(e) || line;
      });
      // Never more than three wait: a talk takes seven seconds, and the page should not fall far behind.
      talks = talks.slice(-3);
      talk();
      if (line) said.textContent = line;
    }

    function step(next) {
      var d = diff(scene, next, seen);
      seen = d.seen;
      scene = next;
      d.events.forEach(function (e) { if (e.kind === 'card' && !e.instant && !still) flying[e.id] = true; });
      draw(scene);
      play(d.events);
    }

    draw(scene);
    said.textContent = 'Click somebody to walk over and crack the whip.';
    if (!still) {
      setInterval(function () {
        ui.faces.forEach(function (f) { f.img.setAttribute('href', f.frames[1]); });
        setTimeout(function () { ui.faces.forEach(function (f) { f.img.setAttribute('href', f.frames[0]); }); }, 170);
      }, 2900);
    }
    setInterval(function () {
      fetch('/office/data' + location.search, { cache: 'no-store' })
        .then(function (r) {
          if (!r.ok) throw new Error('no scene');
          return r.json();
        })
        .then(
          function (next) {
            misses = 0;
            lost.hidden = true;
            return next;
          },
          function () {
            misses += 1;
            // Three polls in a row without an answer: the server is gone, or the task's folder is.
            if (misses >= 3) lost.hidden = false;
            return null;
          }
        )
        .then(function (next) { if (next) step(next); });
    }, 4000);
  })();
