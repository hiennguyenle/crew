// The user docs hold together: README.md and the pages of docs/guide.
require('./test-tmp.js');
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { root, pages } = require('./test-docs.js');

const read = (f) => fs.readFileSync(path.join(root, f), 'utf8');
const prose = (text) => text.replace(/^[ \t]*```[^]*?^[ \t]*```[ \t]*$/gm, '');
// GitHub's anchor of a heading.
const slug = (h) => h.replace(/\[([^\]]*)\]\([^)]*\)/g, '$1').trim().toLowerCase().replace(/[^\p{L}\p{N}_\- ]/gu, '').replace(/ /g, '-');
const anchors = (f) => [...prose(read(f)).matchAll(/^#{1,6} (.+)$/gm)].map((m) => slug(m[1]));
const links = (f) => [...prose(read(f)).matchAll(/\]\(([^)\s]+)\)/g)].map((m) => m[1]).filter((l) => !/^https?:/.test(l));

test('every link in the README and the guide leads to a file and a heading that are there', () => {
  let n = 0;
  for (const f of pages()) for (const l of links(f)) {
    const [file, anchor] = l.split('#');
    const to = file ? path.posix.normalize(path.posix.join(path.posix.dirname(f), file)) : f;
    assert.ok(fs.existsSync(path.join(root, to)), `${f}: ${l}`);
    if (anchor) assert.ok(anchors(to).includes(anchor), `${f}: ${l}`);
    n++;
  }
  assert.ok(n > 50, `only ${n} links were read`);
});

test('no page has the same heading twice, so an anchor means one place', () => {
  for (const f of pages()) assert.deepEqual(anchors(f).filter((a, i, all) => all.indexOf(a) !== i), [], f);
});

test('the README leads to every page of the guide and has a row for every command', () => {
  const to = links('README.md').map((l) => l.split('#')[0]);
  for (const f of pages().slice(1)) assert.ok(to.includes(f), f);
  const rows = read('README.md').split('\n').filter((l) => l.startsWith('| `/crew')).map((l) => l.split(' | ')[0]).join('\n');
  for (const name of fs.readdirSync(path.join(root, 'crew', 'skills'))) {
    const command = name === 'crew' ? '/crew <' : `/crew:${name}`;
    assert.ok(new RegExp(`\`${command}(?![\\w-])`).test(rows) || rows.includes(command), command);
  }
});

test('the file list for developers names every file of the plugin', () => {
  const list = read('docs/guide/developing.md');
  const inDir = (dir) => fs.readdirSync(path.join(root, 'crew', dir)).filter((f) => !f.endsWith('.test.js') && fs.statSync(path.join(root, 'crew', dir, f)).isFile()).map((f) => `${dir}/${f}`);
  const roles = ['crew', 'lead', 'engineer', 'qa'];
  const skills = fs.readdirSync(path.join(root, 'crew', 'skills')).filter((n) => !roles.includes(n)).map((n) => `skills/${n}/SKILL.md`);
  for (const f of [...inDir('hooks'), ...inDir('codex'), ...skills]) assert.ok(list.includes(`  ${f} `), f);
});
