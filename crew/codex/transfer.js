const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const { remote, HOST_RE, sh } = require('../hooks/teleport');
const { store } = require('./store');
const { pausedIn } = require('../hooks/pause');

function snapshot(dir) {
  const files = {};
  function collect(prefix) {
    for (const name of fs.readdirSync(path.join(dir, prefix))) {
      if (!prefix && ['.owner.json', 'idle', 'report.html', 'tmp'].includes(name)) continue;
      const rel = path.join(prefix, name),
        file = path.join(dir, rel),
        stat = fs.lstatSync(file);
      if (stat.isDirectory() && (prefix || name === 'evidence')) {
        collect(rel);
        continue;
      }
      if ((!prefix && !/^[a-zA-Z0-9_-]+\.md$/.test(name)) || !stat.isFile() || stat.nlink !== 1)
        throw Error('Only regular task Markdown and evidence files can travel: ' + rel);
      files[rel] = { bytes: fs.readFileSync(file, 'base64'), mtime: stat.mtimeMs };
    }
  }
  collect('');
  return files;
}

// Sent to the other host as a standalone Node program. No local session or plugin paths travel.
function receive({ dest, head, files, task, source, version }) {
  const fs = require('node:fs'),
    path = require('node:path');
  const run = (cmd, ...args) => require('node:child_process').execFileSync(cmd, args, { cwd: dest, encoding: 'utf8' }).trim();
  if (version) {
    const plugins = JSON.parse(run('codex', 'plugin', 'list', '--json')).installed;
    if (!plugins.some((p) => p.pluginId === 'crew@hien-tools' && p.enabled && p.installed && p.version === version))
      throw Error('Enable matching Codex Crew ' + version);
  }
  if (
    fs.realpathSync(dest) !== dest ||
    run('git', 'rev-parse', '--show-toplevel') !== dest ||
    run('git', 'rev-parse', 'HEAD') !== head ||
    run('git', 'status', '--porcelain')
  )
    throw Error('Need a matching clean checkout');

  if (!/^[a-zA-Z0-9][a-zA-Z0-9._-]{0,63}$/.test(task)) throw Error('Invalid task');
  const common = run('git', 'rev-parse', '--path-format=absolute', '--git-common-dir');
  const repo = path.basename(common) === '.git' ? path.dirname(common) : dest;
  const id = require('node:crypto').createHash('sha256').update(repo).digest('hex');
  const fallback = path.join(process.env.CODEX_HOME || path.join(require('node:os').homedir(), '.codex'), 'crew', 'fallback', id, task);
  const root = path.join(repo, '.crew-codex'),
    dir = path.join(root, task);
  if ([dir, fallback].some((f) => fs.lstatSync(f, { throwIfNoEntry: false }))) throw Error('Destination task already exists');
  if (!files) return;
  if (!fs.lstatSync(root, { throwIfNoEntry: false })) fs.mkdirSync(root, { mode: 0o700 });
  if (!fs.lstatSync(root).isDirectory()) throw Error('Unsafe destination');
  const ignore = path.join(root, '.gitignore');
  if (!fs.lstatSync(ignore, { throwIfNoEntry: false })) fs.writeFileSync(ignore, '*\n', { flag: 'wx' });
  if (!fs.lstatSync(ignore).isFile() || fs.readFileSync(ignore, 'utf8').trim() !== '*') throw Error('Unsafe ignore file');
  fs.mkdirSync(dir, { mode: 0o700 });
  try {
    for (const [name, { bytes, mtime }] of Object.entries(files)) {
      if (
        !/^[a-zA-Z0-9_-]+\.md$/.test(name) &&
        !(name.startsWith('evidence/') && name.split('/').every((n) => n && n !== '.' && n !== '..'))
      )
        throw Error('Invalid record');
      const file = path.join(dir, name);
      fs.mkdirSync(path.dirname(file), { recursive: true, mode: 0o700 });
      fs.writeFileSync(file, Buffer.from(bytes, 'base64'), { flag: 'wx', mode: 0o600 });
      fs.utimesSync(file, mtime / 1000, mtime / 1000);
      if (fs.readFileSync(file, 'base64') !== bytes) throw Error('Copy mismatch');
    }
    fs.writeFileSync(path.join(dir, '.incoming.json'), JSON.stringify({ source }), { flag: 'wx' });
  } catch (err) {
    fs.rmSync(dir, { recursive: true });
    throw err;
  }
}

function transfer(id, env = process.env) {
  const db = store({ session_id: id }, env);
  const s = db.load();
  if (!s?.transfer || !pausedIn(s.dir)) throw Error('Confirm the transfer first');
  const { host, dest } = s.transfer;
  if (!HOST_RE.test(host) || !path.isAbsolute(dest)) throw Error('Invalid destination');
  const git = (...args) => execFileSync('git', args, { cwd: s.cwd, encoding: 'utf8' }).trim();
  if (git('status', '--porcelain')) throw Error('Commit or stash changes first');
  const data = {
    dest,
    head: git('rev-parse', 'HEAD'),
    task: s.task,
    source: require('node:os').hostname(),
    version: require('../.codex-plugin/plugin.json').version,
  };
  const script =
    'node -e ' + sh('(' + receive.toString() + ')(JSON.parse(require("node:fs").readFileSync(0,"utf8"))); console.log("READY")');
  function send() {
    const result = remote(host, script, JSON.stringify(data));
    if (!result.ok || result.out !== 'READY') throw Error('Remote check failed: ' + result.err.slice(-1000));
  }
  send();
  db.locked(() => {
    const current = db.load();
    if (current?.token !== s.token || JSON.stringify(current.transfer) !== JSON.stringify(s.transfer) || !pausedIn(s.dir))
      throw Error('Transfer cancelled');
    data.files = snapshot(s.dir);
    const marker = path.join(s.dir, 'teleported.md');
    // Fail closed on a dropped SSH connection. Check the destination before resuming either side.
    fs.writeFileSync(marker, 'Teleported to ' + host + ':' + dest + ' ' + new Date().toISOString() + '\n', { flag: 'wx' });
    send();
  });
  console.log('Verified. Review the plan on ' + host + ' in ' + dest + ' then type $crew import ' + s.task + ' confirm');
}
module.exports = { snapshot, receive, transfer };
if (require.main === module) transfer(process.argv[2]);
