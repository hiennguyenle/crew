// The lead's alignment pages (pages.js): what counts as a page shown, and the page server of a task.
require('./test-tmp.js');
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { pagesIn, noPageFile, shown, markPlanMode } = require('./pages.js');

test('a page is an html file in the content folder of a brainstorm session of the task', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'crew-pages-'));
  assert.deepEqual(pagesIn(dir), []);
  assert.equal(shown(dir), false);
  const content = path.join(dir, '.superpowers', 'brainstorm', '12-34', 'content');
  fs.mkdirSync(content, { recursive: true });
  fs.writeFileSync(path.join(content, 'notes.txt'), 'x');
  assert.equal(shown(dir), false);
  fs.writeFileSync(path.join(content, 'ways.html'), '<h2>x</h2>');
  assert.deepEqual(pagesIn(dir), [path.join(content, 'ways.html')]);
  assert.equal(shown(dir), true);
});

test('a no-page file counts only with a reason in it', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'crew-pages-'));
  fs.mkdirSync(path.join(dir, 'idle'));
  fs.writeFileSync(noPageFile(dir), ' \n');
  assert.equal(shown(dir), false);
  fs.writeFileSync(noPageFile(dir), 'the user asked for no page\n');
  assert.equal(shown(dir), true);
});

test('plan mode is written as the reason once, and never over a reason that is there', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'crew-pages-'));
  markPlanMode(dir);
  assert.match(fs.readFileSync(noPageFile(dir), 'utf8'), /^plan mode: /);
  fs.writeFileSync(noPageFile(dir), 'the user asked for no page\n');
  markPlanMode(dir);
  assert.equal(fs.readFileSync(noPageFile(dir), 'utf8'), 'the user asked for no page\n');
});
