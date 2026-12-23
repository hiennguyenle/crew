// The dashboard in the browser: draws the board from DATA, and on the served page asks /data again
// every 4 s, redrawing in place. No library: report.js puts this file into the page as it is.
(function () {
  'use strict';
  var data = window.CREW_DATA;
  var live = window.CREW_LIVE;
  var last = '';
  var allDone = false;
  var openId = null;
  var lastHead = '';
  var lastCards = '';
  var misses = 0;
  var still = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
  var $ = function (id) { return document.getElementById(id); };
  var esc = function (s) {
    return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  };
  // A teammate keeps one color: from its name.
  // Never red or green: those say blocked and done.
  var HUES = [212, 262, 190, 32, 300, 232, 280, 170];
  var color = function (name) {
    var h = 0;
    for (var i = 0; i < name.length; i++) h = (h * 31 + name.charCodeAt(i)) % HUES.length;
    return 'hsl(' + HUES[h] + ',55%,45%)';
  };
  var short = function (name) { return name ? name.replace(/^(engineer|qa)-/, '') : ''; };

  var ICON = { you: '⛔ ', lead: '⏸ ', task: '⏳ ' };

  function cardHtml(c) {
    var b = c.blocked;
    return '<button class="card' + (b ? ' ' + b.kind : '') + '" id="' + esc(c.id) + '" data-id="' + esc(c.id) + '">' +
      '<div class="id">' + esc(c.label) + '</div><div class="title">' + esc(c.title) + '</div>' +
      '<div class="meta"><span class="pill p-' + esc(c.pill[0]) + '">' + esc(c.pill[1]) + '</span>' +
      (c.boxes ? '<span>' + c.ticked + '/' + c.boxes + ' steps</span>' : '') +
      (c.estimate ? '<span class="est" title="build ' + esc(c.estimate.build) + ', test ' + esc(c.estimate.test) + ', ready ' + esc(c.estimate.ready) + '">⏱ ' + esc(c.estimate.ready.slice(-5)) + '</span>' : '') +
      (c.engineer ? '<span class="who" style="background:' + color(c.engineer) + '" title="' + esc(c.engineer) + '">' + esc(short(c.engineer)) + '</span>' : '') +
      '</div>' +
      (c.boxes && c.column !== 'done' ? '<div class="prog"><i style="width:' + Math.round((100 * c.ticked) / c.boxes) + '%"></i></div>' : '') +
      (b ? '<div class="why">' + ICON[b.kind] + esc(b.why) + '</div>' : '') +
      '</button>';
  }

  function order(a, b) {
    return (b.blocked ? 1 : 0) - (a.blocked ? 1 : 0) || a.rank - b.rank;
  }

  function draw() {
    document.title = data.task + ': crew';
    $('task').textContent = data.task;
    $('stage').textContent = data.stage;
    $('count').textContent = data.done + ' of ' + data.total + ' done';
    $('fill').style.width = (data.total ? (100 * data.done) / data.total : 0) + '%';
    $('built').textContent = (live ? (misses >= 3 ? 'server gone · ' : 'live · ') : 'snapshot · ') + data.built;
    var needs = $('needs');
    needs.hidden = !data.needs;
    needs.textContent = '⚠ ' + data.needs + ' need' + (data.needs === 1 ? 's' : '') + ' you';
    $('notes-btn').hidden = !data.notes;
    $('estimate').hidden = !data.estimate;
    if (data.estimate) $('estimate').textContent = '⏱ Estimate: ' + data.estimate.total + ' (made ' + data.estimate.made + (data.estimate.stale ? '; the plan or a checklist changed since, so it is old' : '') + '; /crew:estimation makes a new one)';
    $('paused').hidden = !data.paused;
    $('paused').textContent = '⏸ Paused since ' + data.paused + '. Every engineer and QA waits; /crew:continue in the lead\u2019s terminal goes on.';
    document.body.classList.toggle('is-paused', Boolean(data.paused));
    $('goal').hidden = !data.items.length && !data.later.length;
    $('goal').innerHTML = (data.items.length ? '<b>' + esc(data.goal) + '</b><ul>' + data.items.map(function (i) {
      return '<li class="' + (i.done ? 'ok' : '') + '">' + (i.done ? '✓ ' : '☐ ') + esc(i.text) + '</li>';
    }).join('') + '</ul>' : '') +
      (data.later.length ? '<small title="' + esc(data.later.join('\n')) + '">Later, not in this task: ' + data.later.length + '</small>' : '');
    $('team').innerHTML = data.team.map(function (m) {
      return '<div class="mate' + (m.you ? ' you' : '') + '"><div class="top"><span class="dot ' + esc(m.dot) + '"></span>' + esc(m.name) +
        '<span class="st">' + esc(m.label) + '</span></div><div class="now" title="' + esc(m.now) + '">' + esc(m.now || ' ') + '</div></div>';
    }).join('');

    // The cards only when they changed: the clock and the idle times change every minute.
    var cardsNow = JSON.stringify(data.cards) + allDone;
    if (cardsNow !== lastCards) {
      lastCards = cardsNow;
      drawCards();
    }
    if (openId) show(openId, true);
  }

  function drawCards() {
    // FLIP: where each card was, so the ones that moved slide from there.
    var before = {};
    Array.prototype.forEach.call(document.querySelectorAll('.card'), function (e) {
      before[e.id] = { rect: e.getBoundingClientRect(), col: e.closest('.col').dataset.col };
    });
    ['backlog', 'progress', 'blocked', 'review', 'done'].forEach(function (col) {
      var box = document.querySelector('.col[data-col="' + col + '"]');
      var mine = data.cards.filter(function (c) { return c.column === col; }).sort(order);
      box.querySelector('.n').textContent = mine.length;
      var shown = col === 'done' && !allDone ? mine.slice(0, 10) : mine;
      var html = shown.map(cardHtml).join('');
      if (shown.length < mine.length) html += '<button class="more" data-more="1">+ ' + (mine.length - shown.length) + ' more done</button>';
      box.querySelector('.cards').innerHTML = html;
    });
    Array.prototype.forEach.call(document.querySelectorAll('.card'), function (e) {
      var was = before[e.id];
      if (!was || !e.animate || still) return;
      var now = e.getBoundingClientRect();
      var dx = was.rect.left - now.left;
      var dy = was.rect.top - now.top;
      if (dx || dy) e.animate([{ transform: 'translate(' + dx + 'px,' + dy + 'px)' }, { transform: 'none' }], { duration: 600, easing: 'cubic-bezier(.2,.8,.2,1)' });
      var col = e.closest('.col').dataset.col;
      if (was.col !== col && col === 'done') e.classList.add('flash');
    });
  }

  function findCard(id) {
    for (var i = 0; i < data.cards.length; i++) if (data.cards[i].id === id) return data.cards[i];
    return null;
  }

  // The overlay. again: a redraw of the one open; its scroll and open sections stay.
  function show(id, again) {
    var c = findCard(id);
    var title;
    var pills = '';
    var body;
    if (id === 'plan') {
      title = 'The plan';
      body = data.plan || '<p>No plan text before its first part or change.</p>';
    } else if (id === 'notes' && data.notes) {
      title = 'Not tied to a card';
      body = data.notes;
    } else if (c) {
      title = c.title;
      pills = '<span class="pill p-' + esc(c.pill[0]) + '">' + esc(c.pill[1]) + '</span>';
      body = (c.blocked ? '<p class="why ' + c.blocked.kind + '" style="font-size:14px">' + ICON[c.blocked.kind] + esc(c.blocked.why) + '</p>' : '') +
        (c.blocked && c.blocked.question ? '<h3>The question</h3>' + c.blocked.question + '<p class="hint">The lead asks you about it in its terminal: answer there, and the lead writes it down and tells the teammate.</p>' : '') +
        '<h3>Details</h3><div class="kv"><b>Column</b><span>' + esc({ backlog: 'Backlog', progress: 'In progress', blocked: 'Blocked', review: 'In review', done: 'Done' }[c.column]) + '</span>' +
        (c.engineer ? '<b>Engineer</b><span>' + esc(c.engineer) + '</span>' : '') +
        (c.qa ? '<b>QA</b><span>' + esc(c.qa) + '</span>' : '') +
        (c.files ? '<b>Files</b><span>' + esc(c.files) + '</span>' : '') +
        (c.boxes ? '<b>Progress</b><span>' + c.ticked + ' of ' + c.boxes + ' steps ticked</span>' : '') +
        (c.estimate ? '<b>Estimate</b><span>build ' + esc(c.estimate.build) + ', test ' + esc(c.estimate.test) + ', ready around ' + esc(c.estimate.ready) + '</span>' : '') + '</div>' +
        '<h3>From the plan</h3>' + c.plan + (c.files_html ? '<h3>From the task files</h3>' + c.files_html : '');
    } else {
      if (again) hide();
      return;
    }
    var dlg = $('dialog');
    var bd = $('d-body');
    var keep = again ? { top: dlg.scrollTop, open: [] } : null;
    if (keep) Array.prototype.forEach.call(bd.querySelectorAll('details[open]'), function (d) { keep.open.push(d.dataset.key); });
    var head = '<div class="id">' + esc(c ? c.label : '') + '</div><h2>' + esc(title) + '</h2>' + pills;
    if (again && lastHead === head && bd.dataset.src === body) return;
    lastHead = head;
    $('d-head').innerHTML = head;
    bd.innerHTML = body;
    bd.dataset.src = body;
    if (keep) {
      Array.prototype.forEach.call(bd.querySelectorAll('details[data-key]'), function (d) { if (keep.open.indexOf(d.dataset.key) >= 0) d.open = true; });
      dlg.scrollTop = keep.top;
    } else dlg.scrollTop = 0;
    openId = id;
    $('scrim').classList.add('open');
    if (!again && location.hash !== '#' + id) history.replaceState(null, '', location.pathname + location.search + '#' + id);
  }

  function hide() {
    openId = null;
    $('scrim').classList.remove('open');
    history.replaceState(null, '', location.pathname + location.search);
  }

  document.addEventListener('click', function (e) {
    var t = e.target.closest ? e.target.closest('[data-id],[data-more],#needs,#plan-btn,#notes-btn,#theme,.x') : null;
    if (e.target.id === 'scrim') return hide();
    if (!t) return;
    if (t.dataset.id) show(t.dataset.id);
    else if (t.dataset.more) { allDone = true; draw(); }
    else if (t.id === 'needs') {
      if (data.needsCard) show(data.needsCard);
      // No card of its own (QA with nothing in testing, say): the teammate's red tile says it.
      else $('team').scrollIntoView({ behavior: 'smooth' });
    }
    else if (t.id === 'plan-btn') show('plan');
    else if (t.id === 'notes-btn') show('notes');
    else if (t.id === 'theme') {
      var r = document.documentElement;
      var dark = r.dataset.theme ? r.dataset.theme === 'dark' : matchMedia('(prefers-color-scheme:dark)').matches;
      r.dataset.theme = dark ? 'light' : 'dark';
      try { localStorage.setItem('crew-theme', r.dataset.theme); } catch (err) {}
    } else if (t.classList.contains('x')) hide();
  });
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && openId) hide(); });

  draw();
  last = JSON.stringify(data);
  var first = '';
  try {
    first = decodeURIComponent(location.hash.slice(1));
  } catch (err) {}
  if (first) show(first);
  if (live) {
    setInterval(function () {
      fetch('/data' + location.search, { cache: 'no-store' })
        .then(function (r) { return r.ok ? r.text() : null; })
        .then(function (text) {
          if (!text) throw new Error('no data');
          if (misses) { misses = 0; draw(); }
          if (text === last) return;
          last = text;
          data = JSON.parse(text);
          draw();
        })
        .catch(function () {
          // After three misses the page says the server is gone; /crew:status starts it again.
          if (++misses === 3) draw();
        });
    }, 4000);
  }
})();
