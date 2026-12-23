// The office page (office.js): draws the scene the server sends and asks for a fresh one every 4 s.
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
