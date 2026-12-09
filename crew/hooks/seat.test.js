// Runs against a real tmux server of its own (-L), skipped when tmux is missing.
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFileSync, spawnSync } = require('node:child_process');

const hasTmux = spawnSync('tmux', ['-V']).status === 0;
const SEAT = path.join(__dirname, 'seat.js');

function world() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'crew-seat-'));
  const sock = `crewseat${process.pid}${Math.floor(Math.random() * 1e6)}`;
  const bin = path.join(root, 'bin');
  fs.mkdirSync(bin);
  // A stand-in for claude: prints its arguments, then reads lines and echoes them.
  fs.writeFileSync(path.join(bin, 'claude'), '#!/bin/sh\necho "fake claude $*"\nwhile read l; do echo "got: $l"; done\n', { mode: 0o755 });
  execFileSync('tmux', ['-L', sock, '-f', '/dev/null', 'new-session', '-d', '-s', 'lead', '-x', '200', '-y', '50']);
  const socketPath = execFileSync('tmux', ['-L', sock, 'display-message', '-p', '#{socket_path}'], { encoding: 'utf8' }).trim();
  const leadPane = execFileSync('tmux', ['-L', sock, 'display-message', '-p', '#{pane_id}'], { encoding: 'utf8' }).trim();
  const cfg = path.join(root, 'cfg');
  const repo = path.join(root, 'repo');
  const dir = path.join(repo, '.crew', 'demo');
  fs.mkdirSync(dir, { recursive: true });
  fs.mkdirSync(path.join(cfg, 'crew-roles'), { recursive: true });
  const env = { PATH: `${bin}:${process.env.PATH}`, CLAUDE_CONFIG_DIR: cfg, CREW_HOME: path.join(root, 'home'), TMUX: `${socketPath},1,0`, TMUX_PANE: leadPane, HOME: root };
  const rec = (id, state) => fs.writeFileSync(path.join(cfg, 'crew-roles', `${id}.json`), JSON.stringify(state));
  rec('lead-1', { role: 'lead', task: 'demo', cwd: repo, dir });
  const run = (...args) => spawnSync('node', [SEAT, ...args], { env, encoding: 'utf8' });
  const screen = (pane) => execFileSync('tmux', ['-L', sock, 'capture-pane', '-p', '-t', pane], { encoding: 'utf8' });
  const wait = (pane, re) => {
    for (let i = 0; i < 50; i++) {
      if (re.test(screen(pane))) return true;
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 100);
    }
    return false;
  };
  const done = () => spawnSync('tmux', ['-L', sock, 'kill-server']);
  return { env, dir, repo, rec, run, screen, wait, done, sock };
}

test('seat: open resumes a session in a pane next to the lead, peek reads it, type sends one line', { skip: !hasTmux }, () => {
  const w = world();
  try {
    const opened = w.run('open', '--session', 'lead-1', '--role', 'engineer', '--resume', '0f1e2d3c-4b5a-6978-8a9b-0c1d2e3f4a5b');
    assert.equal(opened.status, 0, opened.stdout + opened.stderr);
    const { pane } = JSON.parse(fs.readFileSync(path.join(w.dir, 'idle', 'seat-engineer.json'), 'utf8'));
    assert.match(pane, /^%\d+$/);
    assert.ok(w.wait(pane, /fake claude --resume 0f1e2d3c-4b5a-6978-8a9b-0c1d2e3f4a5b/), w.screen(pane));
    // A second open of the same seat is refused while its pane lives.
    assert.notEqual(w.run('open', '--session', 'lead-1', '--role', 'engineer').status, 0);
    const typed = w.run('type', '--session', 'lead-1', '--role', 'engineer', '--text', '/crew:engineer demo');
    assert.equal(typed.status, 0, typed.stdout + typed.stderr);
    assert.ok(w.wait(pane, /got: \/crew:engineer demo/), w.screen(pane));
    const peek = w.run('peek', '--session', 'lead-1', '--role', 'engineer');
    assert.equal(peek.status, 0);
    assert.match(peek.stdout, /got: \/crew:engineer demo/);
  } finally {
    w.done();
  }
});

test('seat: type refuses a dialog, several lines, control characters and long text', { skip: !hasTmux }, () => {
  const w = world();
  try {
    assert.equal(w.run('open', '--session', 'lead-1', '--role', 'qa').status, 0);
    const { pane } = JSON.parse(fs.readFileSync(path.join(w.dir, 'idle', 'seat-qa.json'), 'utf8'));
    assert.ok(w.wait(pane, /fake claude/));
    for (const text of ['a\nb', 'a\x1bb', 'x'.repeat(301), '']) {
      const out = w.run('type', '--session', 'lead-1', '--role', 'qa', '--text', text);
      assert.notEqual(out.status, 0, JSON.stringify(text));
    }
    // A permission prompt on the pane: the lead types nothing and tells the user.
    w.run('type', '--session', 'lead-1', '--role', 'qa', '--text', 'Do you want to proceed?');
    assert.ok(w.wait(pane, /got: Do you want to proceed\?/));
    const refused = w.run('type', '--session', 'lead-1', '--role', 'qa', '--text', '1');
    assert.notEqual(refused.status, 0);
    assert.match(refused.stdout, /asks the user something .*: tell the user/);
  } finally {
    w.done();
  }
});

test('seat: only a three-terminal lead inside tmux, and only engineer or qa', { skip: !hasTmux }, () => {
  const w = world();
  try {
    w.rec('eng-1', { role: 'engineer', task: 'demo', cwd: w.repo, dir: w.dir });
    w.rec('team-1', { role: 'lead', task: 'demo', cwd: w.repo, dir: w.dir, mode: 'team' });
    assert.match(w.run('peek', '--session', 'eng-1', '--role', 'qa').stdout, /holds no lead role/);
    assert.match(w.run('peek', '--session', 'team-1', '--role', 'qa').stdout, /team/);
    assert.match(w.run('open', '--session', 'lead-1', '--role', 'lead').stdout, /engineer or qa/);
    assert.match(w.run('open', '--session', 'lead-1', '--role', 'qa', '--resume', 'x; rm -rf /').stdout, /not a session id/);
    assert.match(w.run('peek', '--session', 'lead-1', '--role', 'qa').stdout, /no pane/);
    const out = spawnSync('node', [SEAT, 'peek', '--session', 'lead-1', '--role', 'qa'], { env: { ...w.env, TMUX: '' }, encoding: 'utf8' });
    assert.match(out.stdout, /not inside tmux/);
  } finally {
    w.done();
  }
});
