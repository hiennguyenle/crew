// For the test files only, required first: every temporary folder a file makes goes into one folder of its own,
// which is removed when the file is done.
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

// A TMPDIR inside a checkout would make that repo the one the tests write their task folders into.
const inRepo = (dir) => fs.existsSync(path.join(dir, '.git')) || (path.dirname(dir) !== dir && inRepo(path.dirname(dir)));
const home = inRepo(fs.realpathSync(os.tmpdir())) ? '/tmp' : os.tmpdir();
const root = fs.mkdtempSync(path.join(home, 'ct-'));
process.env.TMPDIR = root;
process.on('exit', () => fs.rmSync(root, { recursive: true, force: true, maxRetries: 3 }));
